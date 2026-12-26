/**
 * Carga do tombamento por prédio (regra 11.33; épico 8.35): `npm run ingestao -- tombamento <arquivo.json>`.
 * Lê a camada geoportal:patrimonio_cultural_bem_tombado do WFS do GeoSampa (GeoJSON, só as propriedades),
 * casa cada registro com o prédio por setor, quadra e condomínio e grava os que casaram numa carga nova de
 * m2_tombamentos_predio, que vira a ativa quando está completa (mesma troca de carga do 8.23). Registro de lote
 * sem condomínio ("00") ou de área sem lote nunca casa: o prédio da base é um condomínio. Roda todo mês
 * (workflow ingestao-tombamento); como a vizinhança, não é rotina da 4.4.
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type { M2Client } from "@m2-real/db";
import { fetchAllPages } from "../calibracao/dados.js";
import { withRetry } from "../shared/retry.js";

/** Linhas por chamada ao banco: abaixo do max_rows de 1.000 do PostgREST e do limite de 8 s (limite técnico). */
const LOTE = 500;

/** Linhas apagadas por chamada na limpeza das cargas velhas (limite técnico, abaixo dos 8 s do PostgREST). */
const LOTE_APAGAR = 5_000;

/** Situações da camada que a carga guarda: tombado e processo aberto (APT). Em branco fica fora. */
export const SITUACOES = ["TOMBADO", "APT", "APT / ESTUDO"] as const;

/** Condomínio da camada que é lote sem condomínio: nunca casa com prédio (pedido do usuário, 26/12/2026). */
const SEM_CONDOMINIO = "00";

/** Registro da camada, já normalizado. */
export interface RegistroTombamento {
  identificador: number;
  setor: string | null;
  quadra: string | null;
  condominio: string | null;
  situacao: (typeof SITUACOES)[number];
  conpresp_resolucao: string | null; conpresp_ano: number | null;
  condephaat_resolucao: string | null; condephaat_ano: number | null;
  iphan_resolucao: string | null; iphan_ano: number | null;
  link: string | null;
}

type Feicao = { properties?: Record<string, unknown> };

/** Texto da camada: em branco e "não consta" viram nulo. */
function texto(v: unknown): string | null {
  const t = typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim();
  return !t || /^n[ãa]o consta$/i.test(t) ? null : t;
}

