/**
 * Carga das ocorrências perto do prédio (regra 11.28; épico 8.24): `npm run ingestao -- ocorrencias <pasta>`.
 * Lê da pasta as planilhas da SSP-SP (SPDadosCriminais e CelularesSubtraidos do ano mais recente e, se a
 * janela de 12 meses começar no ano anterior, também as desse ano), conta os roubos e furtos de cada grupo
 * a até OCORRENCIAS_RAIO_M de cada prédio com coordenadas e grava só essas contagens numa carga nova de
 * m2_ocorrencias_predio, que vira a ativa quando está completa (mesma troca de carga do 8.23). Nenhum
 * boletim nem ponto de ocorrência vai para o banco (princípio 4). Roda todo mês (workflow
 * ingestao-ocorrencias); como a vizinhança, não é rotina da 4.4.
 */
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { M2Client } from "@m2-real/db";
import { fetchAllPages } from "../calibracao/dados.js";
import { OCORRENCIAS_JANELA_MESES, OCORRENCIAS_RAIO_M } from "../config/regras.js";
import { withRetry } from "../shared/retry.js";
import { GRUPOS_OCORRENCIA, readSsp, type Caixa, type GrupoOcorrencia, type LeituraSsp, type Ocorrencia, type TipoPlanilha } from "./leitor.js";

/** Linhas por chamada ao banco: abaixo do max_rows de 1.000 do PostgREST e do limite de 8 s (limite técnico). */
const LOTE = 500;

/** Linhas apagadas por chamada na limpeza das cargas velhas (limite técnico, abaixo dos 8 s do PostgREST). */
const LOTE_APAGAR = 5_000;

/** Metros por grau de latitude (constante geográfica, não regra). */
const M_POR_GRAU = 111_320;

/** Raio médio da Terra em metros (constante geográfica, a mesma do haversine do banco). */
const RAIO_TERRA_M = 6_371_000;

/** Nome dos arquivos da SSP na pasta. */
export const ARQUIVOS_SSP: Record<TipoPlanilha, RegExp> = {
  criminais: /^SPDadosCriminais_(\d{4})\.xlsx$/i,
  celulares: /^CelularesSubtraidos_(\d{4})\.xlsx$/i,
};

/** Arquivos achados: tipo → ano → nome. */
export type ArquivosSsp = Record<TipoPlanilha, Map<number, string>>;

/** Acha as planilhas da SSP na pasta. Recebe: os nomes. Devolve: tipo → ano → nome. */
export function findSspFiles(nomes: readonly string[]): ArquivosSsp {
  const r: ArquivosSsp = { criminais: new Map(), celulares: new Map() };
  for (const n of nomes) {
    for (const tipo of ["criminais", "celulares"] as const) {
      const m = ARQUIVOS_SSP[tipo].exec(n);
      if (m) r[tipo].set(Number(m[1]), n);
    }
  }
  return r;
}

/**
 * Os OCORRENCIAS_JANELA_MESES meses que terminam em `ultimo` (AAAA-MM), do mais antigo ao mais recente.
 * Recebe: o último mês publicado. Devolve: a janela.
 */
export function windowEnding(ultimo: string, meses = OCORRENCIAS_JANELA_MESES): string[] {
  const [a, m] = ultimo.split("-").map(Number);
  const fim = a! * 12 + (m! - 1);
  return Array.from({ length: meses }, (_, i) => {
    const k = fim - (meses - 1) + i;
    return `${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, "0")}`;
  });
}

/** "2026-10" → "out/2026". */
export function monthLabel(mes: string): string {
  const [ano, m] = mes.split("-").map(Number);
  return `${new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(ano!, m! - 1, 1))).replace(".", "")}/${ano}`;
}

/** Referência citada na resposta (regra 11.28, passo 5): fonte e período. */
export function sspReference(janela: readonly string[]): string {
  return `SSP-SP, boletins de ocorrência registrados de ${monthLabel(janela[0]!)} a ${monthLabel(janela.at(-1)!)}`;
}

/** Prédio com coordenadas. */
export interface PredioPosicao {
  id: string;
  latitude: number;
  longitude: number;
}

