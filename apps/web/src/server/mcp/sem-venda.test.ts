// Regra 11.30 (decisão do usuário, 22/12/2026): no ChatGPT, o MCP não vende nem divulga o Premium. Nos outros assistentes, nada muda.
import { beforeEach, describe, expect, it, vi } from "vitest";

let token: unknown = null;
const execucoes = [{ rotina: "calibracao", status: "concluida", iniciada_em: new Date().toISOString(), concluida_em: new Date().toISOString() }];
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => undefined }));
vi.mock("@m2-real/db/server", () => ({
  createServiceClient: () => ({
    // m2_usa_token_mcp libera a chamada; m2_cota_relatorio diz que a cota acabou; as outras não têm linhas.
    rpc: async (nome: string) => ({ data: nome === "m2_usa_token_mcp" ? [{ token_id: "t", permitido: true, espera_s: 0 }] : nome === "m2_cota_relatorio" ? [{ usados: 3, limite: 3 }] : [], error: null }),
    from: (tabela: string) => {
      const linhas = tabela === "m2_execucoes_ingestao" ? execucoes : [];
      const q: Record<string, unknown> = {};
      for (const m of ["select", "eq", "is", "gte", "lte", "not", "order", "limit", "in"]) q[m] = () => q;
      q.range = async () => ({ data: linhas, error: null });
      q.maybeSingle = async () => ({ data: tabela === "m2_tokens_mcp" ? token : null, error: null });
      q.update = () => ({ eq: async () => ({ error: null }) });
      q.then = (ok: (v: unknown) => void) => ok({ data: linhas, error: null });
      return q;
    },
  }),
}));

const { mcpHandler } = await import("./handler");
const { ehChatGpt } = await import("./contexto");
const { aboutPayload } = await import("./sobre");
const { MENSAGENS_RELATORIO } = await import("./relatorio");

const VENDA = /premium|assinar|assinatura do|asaas|R\$ ?50|600 consultas/i;
const CHATGPT = ["https://chatgpt.com/connector/oauth/2J_abc"];
const CLAUDE = ["https://claude.ai/api/mcp/auth_callback"];
const conta = (redirect_uris: string[] | null, ui_cliente: "sim" | null = "sim") => ({
  id: "t", cliente_id: "c1", ui_cliente, m2_clientes: { bloqueado_em: null, email: "a@exemplo.com" }, m2_oauth_clientes: redirect_uris ? { redirect_uris } : null,
});

/** Chama o MCP como o assistente do token. Recebe: método e parâmetros. Devolve: o JSON-RPC da resposta (JSON ou SSE). */
async function chamar(method: string, params: Record<string, unknown> = {}) {
  const r = await mcpHandler(new Request("http://localhost/api/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: "Bearer fpq_mcp_x" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  }));
  const t = await r.text();
  return JSON.parse(t.trim().startsWith("{") ? t : t.split("\n").find((l) => l.startsWith("data: "))!.slice(6));
}
const ferramentas = async () => (await chamar("tools/list")).result.tools as { name: string }[];
const DO_PREMIUM = ["assinar_premium", "minha_assinatura", "cancelar_assinatura"];

beforeEach(() => {
  vi.unstubAllEnvs();
  vi.stubEnv("ASAAS_API_KEY", "chave-do-teste");
  vi.stubEnv("ASAAS_AMBIENTE", "producao");
});

describe("ehChatGpt: pelo endereço de retorno do OAuth", () => {
  it("reconhece chatgpt.com e openai.com e seus subdomínios", () => {
    for (const u of ["https://chatgpt.com/connector/oauth/x", "https://chat.openai.com/aip/cb", "https://platform.openai.com/cb"]) expect(ehChatGpt([u]), u).toBe(true);
  });
  it("não confunde outros endereços, inclusive parecidos ou inválidos", () => {
    for (const u of [CLAUDE[0]!, "https://chatgpt.com.exemplo.com/x", "https://notchatgpt.com/x", "https://exemplo.com/?u=chatgpt.com", "http://localhost:3000/cb", "lixo"]) expect(ehChatGpt([u]), u).toBe(false);
    expect(ehChatGpt([])).toBe(false);
    expect(ehChatGpt(null)).toBe(false);
  });
});

describe("Premium por assistente (11.30)", () => {
  it.each(["sim", null] as const)("ChatGPT (formulário: %s): sem as 3 ferramentas e sem nenhum texto do Premium na lista", async (ui) => {
    token = conta(CHATGPT, ui);
    const lista = await ferramentas();
    expect(lista.map((f) => f.name)).toEqual(expect.arrayContaining(["sobre", "avaliar_apartamento", "registrar_relatorio", "meus_relatorios"]));
    for (const nome of DO_PREMIUM) expect(lista.map((f) => f.name)).not.toContain(nome);
    expect(JSON.stringify(lista)).not.toMatch(VENDA);
    expect(JSON.stringify(lista)).not.toMatch(/quer_premium/);
  });
  it.each([["Claude", CLAUDE], ["token sem cliente OAuth", null]] as const)("%s: as 3 ferramentas continuam", async (_, uris) => {
    token = conta(uris as string[] | null);
    expect((await ferramentas()).map((f) => f.name)).toEqual(expect.arrayContaining(DO_PREMIUM));
  });
  it("ChatGPT: chamar assinar_premium direto não devolve link", async () => {
    token = conta(CHATGPT);
    const r = await chamar("tools/call", { name: "assinar_premium", arguments: {} });
    expect(r.error ?? r.result.isError).toBeTruthy();
    expect(JSON.stringify(r)).not.toMatch(/https?:/);
  });
  it("sobre: no ChatGPT sem Premium; no Claude com", async () => {
    token = conta(CHATGPT);
    expect(JSON.stringify(await chamar("tools/call", { name: "sobre", arguments: {} }))).not.toMatch(VENDA);
    token = conta(CLAUDE);
    expect(JSON.stringify(await chamar("tools/call", { name: "sobre", arguments: {} }))).toMatch(/assinar_premium/);
    expect(aboutPayload([], null, true).ferramentas.relatorio).toMatch(/3 por mês/);
  });
  it("cota esgotada: no ChatGPT só diz quando volta; no Claude aponta o Premium", () => {
    expect(MENSAGENS_RELATORIO.cotaEsgotada(3, true, true)).toBe("Você já gerou os 3 relatórios deste mês. A cota volta no dia 1º.");
    expect(MENSAGENS_RELATORIO.cotaEsgotada(3, false, true)).not.toMatch(VENDA);
    expect(MENSAGENS_RELATORIO.cotaEsgotada(3, true, false)).toMatch(/assinar_premium/);
  });
});
