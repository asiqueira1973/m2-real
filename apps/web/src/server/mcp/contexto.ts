/**
 * Contexto da requisição do MCP (épico 8.20; regra 11.24). SÓ SERVIDOR. O servidor MCP é stateless e as
 * ferramentas não recebem a credencial: o mcpHandler abre este contexto com o token OAuth da requisição
 * (nulo para a chave do painel), e as ferramentas o leem para pôr o prédio consultado na fila de calibração.
 * No 8.26 leva também a conta do token e se o assistente mostra formulários.
 */
import { AsyncLocalStorage } from "node:async_hooks";

export interface ContextoMcp {
  /** Id do token OAuth (m2_tokens_mcp) de quem consultou; nulo para a chave do painel. */
  tokenId: string | null;
  /** Conta (m2_clientes) do token OAuth; nula para a chave do painel. As ferramentas do relatório (8.26) só existem com conta. */
  clienteId?: string | null;
  /** Se o assistente mostra formulários (MCP Apps; 8.26): "sim" abre o formulário; "nao" usa a prévia com token. */
  ui?: "sim" | "nao";
  /** E-mail da conta do token (8.27): decide se o Premium aparece enquanto o Asaas está no sandbox (ASAAS_EMAILS_TESTE). */
  email?: string | null;
  /** Assistente em que o Fechou por Quanto não vende nem divulga o Premium (regra 11.30, 22/12/2026): hoje, o ChatGPT. */
  semVenda?: boolean;
}

/** Domínios de retorno do OAuth do ChatGPT. As regras de plugins da OpenAI não permitem vender assinatura digital (11.30). */
const DOMINIOS_CHATGPT = ["chatgpt.com", "openai.com"] as const;

/**
 * Se o cliente OAuth é o ChatGPT (regra 11.30). Usa o endereço de retorno, não o nome: o nome é livre no registro, e o
 * código de acesso só é entregue ao endereço registrado. Recebe: os redirect_uris do cliente. Devolve: verdadeiro se
 * algum é de um domínio da OpenAI ou de um subdomínio dele.
 */
export function ehChatGpt(redirectUris: readonly string[] | null | undefined): boolean {
  return (redirectUris ?? []).some((u) => {
    const host = URL.canParse(u) ? new URL(u).hostname : "";
    return DOMINIOS_CHATGPT.some((d) => host === d || host.endsWith(`.${d}`));
  });
}

export const contextoMcp = new AsyncLocalStorage<ContextoMcp>();

/** Recebe: nada. Devolve: o contexto da requisição em curso, ou um contexto sem token fora dela. */
export function currentContext(): ContextoMcp {
  return contextoMcp.getStore() ?? { tokenId: null };
}