/** Caixa dos prédios, alargada pelo raio (a ocorrência fora dela não está perto de nenhum prédio). */
export function boxAround(predios: readonly PredioPosicao[], raioM = OCORRENCIAS_RAIO_M): Caixa {
  const lats = predios.map((p) => p.latitude), lons = predios.map((p) => p.longitude);
  const dLat = raioM / M_POR_GRAU;
  const dLon = raioM / (M_POR_GRAU * Math.cos((Math.min(...lats.map(Math.abs)) * Math.PI) / 180));
  return { latMin: Math.min(...lats) - dLat, latMax: Math.max(...lats) + dLat, lonMin: Math.min(...lons) - dLon, lonMax: Math.max(...lons) + dLon };
}

/** Distância entre dois pontos pelo haversine, em metros. */
export function distanceM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const r = (g: number) => (g * Math.PI) / 180;
  const a = Math.sin(r(lat2 - lat1) / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lon2 - lon1) / 2) ** 2;
  return 2 * RAIO_TERRA_M * Math.asin(Math.sqrt(a));
}

export type Contagem = Record<GrupoOcorrencia, number>;
const contagemVazia = (): Contagem => Object.fromEntries(GRUPOS_OCORRENCIA.map((g) => [g, 0])) as Contagem;

/**
 * Conta, para cada prédio, as ocorrências de cada grupo a até raioM (regra 11.28, passo 3). Usa uma grade
 * com células do tamanho do raio: cada prédio só olha as 9 células em volta.
 * Recebe: prédios, ocorrências e o raio. Devolve: prédio → contagem (todos os prédios, mesmo com zero).
 */
export function countNear(predios: readonly PredioPosicao[], ocorrencias: readonly Ocorrencia[], raioM = OCORRENCIAS_RAIO_M): Map<string, Contagem> {
  const celLat = raioM / M_POR_GRAU;
  const latRef = predios.length ? predios[0]!.latitude : 0;
  const celLon = raioM / (M_POR_GRAU * Math.cos((latRef * Math.PI) / 180));
  const chave = (i: number, j: number) => `${i}:${j}`;
  const grade = new Map<string, Ocorrencia[]>();
  for (const o of ocorrencias) {
    const k = chave(Math.floor(o.latitude / celLat), Math.floor(o.longitude / celLon));
    const lista = grade.get(k);
    if (lista) lista.push(o); else grade.set(k, [o]);
  }
  const r = new Map<string, Contagem>();
  for (const p of predios) {
    const c = contagemVazia();
    const i = Math.floor(p.latitude / celLat), j = Math.floor(p.longitude / celLon);
    for (let di = -1; di <= 1; di++) {
      for (let dj = -1; dj <= 1; dj++) {
        for (const o of grade.get(chave(i + di, j + dj)) ?? []) {
          if (distanceM(p.latitude, p.longitude, o.latitude, o.longitude) <= raioM) c[o.grupo]++;
        }
      }
    }
    r.set(p.id, c);
  }
  return r;
}

/** Apaga, em lotes, as contagens que não são da carga ativa (a anterior e restos de carga que falhou). */
async function deleteInactive(db: M2Client): Promise<number> {
  let total = 0;
  for (;;) {
    const apagadas = await withRetry(() => db.rpc("m2_apagar_cargas_inativas", { p_fonte: "ocorrencias", p_limite: LOTE_APAGAR }), "Falha ao apagar a carga velha das ocorrências (11.28)");
    total += apagadas ?? 0;
    if (!apagadas) return total;
  }
}

export interface ResumoOcorrencias {
  referencia: string;
  janela: string[];
  arquivos: string[];
  leitura: Record<string, LeituraSsp>;
  na_janela: number;
  por_grupo: Contagem;
  sem_celular_no_ultimo_mes: boolean;
  predios: number;
  gravados: number;
  mediana_por_predio: Contagem;
}

/** Mediana de uma lista de números. */
function median(v: number[]): number {
  if (!v.length) return 0;
  const s = [...v].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : Math.round((s[m - 1]! + s[m]!) / 2);
}

/**
 * Executa a carga. Recebe: cliente service role e a pasta com as planilhas. Devolve: o resumo.
 * Lança erro, antes de mexer no banco, se faltar planilha (a do ano anterior quando a janela começa nele)
 * ou se o layout mudou.
 */
