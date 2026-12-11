/**
 * Série do IPCA (épico 8.21; regra 11.25): baixa a variação mensal do IPCA do Banco Central (SGS, série
 * 433), encadeia num índice (base 100 antes do primeiro mês) e grava em m2_ipca, um registro por mês.
 * O MCP corrige as vendas pela inflação com esse índice. Roda junto da carga mensal do ITBI (cli.ts) e
 * nunca derruba a carga: a falha volta como resultado, para o log.
 */
import type { M2Client } from "@m2-real/db";
import { IPCA_INICIO, IPCA_TEMPO_LIMITE_MS } from "../config/regras.js";

const [ANO_INICIO, MES_INICIO] = IPCA_INICIO.split("-");

/** API pública do SGS (Banco Central): IPCA, variação % no mês, desde o primeiro mês da base. */
export const IPCA_URL = `https://api.bcb.gov.br/dados/serie/bcdata.sgs.433/dados?formato=json&dataInicial=01/${MES_INICIO}/${ANO_INICIO}`;

export type MesIpca = { mes: string; variacao_pct: number };
export type IndiceIpca = MesIpca & { indice: number };

/**
 * Lê a resposta do SGS. Recebe: o JSON ([{ data: "dd/mm/aaaa", valor: "0.25" }]). Devolve: um item por mês
 * (1º dia do mês, AAAA-MM-01); linha com data ou valor inválido fica de fora. Lança se não for uma lista.
 */
export function parseSgs(json: unknown): MesIpca[] {
  if (!Array.isArray(json)) throw new Error("Resposta inesperada da série do IPCA no Banco Central.");
  const meses: MesIpca[] = [];
  for (const linha of json as { data?: unknown; valor?: unknown }[]) {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(linha?.data ?? ""));
    const valor = String(linha?.valor ?? "").trim();
    if (!m || valor === "" || !Number.isFinite(Number(valor))) continue;
    meses.push({ mes: `${m[3]}-${m[2]}-01`, variacao_pct: Number(valor) });
  }
  return meses;
}

/**
 * Encadeia a variação mensal num índice: base 100 antes do primeiro mês; cada mês multiplica por
 * (1 + variação/100). Recebe: meses em qualquer ordem. Devolve: em ordem de mês, com o índice.
 */
export function chainIndex(meses: readonly MesIpca[]): IndiceIpca[] {
  let indice = 100;
  return [...meses].sort((a, b) => a.mes.localeCompare(b.mes)).map((m) => {
    indice *= 1 + m.variacao_pct / 100;
    return { ...m, indice: Math.round(indice * 1e6) / 1e6 };
  });
}

type Buscar = (url: string, init?: { signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

/**
 * Atualiza m2_ipca (idempotente: upsert por mês). Recebe: cliente service role e, nos testes, o fetch e o
 * tempo-limite (IPCA_TEMPO_LIMITE_MS: passado dele, a consulta é abortada e vira erro).
 * Devolve: { ok, meses, ultimo_mes } ou { ok: false, erro } — nunca lança (a carga do ITBI continua).
 */
export async function refreshIpca(db: M2Client, buscar: Buscar = fetch as never, tempoLimiteMs = IPCA_TEMPO_LIMITE_MS): Promise<{ ok: true; meses: number; ultimo_mes: string } | { ok: false; erro: string }> {
  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), tempoLimiteMs);
  try {
    const resposta = await buscar(IPCA_URL, { signal: controle.signal });
    if (!resposta.ok) throw new Error(`Banco Central respondeu ${resposta.status} na série do IPCA.`);
    const linhas = chainIndex(parseSgs(await resposta.json()));
    if (!linhas.length) throw new Error("A série do IPCA veio vazia.");
    const { error } = await db.from("m2_ipca").upsert(linhas, { onConflict: "mes" });
    if (error) throw new Error(`Falha ao gravar o IPCA: ${error.message}`);
    return { ok: true, meses: linhas.length, ultimo_mes: linhas.at(-1)!.mes.slice(0, 7) };
  } catch (e) {
    const erro = controle.signal.aborted ? `Banco Central sem resposta em ${tempoLimiteMs} ms (tempo esgotado).` : (e as Error).message;
    return { ok: false, erro };
  } finally {
    clearTimeout(relogio);
  }
}
