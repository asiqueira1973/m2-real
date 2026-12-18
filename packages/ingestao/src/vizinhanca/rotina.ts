/**
 * Carga da vizinhança do prédio (regra 11.27; épico 8.23): `npm run ingestao -- vizinhanca <pasta> <AAAA-MM>`.
 * Lê da pasta o Censo Escolar do INEP, os 10 arquivos de Estabelecimentos do CNPJ da Receita (do mês
 * AAAA-MM) e o CNEFE 2022 de São Paulo; localiza cada escola e cada empresa pelo CNEFE com a ordem da
 * regra 11.26 e grava m2_escolas e m2_comercios numa carga nova, que só vira a ativa quando está
 * completa (m2_ativar_carga_vizinhanca). Quem consulta nunca vê carga pela metade. Roda todo mês
 * (workflow ingestao-vizinhanca, decisão do usuário de 17/12/2026); como o Censo, não é rotina da 4.4.
 */
import { randomUUID } from "node:crypto";
import { createReadStream, readdirSync } from "node:fs";
import { join } from "node:path";
import type { Readable } from "node:stream";
import type { M2Client } from "@m2-real/db";
import { ARQUIVOS_CENSO } from "../censo/rotina.js";
import { readCnefe } from "../censo/leitor.js";
import { linkBuilding, newCnefeIndex, type LigacaoCenso, type MetodoCenso } from "../censo/ligacao.js";
import { openZippedCsv } from "../iptu/leitor.js";
import { withRetry } from "../shared/retry.js";
import {
  openZipEntry, readEstablishments, readSchools,
  type ComercioReceita, type EnderecoFonte, type EscolaInep, type GrupoComercio, type LeituraReceita,
} from "./leitor.js";

/** Linhas por chamada ao banco: abaixo do max_rows de 1.000 do PostgREST e do limite de 8 s (limite técnico). */
const LOTE = 500;

/** Linhas apagadas por chamada na limpeza das cargas velhas (limite técnico, abaixo dos 8 s do PostgREST). */
const LOTE_APAGAR = 5_000;

/** Arquivos de Estabelecimentos que a Receita publica por mês (Estabelecimentos0 a Estabelecimentos9). */
export const ARQUIVOS_RECEITA = 10;

/** Como achar cada arquivo na pasta. */
export const ARQUIVOS_VIZINHANCA = {
  inep: /(microdados_censo_escolar_(\d{4}).*\.zip|microdados_ed_basica_(\d{4})\.csv)$/i,
  estabelecimentos: /^Estabelecimentos(\d)\.zip$/i,
  cnefe: ARQUIVOS_CENSO.cnefe,
} as const;

/** Arquivos achados na pasta. */
export interface ArquivosVizinhanca {
  inep: string;
  ano_inep: number;
  estabelecimentos: string[];
  cnefe: string;
}

/**
 * Acha os arquivos na pasta: o Censo Escolar mais recente, os Estabelecimentos e o CNEFE.
 * Recebe: nomes da pasta e quantos Estabelecimentos são exigidos (os 10; um a menos apagaria comércio de
 * verdade). Devolve: os nomes. Lança erro com o que faltou.
 */
export function findNeighborhoodFiles(nomes: readonly string[], exigidos = ARQUIVOS_RECEITA): ArquivosVizinhanca {
  const inep = nomes
    .map((n) => ({ n, m: ARQUIVOS_VIZINHANCA.inep.exec(n) }))
    .filter((x) => x.m)
    .map((x) => ({ n: x.n, ano: Number(x.m![2] ?? x.m![3]), csv: x.n.toLowerCase().endsWith(".csv") }))
    .sort((a, b) => b.ano - a.ano || Number(b.csv) - Number(a.csv))[0];
  const estabelecimentos = nomes.filter((n) => ARQUIVOS_VIZINHANCA.estabelecimentos.test(n)).sort();
  const cnefe = nomes.filter((n) => ARQUIVOS_VIZINHANCA.cnefe.test(n)).sort((a, b) => Number(a.toLowerCase().endsWith(".zip")) - Number(b.toLowerCase().endsWith(".zip")))[0];
  const faltam: string[] = [];
  if (!inep) faltam.push("Censo Escolar do INEP (microdados_censo_escolar_<ano>.zip)");
  if (estabelecimentos.length < exigidos) faltam.push(`Estabelecimentos da Receita (achados ${estabelecimentos.length} de ${exigidos})`);
  if (!cnefe) faltam.push("CNEFE de São Paulo (3550308_SAO_PAULO)");
  if (faltam.length) throw new Error(`Faltam arquivos da vizinhança na pasta: ${faltam.join("; ")}. Veja DOCUMENTACAO-TECNICA.md (comando vizinhanca).`);
  return { inep: inep!.n, ano_inep: inep!.ano, estabelecimentos, cnefe: cnefe! };
}

