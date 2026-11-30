/**
 * Regra 11.13: prioridade de coleta e escolha dos prédios da rodada (funções puras).
 */
import { COLETA_MAX_PREDIOS, COLETA_RECOLETA_DIAS, PARTIDA_MAX_PLANTAS, PRIORIDADE_BONUS_PARTIDA, PRIORIDADE_PESO_SELO } from "../config/regras.js";

export type SeloPlanta = keyof typeof PRIORIDADE_PESO_SELO;

/** Ordem do pior para o melhor selo (o pior define o peso). */
const ORDEM_PIOR: readonly SeloPlanta[] = ["sem_dado", "estimada", "indicativa", "calibrada", "confirmada"];

/** Épico 8.16 (partida): dados do prédio para o bônus da 11.13. */
export interface Partida {
  /** Plantas não especiais do prédio. */
  qtdPlantas: number;
  /** Verdadeiro se o grupo do prédio ainda não tem fator de referência (11.10). */
  emPartida: boolean;
}

/**
 * prioridade_coleta = vendas de compra e venda dos últimos 24 meses × peso do pior selo; na partida
 * (épico 8.16), × PRIORIDADE_BONUS_PARTIDA se o prédio tem de 1 a PARTIDA_MAX_PLANTAS plantas não
 * especiais e o seu grupo ainda não tem fator de referência.
 * Recebe: quantidade de vendas na janela, os selos das plantas e (opcional) os dados da partida.
 * Devolve: a prioridade (0 quando todas as plantas já estão calibradas/confirmadas, ou sem vendas).
 */
export function collectionPriority(vendas24m: number, selos: readonly SeloPlanta[], partida?: Partida): number {
  const pior = ORDEM_PIOR.find((s) => selos.includes(s)) ?? "sem_dado";
  const base = vendas24m * PRIORIDADE_PESO_SELO[pior];
  // 11.13 (8.16): o bônus some sozinho quando a calibração grava o fator de referência do grupo.
  const bonus = partida?.emPartida && partida.qtdPlantas >= 1 && partida.qtdPlantas <= PARTIDA_MAX_PLANTAS;
  return bonus ? base * PRIORIDADE_BONUS_PARTIDA : base;
}

export interface PredioCandidato {
  id: string;
  prioridade: number;
  ultimaColetaEm: string | null;
}

/**
 * Prédios da rodada: os de maior prioridade (> 0), com coleta nula ou de mais de 90 dias,
 * no máximo COLETA_MAX_PREDIOS. Recebe: candidatos e o instante. Devolve: ids, do mais prioritário.
 */
export function pickBuildings(predios: readonly PredioCandidato[], agora: Date, limite = COLETA_MAX_PREDIOS): string[] {
  const corte = agora.getTime() - COLETA_RECOLETA_DIAS * 86_400_000;
  return predios
    .filter((p) => p.prioridade > 0 && (p.ultimaColetaEm === null || Date.parse(p.ultimaColetaEm) < corte))
    .sort((a, b) => b.prioridade - a.prioridade || a.id.localeCompare(b.id))
    .slice(0, limite)
    .map((p) => p.id);
}
