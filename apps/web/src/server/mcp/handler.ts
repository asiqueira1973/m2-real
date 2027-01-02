/**
 * Servidor MCP do Fechou por Quanto (seções 6.3 e 13.2; épico 8.9). SÓ SERVIDOR: usa a credencial de
 * serviço (fica em src/server/, como manda o CLAUDE.md; a rota só reexporta). Stateless (mcp-handler 2.x).
 * Exige Authorization: Bearer <chave ou token OAuth> (401 com a mensagem da seção 15; 429 no limite
 * da regra 11.22, que só conta tools/call).
 */
import { createServiceClient } from "@m2-real/db/server";
import { createMcpHandler } from "mcp-handler";
import { after } from "next/server";
import { toolCalls, track } from "@/server/eventos/visao";
import { bearerFrom, isToolCall, tooManyRequests, touchKey, unauthorized, verifyCredential, type Credencial } from "./auth";
import { modoUi, suporteAUi } from "./capacidades";
import { registrarFerramentasDaCalculadora } from "./calculadora-ferramentas";
import { contextoMcp, currentContext, ehChatGpt, type ContextoMcp } from "./contexto";
import { DESCRICOES, ESQUEMAS, runTool, TITULOS } from "./ferramentas";
import { registrarFerramentasDoPremium } from "./premium-ferramentas";
import { registrarFerramentasDoRelatorio } from "./relatorio-ferramentas";
import { withSealLabels } from "./rotulos";
import { INSTRUCOES_MCP } from "./sobre";

const mcp = createMcpHandler(
  (server) => {
    // O registro é o mesmo para as 6; a união dos schemas não cabe na sobrecarga tipada do SDK.
    const registrar = server.registerTool.bind(server) as unknown as (nome: string, config: object, cb: (entrada: never) => Promise<unknown>) => void;
    for (const nome of Object.keys(ESQUEMAS) as (keyof typeof ESQUEMAS)[]) {
      // Diretório de conectores (30/11/2026): título legível e as três dicas em toda ferramenta, num lugar só. Todas só leem
      // a base do Fechou por Quanto (nada é gravado nem buscado fora dela); o teste de tools/list falha se alguma faltar.
      const annotations = { title: TITULOS[nome], readOnlyHint: true, destructiveHint: false, openWorldHint: false };
      registrar(nome, { title: TITULOS[nome], description: DESCRICOES[nome], inputSchema: ESQUEMAS[nome], annotations }, async (entrada) => {
        const resposta = withSealLabels(await runTool(createServiceClient(), nome, entrada, currentContext())); // seção 15: rótulos dos selos
        return { content: [{ type: "text" as const, text: JSON.stringify(resposta, null, 2) }] };
      });
    }
    // 8.26: o servidor é criado a cada requisição, dentro do contexto; as ferramentas do relatório dependem da conta e do formulário.
    registrarFerramentasDoRelatorio(server, currentContext());
    // 8.38: calculadora de venda, só com conta e num assistente que mostra formulários.
    registrarFerramentasDaCalculadora(server, currentContext());
    // 8.27: assinatura do Premium, também só com conta.
    registrarFerramentasDoPremium(server, currentContext());
  },
  { serverInfo: { name: "Fechou por Quanto", version: "1.0.0" }, instructions: INSTRUCOES_MCP },
);

/**
 * Confere a credencial e entrega ao MCP. Recebe: a requisição. Devolve: a resposta do MCP, 401 ou 429.
 * Chave do painel: ultimo_uso_em é gravado com after() do Next (depois da resposta, sem ser cortado na
 * Vercel). Token OAuth: o uso já foi contado na conferência.
 */
export async function mcpHandler(request: Request): Promise<Response> {
  const valor = bearerFrom(request.headers.get("authorization"));
  const db = createServiceClient();
  const corpo = request.method === "POST" ? await request.clone().json().catch(() => null) : null;
  // Regra 11.22: só tools/call conta no limite; o protocolo (initialize, tools/list…) só confere o token.
  const credencial = valor ? await verifyCredential(db, valor, isToolCall(corpo)) : null;
  if (!credencial) return unauthorized();
  if (credencial.tipo === "token" && !credencial.permitido) return tooManyRequests(credencial.esperaS);
  if (credencial.tipo === "chave") after(() => touchKey(db, credencial.id));
  // Seção 21: um evento por ferramenta chamada (só o nome da ferramenta; nunca os argumentos).
  for (const ferramenta of toolCalls(corpo)) {
    track("fechou_por_quanto_pergunta", async () => {
      const q = await whoCalled(db, credencial);
      if (!q) return null;
      const { quem, cliente } = q;
      return { quem, propriedades: { ferramenta, credencial: credencial.tipo === "token" ? "oauth" : "chave", cliente } };
    });
  }
  // 11.24: o token de quem consultou chega às ferramentas (fila de calibração); a chave do painel não enfileira.
  // 8.26: com token, a conta e o modo de formulário.
  const ctx: ContextoMcp = credencial.tipo === "token" ? { tokenId: credencial.id, ...(await tokenAccount(db, credencial.id, corpo)) } : { tokenId: null, clienteId: null, ui: "nao" };
  return contextoMcp.run(ctx, () => mcp(request));
}