export async function runOccurrences(db: M2Client, pasta: string): Promise<ResumoOcorrencias> {
  const arq = findSspFiles(readdirSync(pasta));
  const ano = Math.max(...arq.criminais.keys());
  if (!Number.isFinite(ano)) throw new Error("Falta a planilha SPDadosCriminais_<ano>.xlsx da SSP na pasta. Veja DOCUMENTACAO-TECNICA.md (comando ocorrencias).");
  if (!arq.celulares.has(ano)) throw new Error(`Falta a planilha CelularesSubtraidos_${ano}.xlsx da SSP na pasta.`);

  const predios = (await fetchAllPages<{ id: string; latitude: number | string | null; longitude: number | string | null }>(
    (de, ate) => db.from("m2_predios").select("id, latitude, longitude").not("latitude", "is", null).order("id").range(de, ate),
    "Falha ao ler prédios (11.28)",
  )).map((p) => ({ id: p.id, latitude: Number(p.latitude), longitude: Number(p.longitude) }));
  if (!predios.length) throw new Error("Nenhum prédio com coordenadas: rode o censo (8.22) antes das ocorrências.");
  const caixa = boxAround(predios);

  const vistos = new Set<string>();
  const leitura: Record<string, LeituraSsp> = {};
  const todas: Ocorrencia[] = [];
  const arquivos: string[] = [];
  const ler = async (tipo: TipoPlanilha, a: number) => {
    const nome = arq[tipo].get(a);
    if (!nome) throw new Error(`Falta a planilha ${tipo === "criminais" ? "SPDadosCriminais" : "CelularesSubtraidos"}_${a}.xlsx da SSP na pasta (a janela de ${OCORRENCIAS_JANELA_MESES} meses começa em ${a}).`);
    const r = await readSsp(readFileSync(join(pasta, nome)), tipo, caixa, vistos);
    leitura[nome] = r.leitura;
    arquivos.push(nome);
    for (const o of r.ocorrencias) todas.push(o);
    return r.ocorrencias;
  };

  // O último mês publicado é o mais recente da planilha de crimes do ano; a janela termina nele.
  const criminaisAno = await ler("criminais", ano);
  const ultimo = criminaisAno.reduce((m, o) => (o.mes > m ? o.mes : m), "");
  if (!ultimo) throw new Error(`A planilha SPDadosCriminais_${ano}.xlsx não tem roubo nem furto perto dos prédios: conferir o arquivo.`);
  const janela = windowEnding(ultimo);
  const celularesAno = await ler("celulares", ano);
  if (Number(janela[0]!.slice(0, 4)) < ano) {
    // A janela começa no ano anterior: as duas planilhas dele são obrigatórias (sem elas, a soma seria menor).
    await ler("criminais", ano - 1);
    await ler("celulares", ano - 1);
  }

  const meses = new Set(janela);
  const naJanela = todas.filter((o) => meses.has(o.mes));
  const por_grupo = contagemVazia();
  for (const o of naJanela) por_grupo[o.grupo]++;
  const contagens = countNear(predios, naJanela);

  // Linhas da carga: todos os prédios com coordenadas, mesmo os com zero (zero é dado, não ausência).
  const linhas = predios.map((p) => ({ predio_id: p.id, ...contagens.get(p.id)! }));
  const referencia = sspReference(janela);

  await deleteInactive(db);
  const carga = randomUUID();
  for (let i = 0; i < linhas.length; i += LOTE) {
    const lote = linhas.slice(i, i + LOTE).map((l) => ({ ...l, carga }));
    await withRetry(() => db.from("m2_ocorrencias_predio").insert(lote), "Falha ao gravar as ocorrências (11.28)");
  }
  const gravados = await withRetry(
    () => db.rpc("m2_ativar_carga_vizinhanca", { p_fonte: "ocorrencias", p_carga: carga, p_referencia: referencia, p_registros: naJanela.length }),
    "Falha ao ativar a carga das ocorrências (11.28)",
  );
  await deleteInactive(db);

  const mediana_por_predio = contagemVazia();
  for (const g of GRUPOS_OCORRENCIA) mediana_por_predio[g] = median(linhas.map((l) => l[g]));
  return {
    referencia, janela, arquivos, leitura, na_janela: naJanela.length, por_grupo,
    sem_celular_no_ultimo_mes: !celularesAno.some((o) => o.mes === ultimo),
    predios: predios.length, gravados, mediana_por_predio,
  };
}
