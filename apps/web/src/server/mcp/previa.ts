/**
 * Token da prévia do assistente sem formulário (épico 8.26), portado do Reuna (preview-token.ts). SÓ SERVIDOR.
 * Chamada 1: o servidor devolve a prévia e um token HMAC que amarra o token OAuth, a ação e os dados normalizados.
 * Chamada 2: com confirmar=true e o mesmo token, grava. Se a pessoa (ou o modelo) mudar qualquer dado, o token
 * deixa de valer e é preciso uma prévia nova.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { PREVIA_SEGUNDOS } from "@m2-real/ingestao/regras";

/**
 * Segredo do HMAC. Recebe: o ambiente. Devolve: MCP_PREVIEW_SECRET (32+ caracteres) ou, sem ele, um segredo
 * derivado da chave de serviço do Supabase (que já existe em todo ambiente e nunca sai do servidor).
 */
export function segredoDaPrevia(env: NodeJS.ProcessEnv = process.env): string {
  const proprio = env.MCP_PREVIEW_SECRET ?? "";
  if (proprio.length >= 32) return proprio;
  const base = env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!base) throw new Error("Sem segredo para a prévia (MCP_PREVIEW_SECRET ou SUPABASE_SERVICE_ROLE_KEY).");
  return createHmac("sha256", base).update("fechouporquanto:previa:v1").digest("hex");
}

/** JSON canônico (chaves em ordem em todos os níveis): o mesmo dado dá sempre o mesmo texto e o mesmo HMAC. */
export function jsonCanonico(valor: unknown): string {
  if (Array.isArray(valor)) return `[${valor.map(jsonCanonico).join(",")}]`;
  if (valor && typeof valor === "object") {
    const chaves = Object.keys(valor as Record<string, unknown>).filter((k) => (valor as Record<string, unknown>)[k] !== undefined).sort();
    return `{${chaves.map((k) => `${JSON.stringify(k)}:${jsonCanonico((valor as Record<string, unknown>)[k])}`).join(",")}}`;
  }
  return JSON.stringify(valor ?? null);
}

function assinar(segredo: string, sub: string, acao: string, dados: unknown, exp: number): string {
  return createHmac("sha256", segredo).update(`${sub}\n${acao}\n${jsonCanonico(dados)}\n${exp}`).digest("hex");
}

/** Emite o token "<exp>.<hmac>". Recebe: segredo, token OAuth (sub), ação, dados normalizados e o relógio em segundos. */
export function emitirTokenDePrevia(segredo: string, sub: string, acao: string, dados: unknown, agora = Math.floor(Date.now() / 1000)): string {
  const exp = agora + PREVIA_SEGUNDOS;
  return `${exp}.${assinar(segredo, sub, acao, dados, exp)}`;
}

export type ConferenciaDoToken = "ok" | "malformado" | "vencido" | "divergente";

/** Confere o token da chamada 2 em tempo constante. Recebe: os mesmos campos e o token. Devolve: ok ou o motivo da recusa. */
export function conferirTokenDePrevia(segredo: string, sub: string, acao: string, dados: unknown, token: unknown, agora = Math.floor(Date.now() / 1000)): ConferenciaDoToken {
  if (typeof token !== "string") return "malformado";
  const m = /^(\d{1,12})\.([0-9a-f]{64})$/.exec(token);
  if (!m) return "malformado";
  const exp = Number(m[1]);
  if (exp <= agora) return "vencido";
  const esperado = Buffer.from(assinar(segredo, sub, acao, dados, exp), "hex");
  const recebido = Buffer.from(m[2]!, "hex");
  return esperado.length === recebido.length && timingSafeEqual(esperado, recebido) ? "ok" : "divergente";
}