/** Abre o CSV do Censo Escolar, solto ou dentro do zip do INEP. */
function openInep(caminho: string): Promise<Readable> | Readable {
  return caminho.toLowerCase().endsWith(".zip")
    ? openZipEntry(caminho, (n) => /microdados_ed_basica_\d{4}\.csv$/i.test(n))
    : createReadStream(caminho);
}

/** Contagem por método de localização (regra 11.27, passo 1); a não localizada fica fora da carga. */
export type PorMetodo = Record<MetodoCenso | "nao_localizado", number>;

/** Conta as localizações por método. */
export function countLocated(ligacoes: readonly LigacaoCenso[]): PorMetodo {
  const r: PorMetodo = { endereco: 0, numero_vizinho: 0, logradouro: 0, cep: 0, nao_localizado: 0 };
  for (const l of ligacoes) r[l.censo_metodo ?? "nao_localizado"]++;
  return r;
}

/**
 * Localiza endereços pelo CNEFE com a ordem da regra 11.26 (endereço, número vizinho, logradouro, CEP),
 * numa passada só pelo arquivo. Recebe: os endereços e o fluxo do CNEFE. Devolve: uma ligação por
 * endereço, na mesma ordem (setor e método nulos quando não achou).
 */
export async function locate(enderecos: readonly EnderecoFonte[], cnefe: Readable): Promise<LigacaoCenso[]> {
  const itens = enderecos.map((e, i) => ({ id: String(i), cep: e.cep, numero: e.numero, numeros_imovel: [] as number[], logradouro: e.logradouro }));
  const { indice, adicionar } = newCnefeIndex(itens);
  await readCnefe(cnefe, adicionar);
  return itens.map((p) => linkBuilding(p, indice));
}

type Fonte = "escolas" | "comercios";

/** Apaga, em lotes, as linhas que não são da carga ativa (a anterior e restos de carga que falhou). */
async function deleteInactive(db: M2Client, fonte: Fonte): Promise<number> {
  let total = 0;
  for (;;) {
    const apagadas = await withRetry(() => db.rpc("m2_apagar_cargas_inativas", { p_fonte: fonte, p_limite: LOTE_APAGAR }), `Falha ao apagar a carga velha de ${fonte} (11.27)`);
    total += apagadas ?? 0;
    if (!apagadas) return total;
  }
}

/**
 * Grava uma carga nova e a ativa (regra 11.27): limpa restos, insere tudo com um id de carga novo, troca a
 * carga ativa e apaga a anterior. Recebe: fonte, linhas e a referência mostrada na resposta.
 * Devolve: quantas linhas ficaram na carga ativa.
 */
async function load(db: M2Client, fonte: Fonte, linhas: readonly Record<string, unknown>[], referencia: string): Promise<number> {
  await deleteInactive(db, fonte);
  const carga = randomUUID();
  for (let i = 0; i < linhas.length; i += LOTE) {
    const lote = linhas.slice(i, i + LOTE).map((l) => ({ ...l, carga }));
    await withRetry(() => db.from(fonte === "escolas" ? "m2_escolas" : "m2_comercios").insert(lote as never), `Falha ao gravar ${fonte} (11.27)`);
  }
  const ativas = await withRetry(
    () => db.rpc("m2_ativar_carga_vizinhanca", { p_fonte: fonte, p_carga: carga, p_referencia: referencia }),
    `Falha ao ativar a carga de ${fonte} (11.27)`,
  );
  await deleteInactive(db, fonte);
  return ativas;
}

