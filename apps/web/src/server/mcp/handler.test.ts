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
const { MENSAGENS_RELATORIO } = await import("./relatorio");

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
  vi.unstubAllEnvs();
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
  it("8.26: conta com formulário vê abrir_formulario, salvar (só do formulário), o recurso ui:// e a prévia de reserva; sem formulário, registrar_relatorio", async () => {
    const lerJson = async (r: Response) => { const t = await r.text(); return JSON.parse(t.trim().startsWith("{") ? t : t.split("\n").find((l) => l.startsWith("data: "))!.slice(6)); };
    const nomes = async () => ((await lerJson(await mcpHandler(pedido("fpq_mcp_valido", TOOLS_LIST)))).result.tools as { name: string; annotations: Record<string, unknown>; title: string; _meta?: { ui?: { visibility?: string[] } } }[]);
    vi.stubEnv("ASAAS_API_KEY", "chave");
    vi.stubEnv("ASAAS_AMBIENTE", "producao");
    token = { id: "t", m2_clientes: { bloqueado_em: null }, cliente_id: "c1", ui_cliente: "sim" };
    const comUi = await nomes();
    expect(comUi.map((f) => f.name)).toEqual(expect.arrayContaining(["abrir_formulario_relatorio", "salvar_relatorio", "meus_relatorios", "apagar_relatorio"]));
    // Saída de emergência (8.26): o Claude às vezes não desenha o formulário (não pede o HTML); a prévia no chat segue disponível.
    expect(comUi.map((f) => f.name)).toContain("registrar_relatorio");
    expect(MENSAGENS_RELATORIO.formularioAberto).toMatch(/registrar_relatorio/);
    // 8.27: o Premium também só aparece com conta; cancelar é destrutivo.
    expect(comUi.map((f) => f.name)).toEqual(expect.arrayContaining(["assinar_premium", "minha_assinatura", "cancelar_assinatura"]));
    expect(comUi.find((f) => f.name === "cancelar_assinatura")!.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true });
    expect(comUi.find((f) => f.name === "salvar_relatorio")!._meta?.ui?.visibility).toEqual(["app"]);
    // 8.38: a calculadora abre pelo modelo; buscar e calcular são só da tela.
    expect(comUi.find((f) => f.name === "abrir_calculadora_venda")!._meta?.ui?.visibility).toEqual(["model"]);
    for (const nome of ["calculadora_buscar_local", "calcular_venda"]) expect(comUi.find((f) => f.name === nome)!._meta?.ui?.visibility, nome).toEqual(["app"]);
    for (const f of comUi) expect(f.annotations, f.name).toMatchObject({ title: f.title, readOnlyHint: expect.any(Boolean), destructiveHint: expect.any(Boolean), openWorldHint: ["assinar_premium", "cancelar_assinatura"].includes(f.name) });
    expect(comUi.find((f) => f.name === "apagar_relatorio")!.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true });
    const recursos = await lerJson(await mcpHandler(pedido("fpq_mcp_valido", { jsonrpc: "2.0", id: 4, method: "resources/list", params: {} })));
    expect(recursos.result.resources[0].uri).toMatch(/^ui:\/\/fechouporquanto\/formulario-[0-9a-f]{12}\.html$/);
    // 8.38: o endereço que os assistentes já conectados guardaram continua respondendo com o formulário atual.
    const html = async (uri: string) => (await lerJson(await mcpHandler(pedido("fpq_mcp_valido", { jsonrpc: "2.0", id: 5, method: "resources/read", params: { uri } })))).result.contents[0].text as string;
    expect(await html("ui://fechouporquanto/formulario-c0a18af1e258.html")).toBe(await html(recursos.result.resources[0].uri));
    const calculadora = (recursos.result.resources as { uri: string }[]).find((x) => x.uri.includes("/calculadora-") && !x.uri.includes("107fab36e653"))!;
    expect(await html("ui://fechouporquanto/calculadora-107fab36e653.html")).toBe(await html(calculadora.uri));

    token = { id: "t", m2_clientes: { bloqueado_em: null }, cliente_id: "c1", ui_cliente: null };
    const semUi = (await nomes()).map((f) => f.name);
    expect(semUi).toEqual(expect.arrayContaining(["registrar_relatorio", "meus_relatorios", "apagar_relatorio"]));
    expect(semUi).not.toContain("abrir_formulario_relatorio");
    expect(semUi).not.toContain("abrir_calculadora_venda");
    // 8.38: a calculadora em texto aparece com e sem formulário (o Muse não mostra a tela).
    expect(semUi).toContain("estimar_venda");
    expect(comUi.map((f) => f.name)).toContain("estimar_venda");

    token = { id: "t", m2_clientes: { bloqueado_em: null }, cliente_id: null, ui_cliente: "sim" };
    expect((await nomes()).map((f) => f.name)).not.toContain("meus_relatorios");
    expect((await nomes()).map((f) => f.name)).not.toContain("assinar_premium");
    expect((await nomes()).map((f) => f.name)).not.toContain("estimar_venda");
  });
  it("8.27: com a chave de teste do Asaas, o Premium só aparece para os e-mails de ASAAS_EMAILS_TESTE", async () => {
    const lerJson = async (r: Response) => { const t = await r.text(); return JSON.parse(t.trim().startsWith("{") ? t : t.split("\n").find((l) => l.startsWith("data: "))!.slice(6)); };
    const nomes = async () => ((await lerJson(await mcpHandler(pedido("fpq_mcp_valido", TOOLS_LIST)))).result.tools as { name: string }[]).map((f) => f.name);
    vi.stubEnv("ASAAS_API_KEY", "chave");
    vi.stubEnv("ASAAS_AMBIENTE", "sandbox");
    vi.stubEnv("ASAAS_EMAILS_TESTE", "teste@exemplo.com, outro@exemplo.com");
    token = { id: "t", m2_clientes: { bloqueado_em: null, email: "Teste@Exemplo.com" }, cliente_id: "c1", ui_cliente: "sim" };
    expect(await nomes()).toContain("assinar_premium");
    token = { id: "t", m2_clientes: { bloqueado_em: null, email: "ana@exemplo.com" }, cliente_id: "c1", ui_cliente: "sim" };
    expect(await nomes()).not.toContain("assinar_premium");
    // Sem chave, ninguém vê.
    vi.stubEnv("ASAAS_API_KEY", "");
    token = { id: "t", m2_clientes: { bloqueado_em: null, email: "teste@exemplo.com" }, cliente_id: "c1", ui_cliente: "sim" };
    expect(await nomes()).not.toContain("assinar_premium");
  });
  it("8.26: o HTML do formulário é lido por resources/read mesmo quando o request não traz o modo de formulário", async () => {
    const lerJson = async (r: Response) => { const t = await r.text(); return JSON.parse(t.trim().startsWith("{") ? t : t.split("\n").find((l) => l.startsWith("data: "))!.slice(6)); };
    token = { id: "t", m2_clientes: { bloqueado_em: null }, cliente_id: "c1", ui_cliente: "sim" };
    const lista = await lerJson(await mcpHandler(pedido("fpq_mcp_valido", { jsonrpc: "2.0", id: 4, method: "resources/list", params: {} })));
    const uri = lista.result.resources[0].uri as string;
    const ler = (params: Record<string, unknown>) => mcpHandler(pedido("fpq_mcp_valido", { jsonrpc: "2.0", id: 5, method: "resources/read", params: { uri, ...params } }));
    for (const ui of ["sim", "nao", null]) {
      token = { id: "t", m2_clientes: { bloqueado_em: null }, cliente_id: "c1", ui_cliente: ui };
      const r = await lerJson(await ler({}));
      expect(r.result?.contents?.[0]?.text, `ui_cliente=${ui}`).toMatch(/<html/i);
    }
    // O host que desenha o formulário pode anunciar capacidades sem a extensão de UI (revisão 2026-07-28).
    token = { id: "t", m2_clientes: { bloqueado_em: null }, cliente_id: "c1", ui_cliente: "sim" };
    const semExtensao = await lerJson(await ler({ _meta: { "io.modelcontextprotocol/clientCapabilities": {} } }));
    expect(semExtensao.result?.contents?.[0]?.text).toMatch(/<html/i);
  });
  it("8.26: registrar_relatorio sem confirmar devolve a prévia e o token, sem gravar; com token errado, recusa", async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY ??= "chave-de-teste";
    token = { id: "t", m2_clientes: { bloqueado_em: null }, cliente_id: "c1", ui_cliente: "nao" };
    rpcLinhas = [{ token_id: "t", permitido: true, espera_s: 0 }];
    const args = { predio_id: "11111111-1111-4111-8111-111111111111", publico: "comprador", nome: "Ana Souza", creci: "12345", creci_uf: "SP", telefone: "11987654321" };
    const chamar = async (a: Record<string, unknown>) => {
      const r = await mcpHandler(pedido("fpq_mcp_valido", { jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "registrar_relatorio", arguments: a } }));
      const t = await r.text();
      return JSON.parse(t.trim().startsWith("{") ? t : t.split("\n").find((l) => l.startsWith("data: "))!.slice(6)).result;
    };
    const previa = await chamar(args);
    expect(previa.structuredContent).toMatchObject({ ok: true, previa: { quem_assina: { creci: "CRECI 12345/SP" } }, token_previa: expect.stringMatching(/^\d+\.[0-9a-f]{64}$/) });
    expect(rpc.mock.calls.map((c) => c[0])).toEqual(["m2_usa_token_mcp"]);
    const recusa = await chamar({ ...args, nome: "Outra Pessoa", confirmar: true, token_previa: previa.structuredContent.token_previa });
    expect(recusa.isError).toBe(true);
    expect(recusa.content[0].text).toMatch(/prévia/);
    expect(rpc.mock.calls.map((c) => c[0])).toEqual(["m2_usa_token_mcp", "m2_usa_token_mcp"]);
  });
  it("chave do painel ativa passa e grava o último uso depois da resposta", async () => {
    chave = { id: "k", ativa: true };
    expect((await mcpHandler(pedido("chave-do-painel"))).status).toBe(200);
    expect(after).toHaveBeenCalledTimes(1);
  });
});
