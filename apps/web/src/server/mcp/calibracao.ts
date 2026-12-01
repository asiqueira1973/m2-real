/**
 * Calibração sob demanda no MCP (regra 11.24; épico 8.20). SÓ SERVIDOR. O prédio consultado que ainda tem
 * planta com área estimada (ou sem dado) entra na fila de calibração (m2_enfileira_calibracao), e a
 * resposta ganha o campo `calibracao`, que descreve o estado sem dar ordens ao modelo (exigência do
 * diretório de conectores).
 */
import type { M2Client } from "@m2-real/db";
import { COLETA_RECOLETA_DIAS, FILA_MAX_PREDIOS_CONTA_DIA } from "@m2-real/ingestao/regras";
import { MENSAGENS_MCP } from "./ferramentas";

/** Selos das plantas (regra 11.9). */
type Selo = "confirmada" | "calibrada" | "indicativa" | "estimada" | "sem_dado";

/** Situação da fila: devolvida por m2_enfileira_calibracao, ou "sem_conta" para a chave do painel. */
export type SituacaoFila = "na_fila" | "coletado" | "sem_conta" | "limite";

export interface AvisoCalibracao {
  situacao: "na_fila" | "coletado" | "estimada";
  mensagem: string;
}

/** Selos que a fila tenta melhorar (11.24). */
const SELOS_A_MELHORAR: readonly Selo[] = ["estimada", "sem_dado"];

/**
 * Mensagem do prédio já pesquisado (11.24). Recebe: quando foi a coleta (ISO) ou nulo.
 * Devolve: o texto, com a data em dd/mm/aaaa quando conhecida.
 */
export function collectedMessage(coletadoEm: string | null): string {
  const data = coletadoEm ? new Date(coletadoEm).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : null;
  return `A área privativa deste prédio ainda é estimada. Ele foi pesquisado em anúncios${data ? ` em ${data}` : " recentemente"} e não há metragem melhor por enquanto.`;
}

/**
 * Aviso de calibração (11.24). Recebe: selos das plantas não especiais, a situação da fila e a data da
 * última coleta do prédio. Devolve: o aviso, ou nulo quando nenhuma planta tem área só estimada.
 */
export function calibrationNotice(selos: readonly string[], situacao: SituacaoFila | null, ultimaColetaEm: string | null): AvisoCalibracao | null {
  if (!selos.some((s) => SELOS_A_MELHORAR.includes(s as Selo))) return null;
  if (situacao === "na_fila") return { situacao: "na_fila", mensagem: MENSAGENS_MCP.calibracaoNaFila };
  if (situacao === "coletado") return { situacao: "coletado", mensagem: collectedMessage(ultimaColetaEm) };
  return { situacao: "estimada", mensagem: MENSAGENS_MCP.calibracaoEstimada };
}

/**
 * Põe o prédio na fila, se precisar, e monta o aviso (11.24). Recebe: cliente, id do prédio e o token de
 * quem consultou (nulo para a chave do painel, que não enfileira). Devolve: o aviso, ou nulo.
 */
export async function calibrationFor(db: M2Client, predioId: string, tokenId: string | null): Promise<AvisoCalibracao | null> {
  const [plantas, predio] = await Promise.all([
    db.from("m2_plantas").select("selo, especial").eq("predio_id", predioId),
    db.from("m2_predios").select("ultima_coleta_em").eq("id", predioId).maybeSingle(),
  ]);
  if (plantas.error) throw new Error(`Falha ao ler as plantas: ${plantas.error.message}`);
  if (predio.error) throw new Error(`Falha ao ler o prédio: ${predio.error.message}`);
  const selos = (plantas.data ?? []).filter((p) => !p.especial).map((p) => p.selo as string);
  if (!selos.some((s) => SELOS_A_MELHORAR.includes(s as Selo))) return null;

  let situacao: SituacaoFila = "sem_conta";
  if (tokenId) {
    const { data, error } = await db.rpc("m2_enfileira_calibracao", {
      p_predio: predioId, p_token: tokenId, p_max_conta_dia: FILA_MAX_PREDIOS_CONTA_DIA, p_recoleta_dias: COLETA_RECOLETA_DIAS,
    });
    if (error) throw new Error(`Falha ao pôr o prédio na fila de calibração: ${error.message}`);
    situacao = data as SituacaoFila;
  }
  return calibrationNotice(selos, situacao, predio.data?.ultima_coleta_em ?? null);
}
