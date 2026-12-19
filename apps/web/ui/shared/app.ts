// Bootstrap do formulário do chat (épico 8.26), portado do Reuna (ui/shared/app.ts): cria o App do ext-apps
// com os handlers ANTES do connect (o resultado da ferramenta chega uma vez só), aplica o tema do host
// (claro/escuro, variáveis e fontes) e responde vazio ao teardown.
import { App, applyDocumentTheme, applyHostFonts, applyHostStyleVariables, type McpUiHostContext } from "@modelcontextprotocol/ext-apps";

type ResultadoFerramenta = { structuredContent?: unknown; isError?: boolean };

/** Recebe: o que fazer com o resultado da ferramenta. Devolve: o App já conectando. */
export function criarFormulario(onResultado: (r: ResultadoFerramenta) => void): App {
  const app = new App({ name: "Fechou por Quanto — formulário", version: "1.0.0" });
  app.ontoolresult = (r) => onResultado(r as ResultadoFerramenta);
  app.onhostcontextchanged = aplicarTema;
  app.onteardown = async () => ({});
  void app.connect().then(() => aplicarTema(app.getHostContext()));
  return app;
}

/** Aplica o tema do host. Recebe: o contexto do host (pode faltar). */
export function aplicarTema(ctx: McpUiHostContext | undefined): void {
  if (!ctx) return;
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  if (ctx.styles?.css?.fonts) applyHostFonts(ctx.styles.css.fonts);
}

export const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** Cria um elemento com atributos e filhos, sem innerHTML (nada de injeção). */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...filhos: Array<Node | string>): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith("aria-") || k.startsWith("data-") || k === "for" || k === "inputmode") e.setAttribute(k, String(v));
    else (e as unknown as Record<string, unknown>)[k] = v;
  }
  e.append(...filhos);
  return e;
}
