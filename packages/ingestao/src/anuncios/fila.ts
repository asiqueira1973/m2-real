/**
 * Rotina coleta-fila (regra 11.24; épico 8.20): calibração sob demanda.
 * Os prédios consultados pelo MCP com área estimada entram em m2_fila_calibracao (função
 * m2_enfileira_calibracao). De hora em hora esta rotina pega os mais antigos da fila, roda a coleta de
 * anúncios só para eles (o mesmo fluxo da 8.5/8.15/8.16) e devolve quantos anúncios gravou, para o
 * workflow decidir se roda a calibração. Fila vazia ou sem orçamento: não abre execução.
 */
import type { M2Client } from "@m2-real/db/server";
import { COLETA_RECOLETA_DIAS, FILA_COLETANDO_EXPIRA_MIN, FILA_MAX_CREDITOS_DIA, FILA_MAX_PREDIOS_EXECUCAO, FIRECRAWL_MAX_CREDITOS_PADRAO } from "../config/regras.js";
import { withRetry } from "../shared/retry.js";
import { runAdsCollection, type ColetaOptions } from "./rotina.js";

export interface FilaOptions extends ColetaOptions {
  /** FILA_MAX_PREDIOS_EXECUCAO (11.24) por padrão. */
  maxPredios?: number;
  /** FILA_MAX_CREDITOS_DIA (11.24) por padrão. */
  maxCreditosDia?: number;
  /** A coleta de anúncios (injetável nos testes). */
  coletar?: typeof runAdsCollection;
}

/** Janela do teto diário da fila (11.24): últimas 24 h, móvel, como a 11.22. */
const JANELA_DIA_MS = 24 * 3_600_000;

/**
 * Orçamento de créditos desta execução (11.24): o que sobra do dia, limitado pelo teto da execução.
 * Recebe: créditos já gastos pela fila nas últimas 24 h, o teto do dia e o da execução. Devolve: ≥ 0.
 */
export function queueBudget(usados24h: number, maxDia: number, maxExecucao: number): number {
  return Math.max(0, Math.min(maxDia - usados24h, maxExecucao));
}

/**
 * Executa a fila. Recebe: cliente service role e opções (as da coleta, mais os tetos da fila).
 * Devolve: se coletou (abriu execução) e quantos anúncios gravou. Em erro da coleta, os prédios voltam
 * para a fila e o erro sobe (o GitHub Actions avisa da falha).
 */
export async function runQueueCollection(db: M2Client, opts: FilaOptions): Promise<{ executou: boolean; gravados: number }> {
  const agora = opts.agora ?? (() => new Date());
  const maxPredios = opts.maxPredios ?? FILA_MAX_PREDIOS_EXECUCAO;
  const maxDia = opts.maxCreditosDia ?? FILA_MAX_CREDITOS_DIA;
  const coletar = opts.coletar ?? runAdsCollection;

  // 11.24: prédio preso em "coletando" por uma execução que morreu (timeout, runner cancelado) volta para a fila.
  const expira = new Date(agora().getTime() - FILA_COLETANDO_EXPIRA_MIN * 60_000).toISOString();
  await withRetry(
    () => db.from("m2_fila_calibracao").update({ status: "na_fila" }).eq("status", "coletando").lt("atualizado_em", expira),
    "Falha ao devolver à fila os prédios presos em coletando",
  );

  // 11.24: créditos gastos pela fila nas últimas 24 h (creditos_firecrawl de cada execução).
  const desde = new Date(agora().getTime() - JANELA_DIA_MS).toISOString();
  const execucoes = await withRetry(
    () => db.from("m2_execucoes_ingestao").select("creditos_firecrawl").eq("rotina", "coleta-fila").gte("iniciada_em", desde),
    "Falha ao ler os créditos da fila",
  );
  const usados = (execucoes ?? []).reduce((soma, e) => soma + (e.creditos_firecrawl ?? 0), 0);
  const orcamento = queueBudget(usados, maxDia, opts.maxCreditos ?? FIRECRAWL_MAX_CREDITOS_PADRAO);
  if (orcamento <= 0) {
    console.log(`Fila de calibração: teto do dia atingido (${usados} de ${maxDia} créditos nas últimas 24 h).`);
    return { executou: false, gravados: 0 };
  }

  const fila = await withRetry(
    () => db.from("m2_fila_calibracao").select("predio_id").eq("status", "na_fila").order("entrou_em").limit(maxPredios),
    "Falha ao ler a fila de calibração",
  );
  const ids = (fila ?? []).map((f) => f.predio_id);
  if (ids.length === 0) {
    console.log("Fila de calibração vazia.");
    return { executou: false, gravados: 0 };
  }

  await marcar(db, ids, { status: "coletando" });
  const inicio = agora();
  let resultado: Awaited<ReturnType<typeof runAdsCollection>>;
  try {
    resultado = await coletar(db, { ...opts, predioIds: ids, maxCreditos: orcamento, rotina: "coleta-fila" });
  } catch (erro) {
    await marcar(db, ids, { status: "na_fila" });
    throw erro;
  }

  // Só vira "coletado" quem teve ultima_coleta_em gravada nesta execução; quem parou no teto ou foi
  // pulado por erro da API volta para a fila (a mensagem do MCP continua "na fila").
  const predios = await withRetry(
    () => db.from("m2_predios").select("id, ultima_coleta_em").in("id", ids),
    "Falha ao conferir os prédios coletados",
  );
  const coletados = new Set(
    (predios ?? []).filter((p) => p.ultima_coleta_em && Date.parse(p.ultima_coleta_em) >= inicio.getTime()).map((p) => p.id),
  );
  const feitos = ids.filter((id) => coletados.has(id));
  const voltam = ids.filter((id) => !coletados.has(id));
  if (feitos.length) await marcar(db, feitos, { status: "coletado", coletado_em: agora().toISOString(), execucao_id: resultado.id });
  if (voltam.length) await marcar(db, voltam, { status: "na_fila" });
  console.log(`Fila de calibração: ${feitos.length} de ${ids.length} prédios coletados (recoleta em ${COLETA_RECOLETA_DIAS} dias); ${voltam.length} voltam para a fila.`);
  return { executou: true, gravados: resultado.result.linhasGravadas };
}

/**
 * Atualiza o status de prédios da fila de calibração (regra 11.24). Recebe: cliente, ids (vêm da fila, no
 * máximo FILA_MAX_PREDIOS_EXECUCAO: cabem num .in) e os valores. Devolve: nada; lança erro se o banco recusar.
 */
async function marcar(db: M2Client, ids: readonly string[], valores: { status: string; coletado_em?: string; execucao_id?: string }) {
  await withRetry(() => db.from("m2_fila_calibracao").update(valores).in("predio_id", [...ids]), "Falha ao atualizar a fila de calibração");
}
