/**
 * Suporte do assistente a formulários (MCP Apps; épico 8.26), portado do Reuna (client-capabilities.ts). SÓ SERVIDOR.
 * O servidor é stateless: o initialize de 2025 diz as capacidades uma vez, e o handler guarda a resposta no token
 * (m2_tokens_mcp.ui_cliente); a revisão 2026-07-28 manda as capacidades em todo request.
 */
import { getUiCapability, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";

/** Chave do envelope da revisão 2026-07-28 que leva as capacidades do cliente. */
const CHAVE_CAPACIDADES = "io.modelcontextprotocol/clientCapabilities";

/** "sim": anunciou a extensão de UI com o MIME do ext-apps; "nao": anunciou capacidades sem ela; "desconhecido": não disse. */
export type SuporteAUi = "sim" | "nao" | "desconhecido";

/**
 * Lê o suporte a formulários do corpo JSON-RPC já lido. Recebe: o corpo (objeto ou lote). Devolve: sim, nao ou desconhecido.
 * Na 2026-07-28 vem em params._meta; no initialize de 2025, em params.capabilities. Num lote vale o primeiro item.
 */
export function suporteAUi(corpo: unknown): SuporteAUi {
  const msg = Array.isArray(corpo) ? corpo[0] : corpo;
  const params = (msg as { params?: Record<string, unknown> } | null | undefined)?.params;
  const meta = params?._meta as Record<string, unknown> | undefined;
  const caps = (meta?.[CHAVE_CAPACIDADES] ?? params?.capabilities) as Parameters<typeof getUiCapability>[0];
  if (!caps || typeof caps !== "object") return "desconhecido";
  return getUiCapability(caps)?.mimeTypes?.includes(RESOURCE_MIME_TYPE) ? "sim" : "nao";
}

/**
 * Decide o modo desta requisição. Recebe: o que o request disse e o que ficou guardado no token. Devolve: "sim" ou "nao".
 * Sem nenhuma informação, "nao": o assistente recebe o caminho com prévia, que funciona em qualquer cliente.
 */
export function modoUi(dito: SuporteAUi, guardado: string | null): "sim" | "nao" {
  if (dito !== "desconhecido") return dito;
  return guardado === "sim" ? "sim" : "nao";
}
