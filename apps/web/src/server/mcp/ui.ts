/**
 * Recurso MCP Apps do formulário do chat (épico 8.26), portado do Reuna. SÓ SERVIDOR. O HTML de ui/formulario é
 * montado por scripts/build-ui.mts e embutido em ./ui/generated.ts (fora do git). O endereço leva o hash do
 * conteúdo, porque o assistente guarda o HTML em cache por endereço. Sem _meta.ui.csp: vale o padrão do ext-apps
 * (sem rede própria); o formulário só fala com o servidor por callServerTool.
 */
import { createHash } from "node:crypto";
import { registerAppResource, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import type { McpServer } from "@modelcontextprotocol/server";
import { FORMULARIO_HTML } from "./ui/generated";

/**
 * Versão do endereço: muda quando o assistente pode ter guardado uma leitura ruim do recurso (19/12/2026: o Claude
 * parou de pedir o HTML depois de uma leitura recusada, e o HTML em si não tinha mudado).
 */
const VERSAO_URI = "2";
export const FORMULARIO_URI = `ui://fechouporquanto/formulario-${createHash("sha256").update(VERSAO_URI).update(FORMULARIO_HTML).digest("hex").slice(0, 12)}.html`;

/** Registra o HTML do formulário como recurso. Recebe: o servidor MCP. Devolve: nada. */
export function registrarRecursoDoFormulario(server: McpServer): void {
  registerAppResource(server, "Fechou por Quanto — formulário", FORMULARIO_URI, { mimeType: RESOURCE_MIME_TYPE, description: "Fechou por Quanto" }, async () => ({
    contents: [{ uri: FORMULARIO_URI, mimeType: RESOURCE_MIME_TYPE, text: FORMULARIO_HTML }],
  }));
}
