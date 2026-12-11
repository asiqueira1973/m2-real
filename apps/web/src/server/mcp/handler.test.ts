// Épico 8.10: o mcpHandler com as duas credenciais (6.3) e o limite de uso (regra 11.22).
import { beforeEach, describe, expect, it, vi } from "vitest";

let rpcLinhas: unknown[] = [];
let chave: unknown = null;
// Token lido sem contar uso (mensagens de protocolo): linha de m2_tokens_mcp com a conta.
let token: unknown = null;
const rpc = vi.fn();
const after = vi.fn();
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => after(fn) }));
vi.mock("@m2-real/db/server", () => ({
  createServiceClient: () => ({
    rpc: async (...a: unknown[]) => { rpc(...a); return { data: rpcLinhas, error: null }; },
    from: (tabela: string) => {
      const consulta = { eq: () => consulta, is: () => consulta, maybeSingle: async () => ({ data: tabela === "m2_tokens_mcp" ? token : chave, error: null }) };
      return { select: () => consulta, update: () => ({ eq: async () => ({ error: null }) }) };
    },
  }),
}));

const { mcpHandler } = await import("./handler");

// Pedido "initialize" do MCP: responde sem tocar no banco, então serve para ver se a credencial passou.
const INITIALIZE = { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "teste", version: "1" } } };
const TOOLS_LIST = { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} };
const TOOLS_CALL = { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "sobre", arguments: {} } };
const pedido = (credencial?: string, corpo: unknown = INITIALIZE) => new Request("http://localhost/api/mcp", {
  method: "POST",
  headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(credencial ? { authorization: `Bearer ${credencial}` } : {}) },
  body: JSON.stringify(corpo),
});

beforeEach(() => {
  rpcLinhas = [];
  chave = null;
  token = null;
  rpc.mockReset();
  after.mockReset();
});

describe("mcpHandler (6.3; 11.22)", () => {
  it("sem credencial → 401 com resource_metadata", async () => {
    const r = await mcpHandler(pedido());
    expect(r.status).toBe(401);
    expect(r.headers.get("www-authenticate")).toContain("resource_metadata=");
  });
  it("token OAuth ativo passa e não usa o after() da chave", async () => {
    token = { id: "t", m2_clientes: { bloqueado_em: null } };
    const r = await mcpHandler(pedido("fpq_mcp_valido"));
    expect(r.status).toBe(200);
    expect(after).not.toHaveBeenCalled();
  });
  it("token revogado ou de conta bloqueada (a função não devolve linha) → 401", async () => {
    expect((await mcpHandler(pedido("fpq_mcp_revogado"))).status).toBe(401);
    expect((await mcpHandler(pedido("fpq_mcp_revogado", TOOLS_CALL))).status).toBe(401);
  });
  it("token de conta bloqueada no protocolo → 401", async () => {
    token = { id: "t", m2_clientes: { bloqueado_em: "2026-11-30T10:00:00Z" } };
    expect((await mcpHandler(pedido("fpq_mcp_bloqueado"))).status).toBe(401);
  });
  it("token no limite, em tools/call → 429 com Retry-After", async () => {
    rpcLinhas = [{ token_id: "t", permitido: false, espera_s: 17 }];
    const r = await mcpHandler(pedido("fpq_mcp_cheio", TOOLS_CALL));
    expect([r.status, r.headers.get("retry-after")]).toEqual([429, "17"]);
    expect(rpc).toHaveBeenCalledTimes(1);
  });
  it("11.22: initialize e tools/list não contam uso nem caem no limite (conta no teto ainda conecta)", async () => {
    token = { id: "t", m2_clientes: { bloqueado_em: null } };
    rpcLinhas = [{ token_id: "t", permitido: false, espera_s: 17 }];
    expect((await mcpHandler(pedido("fpq_mcp_cheio", INITIALIZE))).status).toBe(200);
    expect((await mcpHandler(pedido("fpq_mcp_cheio", TOOLS_LIST))).status).toBe(200);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("diretório de conectores: tools/list com título legível, dicas de só leitura, campos descritos e sem anyOf/oneOf/nullable", async () => {
    token = { id: "t", m2_clientes: { bloqueado_em: null } };
    const r = await mcpHandler(pedido("fpq_mcp_valido", TOOLS_LIST));
    const texto = await r.text();
    // A resposta vem em JSON ou em SSE (linha "data: {...}"), conforme o transporte.
    const json = JSON.parse(texto.trim().startsWith("{") ? texto : texto.split("\n").find((l) => l.startsWith("data: "))!.slice(6));
    const ferramentas = json.result.tools as { name: string; title?: string; annotations?: Record<string, unknown>; inputSchema: { properties?: Record<string, { description?: string }> } }[];
    expect(ferramentas.map((f) => f.name).sort()).toEqual(["avaliar_apartamento", "buscar_predio", "comparaveis", "ficha_predio", "m2_bairro", "sobre", "vendas_predio"]);
    for (const f of ferramentas) {
      expect(f.title, f.name).toBeTruthy();
      expect(f.title, f.name).not.toBe(f.name);
      expect(f.annotations, f.name).toMatchObject({ title: f.title, readOnlyHint: true, destructiveHint: false, openWorldHint: false });
      for (const [campo, def] of Object.entries(f.inputSchema.properties ?? {})) expect(def.description, `${f.name}.${campo}`).toBeTruthy();
      expect(JSON.stringify(f.inputSchema), f.name).not.toMatch(/"(anyOf|oneOf|nullable)"/);
    }
  });
  it("chave do painel ativa passa e grava o último uso depois da resposta", async () => {
    chave = { id: "k", ativa: true };
    expect((await mcpHandler(pedido("chave-do-painel"))).status).toBe(200);
    expect(after).toHaveBeenCalledTimes(1);
  });
});