/** Ano da camada: 0 (sem tombamento naquela esfera) vira nulo. */
function ano(v: unknown): number | null {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** Feições da camada. Lança erro se o arquivo não é uma FeatureCollection ou veio vazio. */
function features(json: unknown): Feicao[] {
  const f = (json as { type?: string; features?: unknown })?.features;
  if ((json as { type?: string })?.type !== "FeatureCollection" || !Array.isArray(f)) {
    throw new Error("A camada de bens tombados não veio no formato GeoJSON (FeatureCollection): conferir o download do WFS do GeoSampa.");
  }
  if (!f.length) throw new Error("A camada de bens tombados veio vazia: a carga ativa não foi trocada.");
  // O WFS corta a resposta no limite de feições do servidor: cortada, a carga apagaria tombamentos que existem.
  const casadas = Number((json as { numberMatched?: unknown }).numberMatched);
  if (Number.isFinite(casadas) && casadas > f.length) throw new Error(`A camada de bens tombados veio cortada (${f.length} de ${casadas} feições): aumentar o count do download.`);
  return f as Feicao[];
}

/**
 * Lê a camada. Recebe: o GeoJSON do WFS. Devolve: os registros com situação conhecida e quantos ficaram fora
 * por situação em branco. Lança erro se o formato mudou.
 */
export function readLayer(json: unknown): { registros: RegistroTombamento[]; sem_situacao: number } {
  const registros: RegistroTombamento[] = [];
  let sem_situacao = 0;
  for (const { properties: p = {} } of features(json)) {
    const situacao = texto(p.tx_situacao_tombamento);
    if (!situacao || !(SITUACOES as readonly string[]).includes(situacao)) { sem_situacao++; continue; }
    registros.push({
      identificador: Number(p.cd_identificador),
      setor: texto(p.cd_setor_fiscal), quadra: texto(p.cd_quadra_fiscal), condominio: texto(p.cd_condominio),
      situacao: situacao as RegistroTombamento["situacao"],
      conpresp_resolucao: texto(p.tx_resolucao_conpresp), conpresp_ano: ano(p.an_tombamento_municipio),
      condephaat_resolucao: texto(p.tx_resolucao_condephaat), condephaat_ano: ano(p.an_tombamento_estado),
      iphan_resolucao: texto(p.tx_resolucao_iphan), iphan_ano: ano(p.an_tombamento_uniao),
      link: texto(p.tx_link_resolucao),
    });
  }
  return { registros, sem_situacao };
}

/** Data da carga do GeoSampa (dt_carga mais recente, AAAA-MM-DD), ou nulo. */
export function layerDate(json: unknown): string | null {
  let max: string | null = null;
  for (const { properties: p = {} } of features(json)) {
    const d = texto(p.dt_carga)?.slice(0, 10) ?? null;
    if (d && /^\d{4}-\d{2}-\d{2}$/.test(d) && (!max || d > max)) max = d;
  }
  return max;
}

/** Condomínio da base sem o dígito verificador ("07-8" → "07"); a camada traz só os dois primeiros dígitos. */
export function baseCondominium(numero: string): string {
  return numero.split("-")[0]!.trim();
}

/** Prédio da base com a chave do IPTU (campos, nunca a chave reconstruída). */
export interface PredioChave { id: string; setor: string; quadra: string; numero_condominio: string }

/** Linha de m2_tombamentos_predio (sem a carga). */
export type LinhaTombamento = Omit<RegistroTombamento, "setor" | "quadra" | "condominio"> & { predio_id: string };

/**
 * Casa os registros com os prédios por setor, quadra e condomínio (11.33). Recebe: registros e prédios.
 * Devolve: uma linha por par (prédio, registro), na ordem dos registros. "00" e campos em branco não casam.
 */
export function matchBuildings(registros: readonly RegistroTombamento[], predios: readonly PredioChave[]): LinhaTombamento[] {
  const porChave = new Map<string, string[]>();
  for (const p of predios) {
    const cond = baseCondominium(p.numero_condominio);
    if (cond === SEM_CONDOMINIO) continue;
    const k = `${p.setor}-${p.quadra}-${cond}`;
    porChave.set(k, [...(porChave.get(k) ?? []), p.id]);
  }
  const linhas: LinhaTombamento[] = [];
  for (const r of registros) {
    if (!r.setor || !r.quadra || !r.condominio || r.condominio === SEM_CONDOMINIO) continue;
    for (const predio_id of porChave.get(`${r.setor}-${r.quadra}-${r.condominio}`) ?? []) {
      const { setor: _s, quadra: _q, condominio: _c, ...resto } = r;
      linhas.push({ ...resto, predio_id });
    }
  }
  return linhas;
}

/** "2026-12-14" → "14/12/2026". */
const dataBr = (d: string) => d.split("-").reverse().join("/");

/** Referência citada na resposta (11.33): fonte e data da carga do GeoSampa. */
export function heritageReference(data: string | null): string {
  return `GeoSampa, camada de bens tombados da Prefeitura de São Paulo${data ? ` (dados de ${dataBr(data)})` : ""}`;
}

/** Apaga, em lotes, as linhas que não são da carga ativa (a anterior e restos de carga que falhou). */
async function deleteInactive(db: M2Client): Promise<number> {
  let total = 0;
  for (;;) {
    const apagadas = await withRetry(() => db.rpc("m2_apagar_cargas_inativas", { p_fonte: "tombamento", p_limite: LOTE_APAGAR }), "Falha ao apagar a carga velha do tombamento (11.33)");
    total += apagadas ?? 0;
    if (!apagadas) return total;
  }
}

export interface ResumoTombamento {
  referencia: string;
  registros: number;
  sem_situacao: number;
  predios: number;
  linhas: number;
  predios_tombados: number;
  predios_em_processo: number;
}

/**
 * Executa a carga. Recebe: cliente service role e o arquivo GeoJSON da camada. Devolve: o resumo.
 * Lança erro, antes de mexer no banco, se o formato mudou ou se nada casou (a carga ativa fica a anterior).
 */
export async function runHeritage(db: M2Client, arquivo: string): Promise<ResumoTombamento> {
  const json = JSON.parse(readFileSync(arquivo, "utf8")) as unknown;
  const { registros, sem_situacao } = readLayer(json);
  const referencia = heritageReference(layerDate(json));

  const predios = await fetchAllPages<PredioChave>(
    (de, ate) => db.from("m2_predios").select("id, setor, quadra, numero_condominio").order("id").range(de, ate),
    "Falha ao ler prédios (11.33)",
  );
  const linhas = matchBuildings(registros, predios);
  if (!linhas.length) throw new Error("Nenhum registro da camada casou com os prédios da base: conferir o arquivo antes de trocar a carga.");

  await deleteInactive(db);
  const carga = randomUUID();
  for (let i = 0; i < linhas.length; i += LOTE) {
    const lote = linhas.slice(i, i + LOTE).map((l) => ({ ...l, carga }));
    await withRetry(() => db.from("m2_tombamentos_predio").insert(lote), "Falha ao gravar o tombamento (11.33)");
  }
  await withRetry(
    () => db.rpc("m2_ativar_carga_vizinhanca", { p_fonte: "tombamento", p_carga: carga, p_referencia: referencia, p_registros: registros.length }),
    "Falha ao ativar a carga do tombamento (11.33)",
  );
  await deleteInactive(db);

  const tombados = new Set(linhas.filter((l) => l.situacao === "TOMBADO").map((l) => l.predio_id));
  const todos = new Set(linhas.map((l) => l.predio_id));
  return {
    referencia, registros: registros.length, sem_situacao, predios: predios.length, linhas: linhas.length,
    predios_tombados: tombados.size, predios_em_processo: [...todos].filter((id) => !tombados.has(id)).length,
  };
}
