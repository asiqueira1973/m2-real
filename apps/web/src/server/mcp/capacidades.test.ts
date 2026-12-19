// Épico 8.26: o servidor descobre se o assistente mostra formulários (MCP Apps).
import { describe, expect, it } from "vitest";
import { RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { modoUi, suporteAUi } from "./capacidades";

const ui = { extensions: { "io.modelcontextprotocol/ui": { mimeTypes: [RESOURCE_MIME_TYPE] } } };

describe("suporteAUi e modoUi (8.26)", () => {
  it("initialize de 2025: lê params.capabilities", () => {
    expect(suporteAUi({ method: "initialize", params: { capabilities: ui } })).toBe("sim");
    expect(suporteAUi({ method: "initialize", params: { capabilities: {} } })).toBe("nao");
  });
  it("revisão 2026-07-28: lê params._meta em qualquer request, e o lote usa o primeiro item", () => {
    expect(suporteAUi([{ method: "tools/list", params: { _meta: { "io.modelcontextprotocol/clientCapabilities": ui } } }])).toBe("sim");
  });
  it("sem capacidades no request: desconhecido; vale o que ficou guardado no token, senão a prévia", () => {
    const dito = suporteAUi({ method: "tools/list", params: {} });
    expect(dito).toBe("desconhecido");
    expect(suporteAUi(null)).toBe("desconhecido");
    expect(modoUi(dito, "sim")).toBe("sim");
    expect(modoUi(dito, null)).toBe("nao");
    expect(modoUi("nao", "sim")).toBe("nao");
  });
});
