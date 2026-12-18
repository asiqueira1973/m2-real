/**
 * Leitura dos arquivos do Censo 2022 em fluxo (regra 11.26; épico 8.22): os agregados por setor
 * (básico, características do domicílio 1 e demografia, CSV nacional) e o CNEFE de São Paulo (~4,5
 * milhões de endereços, ~945 MB). As colunas são lidas pelo nome do cabeçalho, nunca pela posição, e só
 * as colunas da allowlist saem daqui (princípio 4). Os arquivos vêm em ISO-8859-1, com ";".
 */
import type { Readable } from "node:stream";
import { parse } from "csv-parse";
import { CENSO_MUNICIPIO_SP } from "../config/regras.js";
import { cnefeStreet, type EnderecoCnefe } from "./ligacao.js";

/** Agregados que o entorno usa, por setor (colunas de m2_censo_setores); nulo quando o IBGE protege o valor. */
export interface AgregadoSetor {
  moradores: number | null;
  domicilios: number | null;
  domicilios_ocupados: number | null;
  apartamentos: number | null;
  moradores_ate_14: number | null;
  moradores_60_mais: number | null;
}

/** Os três arquivos de agregados, cada um com as variáveis que interessam (dicionário do IBGE, 2026). */
export const VARIAVEIS_AGREGADOS = {
  basico: ["V0001", "V0002", "V0007"],
  domicilio1: ["V00049"],
  demografia: ["V01031", "V01032", "V01033", "V01040", "V01041"],
} as const;

/** Colunas do CNEFE usadas na ligação (dicionário do CNEFE 2022). */
export const COLUNAS_CNEFE = ["COD_MUNICIPIO", "COD_SETOR", "CEP", "NOM_TIPO_SEGLOGR", "NOM_TITULO_SEGLOGR", "NOM_SEGLOGR", "NUM_ENDERECO", "LATITUDE", "LONGITUDE"] as const;

/**
 * Parser comum: ";", ISO-8859-1, cabeçalho em maiúsculas, linhas com contagem de colunas irregular toleradas.
 * Também lê o Censo Escolar do INEP (8.23), no mesmo formato. Lança erro se faltar coluna obrigatória.
 */
export function csv(input: Readable, obrigatorias: readonly string[], arquivo: string) {
  return input.pipe(
    parse({
      delimiter: ";", encoding: "latin1", bom: true, relax_quotes: true, relax_column_count: true, trim: true,
      columns: (h: string[]) => {
        const cab = h.map((c) => c.trim().toUpperCase());
        const faltam = obrigatorias.filter((c) => !cab.includes(c));
        if (faltam.length) throw new Error(`${arquivo}: faltam as colunas ${faltam.join(", ")} no cabeçalho.`);
        return cab;
      },
    }),
  ) as AsyncIterable<Record<string, string>>;
}

/** Número inteiro do agregado; "X" (sigilo), vazio ou texto viram nulo. */
export function aggregateNumber(v: string | undefined): number | null {
  const t = (v ?? "").trim();
  return /^\d+$/.test(t) ? Number(t) : null;
}

/** Soma de variáveis; nula se alguma for nula (o valor protegido não pode virar zero). */
function sum(valores: readonly (number | null)[]): number | null {
  return valores.some((v) => v === null) ? null : valores.reduce<number>((a, b) => a + b!, 0);
}

/** Código do setor do agregado (CD_SETOR, SETOR ou CD_SETOR com outra caixa), se for da cidade. */
function setorDe(rec: Record<string, string>): string | null {
  const s = (rec.CD_SETOR ?? rec.SETOR ?? "").trim();
  return /^\d{15}$/.test(s) && s.startsWith(CENSO_MUNICIPIO_SP) ? s : null;
}

/**
 * Lê os três arquivos de agregados e junta por setor, só os da cidade de São Paulo.
 * Recebe: os fluxos do básico, do domicílio 1 e da demografia. Devolve: setor → agregados.
 * Lança erro se faltar coluna (o IBGE mudou o layout).
 */
export async function readAggregates(entrada: { basico: Readable; domicilio1: Readable; demografia: Readable }): Promise<Map<string, AgregadoSetor>> {
  const setores = new Map<string, AgregadoSetor>();
  const de = (s: string) => {
    const a = setores.get(s) ?? { moradores: null, domicilios: null, domicilios_ocupados: null, apartamentos: null, moradores_ate_14: null, moradores_60_mais: null };
    setores.set(s, a);
    return a;
  };
  for await (const rec of csv(entrada.basico, ["CD_SETOR", ...VARIAVEIS_AGREGADOS.basico], "Agregados básico")) {
    const s = setorDe(rec);
    if (!s) continue;
    Object.assign(de(s), { moradores: aggregateNumber(rec.V0001), domicilios: aggregateNumber(rec.V0002), domicilios_ocupados: aggregateNumber(rec.V0007) });
  }
  for await (const rec of csv(entrada.domicilio1, ["SETOR", ...VARIAVEIS_AGREGADOS.domicilio1], "Características do domicílio 1")) {
    const s = setorDe(rec);
    if (s) de(s).apartamentos = aggregateNumber(rec.V00049);
  }
  for await (const rec of csv(entrada.demografia, ["CD_SETOR", ...VARIAVEIS_AGREGADOS.demografia], "Demografia")) {
    const s = setorDe(rec);
    if (!s) continue;
    const a = de(s);
    a.moradores_ate_14 = sum([aggregateNumber(rec.V01031), aggregateNumber(rec.V01032), aggregateNumber(rec.V01033)]);
    a.moradores_60_mais = sum([aggregateNumber(rec.V01040), aggregateNumber(rec.V01041)]);
  }
  return setores;
}

/** Coordenada do CNEFE ("-23.537367"); nula se ilegível. */
function coordinate(v: string | undefined): number | null {
  const n = Number((v ?? "").trim().replace(",", "."));
  return (v ?? "").trim() !== "" && Number.isFinite(n) ? n : null;
}

/**
 * Lê o CNEFE e entrega cada endereço da cidade de São Paulo, já reduzido (EnderecoCnefe).
 * Recebe: o fluxo do CSV e a função chamada por endereço. Devolve: quantas linhas da cidade foram lidas.
 */
export async function readCnefe(input: Readable, porEndereco: (e: EnderecoCnefe) => void): Promise<number> {
  let lidas = 0;
  for await (const rec of csv(input, COLUNAS_CNEFE, "CNEFE")) {
    if (rec.COD_MUNICIPIO !== CENSO_MUNICIPIO_SP) continue;
    // O código do setor do CNEFE traz um sufixo de situação ("...166P"); os agregados usam os 15 dígitos.
    const setor = (rec.COD_SETOR ?? "").slice(0, 15);
    if (!/^\d{15}$/.test(setor)) continue;
    lidas++;
    const num = (rec.NUM_ENDERECO ?? "").trim();
    porEndereco({
      setor,
      cep: (rec.CEP ?? "").replace(/\D/g, "").padStart(8, "0"),
      numero: /^\d+$/.test(num) && Number(num) > 0 ? Number(num) : null,
      logradouro: cnefeStreet(rec.NOM_TIPO_SEGLOGR ?? "", rec.NOM_TITULO_SEGLOGR ?? "", rec.NOM_SEGLOGR ?? ""),
      latitude: coordinate(rec.LATITUDE),
      longitude: coordinate(rec.LONGITUDE),
    });
  }
  return lidas;
}