/**
 * Conta do token e modo de formulário (épico 8.26). O initialize de 2025 diz uma vez se o assistente mostra
 * formulários; a resposta fica em m2_tokens_mcp.ui_cliente para os requests seguintes (o servidor é stateless).
 * Recebe: cliente, token e corpo do request. Devolve: clienteId, e-mail da conta (trava do Premium, 8.27), ui e semVenda (ChatGPT, 11.30). Falha de leitura: sem conta (só as ferramentas de consulta).
 */
async function tokenAccount(db: ReturnType<typeof createServiceClient>, tokenId: string, corpo: unknown): Promise<Pick<ContextoMcp, "clienteId" | "ui" | "email" | "semVenda">> {
  const dito = suporteAUi(corpo);
  const { data, error } = await db.from("m2_tokens_mcp").select("cliente_id, ui_cliente, m2_clientes(email), m2_oauth_clientes(redirect_uris)").eq("id", tokenId).maybeSingle();
  if (error) {
    console.error(`Conta do token indisponível: ${error.message}`);
    // Sem saber o assistente, não divulga o Premium (11.30).
    return { clienteId: null, ui: modoUi(dito, null), semVenda: true };
  }
  const linha = data as { cliente_id: string | null; ui_cliente: string | null; m2_clientes?: { email: string } | null; m2_oauth_clientes?: { redirect_uris: string[] } | null } | null;
  // Diagnóstico do formulário (8.26): o método e o modo de formulário de cada request, sem dados da pessoa.
  const metodo = (Array.isArray(corpo) ? corpo[0] : corpo) as { method?: unknown } | null;
  console.info(`mcp_ui metodo=${String(metodo?.method ?? "-")} dito=${dito} guardado=${linha?.ui_cliente ?? "-"}`);
  if (dito !== "desconhecido" && dito !== linha?.ui_cliente) {
    // Só quando muda (quase sempre no initialize): uma escrita curta, antes da resposta, para o tools/list seguinte já ler.
    const r = await db.from("m2_tokens_mcp").update({ ui_cliente: dito }).eq("id", tokenId);
    if (r.error) console.error(`Falha ao guardar o modo de formulário: ${r.error.message}`);
  }
  return { clienteId: linha?.cliente_id ?? null, email: linha?.m2_clientes?.email ?? null, ui: modoUi(dito, linha?.ui_cliente ?? null), semVenda: ehChatGpt(linha?.m2_oauth_clientes?.redirect_uris) };
}

/**
 * Quem chamou (seção 21): no token OAuth, o e-mail da conta e o nome do app (Claude, ChatGPT…);
 * na chave do painel, "chave_<id>". Roda depois da resposta. Recebe: cliente e credencial.
 * Devolve: quem e o app, ou nulo se o token não tem conta (o evento é descartado).
 */
async function whoCalled(db: ReturnType<typeof createServiceClient>, credencial: Credencial): Promise<{ quem: string; cliente: string | null } | null> {
  if (credencial.tipo === "chave") return { quem: `chave_${credencial.id}`, cliente: null };
  const { data } = await db.from("m2_tokens_mcp").select("m2_clientes(email), m2_oauth_clientes(nome)").eq("id", credencial.id).maybeSingle();
  const linha = data as { m2_clientes: { email: string } | null; m2_oauth_clientes: { nome: string } | null } | null;
  // Sem a conta do token (não deveria acontecer), o evento é descartado: a seção 21 só prevê e-mail ou chave_<id>.
  if (!linha?.m2_clientes?.email) return null;
  return { quem: linha.m2_clientes.email, cliente: linha.m2_oauth_clientes?.nome?.slice(0, 100) ?? null };
}
