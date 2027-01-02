/**
 * Recursos MCP Apps do formulário do chat (épico 8.26) e da calculadora de venda (8.38), portado do Reuna. SÓ SERVIDOR. O HTML de ui/formulario é
 * montado por scripts/build-ui.mts e embutido em ./ui/generated.ts (fora do git). O endereço leva o hash do
 * conteúdo, porque o assistente guarda o HTML em cache por endereço. Sem _meta.ui.csp: vale o padrão do ext-apps
 * (sem rede própria); o formulário só fala com o servidor por callServerTool.
 */
import { createHash } from "node:crypto";
import { registerAppResource, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import type { McpServer } from "@modelcontextprotocol/server";
import { CALCULADORA_HTML, FORMULARIO_HTML } from "./ui/generated";

/**
 * Versão do endereço: muda quando o assistente pode ter guardado uma leitura ruim do recurso (19/12/2026: o Claude
 * parou de pedir o HTML depois de uma leitura recusada, e o HTML em si não tinha mudado).
 */
const VERSAO_URI = "2";
export const FORMULARIO_URI = `ui://fechouporquanto/formulario-${createHash("sha256").update(VERSAO_URI).update(FORMULARIO_HTML).digest("hex").slice(0, 12)}.html`;

/**
 * Endereço do formulário antes das cores da marca (8.38). Quem conectou antes guardou a lista de ferramentas com este
 * endereço; ele continua respondendo, com o HTML atual, para o formulário dessas pessoas não quebrar.
 */
const FORMULARIO_URI_ANTERIOR = "ui://fechouporquanto/formulario-c0a18af1e258.html";

/** Registra o HTML do formulário como recurso, no endereço atual e no anterior. Recebe: o servidor MCP. Devolve: nada. */
export function registrarRecursoDoFormulario(server: McpServer): void {
  for (const [nome, uri] of [["Fechou por Quanto — formulário", FORMULARIO_URI], ["Fechou por Quanto — formulário (endereço anterior)", FORMULARIO_URI_ANTERIOR]] as const) {
    registerAppResource(server, nome, uri, { mimeType: RESOURCE_MIME_TYPE, description: "Fechou por Quanto" }, async () => ({
      contents: [{ uri, mimeType: RESOURCE_MIME_TYPE, text: FORMULARIO_HTML }],
    }));
  }
}

/** Calculadora de venda (8.38): HTML e endereço próprios, para uma mudança nela não trocar o do formulário do relatório. */
export const CALCULADORA_URI = `ui://fechouporquanto/calculadora-${createHash("sha256").update(CALCULADORA_HTML).digest("hex").slice(0, 12)}.html`;

/** Endereço da primeira versão publicada (02/01/2027). Continua respondendo, com o HTML atual, para quem ainda tem a lista antiga guardada. */
const CALCULADORA_URI_ANTERIOR = "ui://fechouporquanto/calculadora-107fab36e653.html";

/** Registra o HTML da calculadora como recurso, no endereço atual e no anterior. Recebe: o servidor MCP. Devolve: nada. */
export function registrarRecursoDaCalculadora(server: McpServer): void {
  for (const [nome, uri] of [["Fechou por Quanto — calculadora de venda", CALCULADORA_URI], ["Fechou por Quanto — calculadora de venda (endereço anterior)", CALCULADORA_URI_ANTERIOR]] as const) {
    registerAppResource(server, nome, uri, { mimeType: RESOURCE_MIME_TYPE, description: "Fechou por Quanto" }, async () => ({
      contents: [{ uri, mimeType: RESOURCE_MIME_TYPE, text: CALCULADORA_HTML }],
    }));
  }
}
