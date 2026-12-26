// Contrato do MCP (seção 13.2; decisão do usuário, 19/12/2026: "como vou ter controle" sobre reconectar o MCP).
// O Claude, o Muse e os outros assistentes guardam, ao conectar, as instruções do servidor, a lista de ferramentas
// (nome, título, descrição, campos, dicas) e o HTML do formulário. Mudou qualquer um desses, quem já está conectado
// só vê a versão nova depois de reconectar (ou, em alguns assistentes, numa conversa nova). Este teste tira a foto do
// contrato em __contrato__/mcp.json: se ele falhar, a mudança mexeu no contrato. Aí, e só se a mudança é proposital,
// atualize a foto com `npm test -- -u` e escreva "precisa reconectar o MCP" no PR (CLAUDE.md, "Contrato do MCP").
import { beforeEach, describe, expect, it, vi } from "vitest";

let token: unknown = null;
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => undefined }));
vi.mock("@m2-real/db/server", () => ({
  createServiceClient: () => ({
    rpc: async () => ({ data: [], error: null }),
    from: () => {
      const consulta = { eq: () => consulta, is: () => consulta, maybeSingle: async () => ({ data: token, error: null }) };
      return { select: () => consulta, update: () => ({ eq: async () => ({ error: null }) }) };
    },
  }),
}));

const { mcpHandler } = await import("./handler");
const { BAIRROS_COBERTOS } = await import("@m2-real/ingestao/bairros");

const pedido = (id: number, method: string, params: Record<string, unknown> = {}) => new Request("http://localhost/api/mcp", {
  method: "POST",
  headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: "Bearer fpq_mcp_contrato" },
  body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
});
/** Resposta em JSON ou SSE ("data: {...}"), conforme o transporte. Devolve: o campo result. */
async function chamar(id: number, method: string, params?: Record<string, unknown>) {
  const t = await (await mcpHandler(pedido(id, method, params))).text();
  return JSON.parse(t.trim().startsWith("{") ? t : t.split("\n").find((l) => l.startsWith("data: "))!.slice(6)).result;
}

/**
 * Foto do contrato numa situação de conta. Recebe: a linha do token (conta, formulário). Devolve: instruções,
 * ferramentas em ordem de nome e os recursos com o HTML (o nome do recurso já leva o hash do HTML).
 */
async function foto(linha: unknown) {
  token = linha;
  const inicio = await chamar(1, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "contrato", version: "1" } });
  const ferramentas = ((await chamar(2, "tools/list")).tools as { name: string }[]).sort((a, b) => a.name.localeCompare(b.name));
  const recursos = ((await chamar(3, "resources/list")).resources ?? []) as { uri: string }[];
  return { instrucoes: inicio.instructions ?? null, ferramentas, recursos: recursos.map((r) => r.uri) };
}

beforeEach(() => {
  vi.unstubAllEnvs();
  // Ambiente fixo: a foto não pode depender de onde o teste roda. Premium aberto, como em produção.
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://fechouporquanto.com.br");
  vi.stubEnv("ASAAS_API_KEY", "chave-do-teste");
  vi.stubEnv("ASAAS_AMBIENTE", "producao");
});

describe("contrato do MCP (o que pede reconectar)", () => {
  it("instruções, ferramentas e formulário iguais à foto em __contrato__/mcp.json", async () => {
    const contrato = {
      conta_com_formulario: await foto({ id: "t", m2_clientes: { bloqueado_em: null, email: "a@exemplo.com" }, cliente_id: "c1", ui_cliente: "sim" }),
      conta_sem_formulario: await foto({ id: "t", m2_clientes: { bloqueado_em: null, email: "a@exemplo.com" }, cliente_id: "c1", ui_cliente: null }),
      chave_sem_conta: await foto({ id: "t", m2_clientes: { bloqueado_em: null }, cliente_id: null, ui_cliente: null }),
    };
    await expect(`${JSON.stringify(contrato, null, 2)}\n`).toMatchFileSnapshot("./__contrato__/mcp.json");
  });

  // 8.33 (decisão do usuário, 26/12/2026: "não tenho como avisar as pessoas" que precisam reconectar): bairro novo
  // não pode mexer no contrato. A lista e a contagem ficam só nas respostas (sobre, m2_bairro, "fora da cobertura").
  it("a lista de bairros e a contagem ficam fora do contrato (8.33)", async () => {
    const texto = JSON.stringify(await foto({ id: "t", m2_clientes: { bloqueado_em: null, email: "a@exemplo.com" }, cliente_id: "c1", ui_cliente: "sim" }));
    const exemplos = ["pinheiros", "vila-madalena"]; // os dois exemplos de slug da descrição do campo bairro
    const presentes = BAIRROS_COBERTOS.filter((b) => !exemplos.includes(b.slug) && (texto.includes(`"${b.slug}"`) || texto.includes(b.nome)));
    expect(presentes.map((b) => b.slug)).toEqual([]);
    expect(texto).not.toMatch(new RegExp(`\\b${BAIRROS_COBERTOS.length} bairros`));
  });
});