export interface ResumoVizinhanca {
  escolas: { referencia: string; lidas: number; gravadas: number; por_metodo: PorMetodo; por_rede: Record<string, number> };
  comercio: { referencia: string; arquivos: number; leitura: LeituraReceita; gravados: number; por_metodo: PorMetodo; por_grupo: Record<GrupoComercio, number> };
}

/** "2026-12" → "CNPJ da Receita, dez/2026" (referência mostrada na resposta, regra 11.27, passo 6). */
export function receitaReference(mes: string): string {
  const [ano, m] = mes.split("-").map(Number);
  const nome = new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(ano!, m! - 1, 1))).replace(".", "");
  return `CNPJ da Receita Federal, ${nome}/${ano}`;
}

/**
 * Executa a carga. Recebe: cliente service role, a pasta, o mês do arquivo da Receita (AAAA-MM) e, só
 * para conferência local, quantos Estabelecimentos exigir. Devolve: o resumo.
 * Lança erro se faltar arquivo ou coluna, ou se o banco recusar a gravação.
 */
export async function runNeighborhood(db: M2Client, pasta: string, mesReceita: string, exigidos = ARQUIVOS_RECEITA): Promise<ResumoVizinhanca> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mesReceita)) throw new Error(`Mês da Receita inválido: "${mesReceita}" (use AAAA-MM).`);
  const arq = findNeighborhoodFiles(readdirSync(pasta), exigidos);
  const caminho = (n: string) => join(pasta, n);

  const escolas = new Map<number, EscolaInep>();
  const lidas = await readSchools(await openInep(caminho(arq.inep)), (e) => escolas.set(e.co_entidade, e));

  const comercios: ComercioReceita[] = [];
  const leitura: LeituraReceita = { linhas: 0, ativas_nos_grupos: 0, apartamento: 0, ilegiveis: 0 };
  for (const n of arq.estabelecimentos) {
    await readEstablishments(await openZipEntry(caminho(n), () => true), (c) => comercios.push(c), leitura);
  }

  const listaEscolas = [...escolas.values()];
  const cnefe = caminho(arq.cnefe);
  const ligacoes = await locate([...listaEscolas, ...comercios], cnefe.toLowerCase().endsWith(".zip") ? await openZippedCsv(cnefe) : createReadStream(cnefe));
  const ligEscolas = ligacoes.slice(0, listaEscolas.length);
  const ligComercios = ligacoes.slice(listaEscolas.length);

  const linhasEscolas = listaEscolas.flatMap((e, i) => {
    const l = ligEscolas[i]!;
    return l.censo_metodo ? [{ co_entidade: e.co_entidade, nome: e.nome, rede: e.rede, infantil: e.infantil, fundamental: e.fundamental, medio: e.medio, latitude: l.latitude, longitude: l.longitude, metodo: l.censo_metodo }] : [];
  });
  const linhasComercios = comercios.flatMap((c, i) => {
    const l = ligComercios[i]!;
    return l.censo_metodo ? [{ grupo: c.grupo, latitude: l.latitude, longitude: l.longitude, metodo: l.censo_metodo }] : [];
  });

  const refEscolas = `Censo Escolar ${arq.ano_inep} (INEP)`;
  const refComercio = receitaReference(mesReceita);
  const gravadas = await load(db, "escolas", linhasEscolas, refEscolas);
  const gravados = await load(db, "comercios", linhasComercios, refComercio);

  const por_rede: Record<string, number> = {};
  for (const e of linhasEscolas) por_rede[e.rede] = (por_rede[e.rede] ?? 0) + 1;
  const por_grupo = { mercado: 0, padaria: 0, farmacia: 0, restaurante_bar: 0, academia: 0 } as Record<GrupoComercio, number>;
  for (const c of linhasComercios) por_grupo[c.grupo]++;

  return {
    escolas: { referencia: refEscolas, lidas, gravadas, por_metodo: countLocated(ligEscolas), por_rede },
    comercio: { referencia: refComercio, arquivos: arq.estabelecimentos.length, leitura, gravados, por_metodo: countLocated(ligComercios), por_grupo },
  };
}
