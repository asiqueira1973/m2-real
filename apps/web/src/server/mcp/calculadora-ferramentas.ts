/**
 * Ferramentas da calculadora de venda no MCP (regra 11.34; épico 8.38; MCP Apps). SÓ SERVIDOR. Só com conta:
 * - estimar_venda (modelo, em todo assistente): a calculadora em texto, com a mesma conta e a mesma cota da tela;
 * e, num assistente que mostra formulários:
 * - abrir_calculadora_venda (modelo): abre a tela na conversa; não calcula nem grava;
 * - calculadora_buscar_local e calcular_venda (só a tela): a pessoa digita e clica. A cota é conferida no servidor.
 */
import { randomUUID } from "node:crypto";
import { registerAppTool } from "@modelcontextprotocol/ext-apps/server";
import type { McpServer } from "@modelcontextprotocol/server";
import { createServiceClient } from "@m2-real/db/server";
import { z } from "zod";
import { COPY_CALCULADORA, type Recusa } from "@/lib/calculadora";
import { abrirCalculadora, buscarLocal, calcularVenda, CAMPOS_BUSCA, CAMPOS_CALCULO, ENTRADA_ABRIR, ENTRADA_ESTIMAR, estimarVenda, ErroCalculadora, MENSAGENS_CALCULADORA, validar } from "./calculadora";
import type { ContextoMcp } from "./contexto";
import { CALCULADORA_URI, registrarRecursoDaCalculadora } from "./ui";

type Resultado = { content: { type: "text"; text: string }[]; structuredContent: Record<string, unknown>; isError?: boolean };

/** Resultado da ferramenta: texto para o modelo e estrutura para a tela. */
const resposta = (estruturado: object, texto: string, isError = false): Resultado =>
  ({ content: [{ type: "text", text: texto }], structuredContent: estruturado as Record<string, unknown>, ...(isError ? { isError } : {}) });

/** Recusa → resultado com a mensagem para a pessoa. */
const recusa = (r: Recusa) => resposta(r, r.erros.map((x) => x.mensagem).join(" "), true);

/** Roda uma ação: erro de domínio vira mensagem; erro interno vira a genérica (o detalhe fica no log). */
async function tratar(acao: () => Promise<Resultado>): Promise<Resultado> {
  try {
    return await acao();
  } catch (e) {
    if (e instanceof ErroCalculadora) return recusa({ ok: false, erros: [{ campo: e.campo, mensagem: e.message }] });
    console.error("erro_calculadora_mcp", (e as Error).message);
    return recusa({ ok: false, erros: [{ campo: null, mensagem: COPY_CALCULADORA.inesperado }] });
  }
}

/** Schema aberto para a tela: quem valida é `validar`, que devolve o erro por campo para a tela marcar. */
const aberta = (campos: z.ZodObject) => z.object(Object.fromEntries(Object.entries(campos.shape).map(([k, v]) => [k, z.unknown().optional().describe((v as z.ZodType).description ?? k)])));

/**
 * Registra a calculadora no servidor desta requisição. Recebe: o servidor e o contexto (conta e modo de tela).
 * Devolve: nada (sem conta, só o HTML fica disponível, como no relatório; sem formulários, também a versão em texto).
 */
export function registrarFerramentasDaCalculadora(server: McpServer, ctx: ContextoMcp): void {
  registrarRecursoDaCalculadora(server);
  const clienteId = ctx.clienteId;
  if (!clienteId) return;
  const leitura = (title: string) => ({ title, readOnlyHint: true, destructiveHint: false, openWorldHint: false });

  // Em texto para todos (decisão do usuário, 02/01/2027): o Muse não mostra a tela. Só leitura: o que fica gravado é a
  // contagem de uso da cota, como a do limite geral (11.22), que toda ferramenta tem.
  server.registerTool("estimar_venda", {
    title: "Estimar o preço de venda",
    description: "Calculadora de venda em texto: o preço provável de um apartamento só com a rua ou o bairro e o tamanho, com a faixa, a confiança e as vendas registradas que sustentam a conta. Use quando a pessoa quer saber quanto vale um apartamento e só sabe a rua ou o bairro, ou pede a calculadora num assistente que não abre telas; se abrir_calculadora_venda estiver disponível e a pessoa pedir a calculadora, prefira abrir a tela. Se faltar a área, pergunte. Conta na cota mensal de cálculos. Com o prédio conhecido, avaliar_apartamento é mais específica e não usa essa cota. Ao responder, diga a faixa, a confiança e as notas, não só o preço. Só venda de apartamentos nos bairros cobertos; não calcula aluguel.",
    inputSchema: ENTRADA_ESTIMAR,
    annotations: leitura("Estimar o preço de venda"),
  }, async (args: z.output<typeof ENTRADA_ESTIMAR>) => tratar(async () => {
    const r = await estimarVenda(createServiceClient(), clienteId, args, ctx);
    return resposta(r, JSON.stringify(r, null, 2));
  }));
  if (ctx.ui !== "sim") return;

  registerAppTool(server, "abrir_calculadora_venda", {
    title: "Calculadora de venda",
    description: "Abre na conversa uma calculadora do preço provável de venda de um apartamento. Basta a rua ou o bairro e o tamanho; com o prédio e o número do apartamento, a estimativa fica mais específica. A tela mostra o preço, a faixa, a confiança e as vendas registradas que sustentam a conta. Serve para quem pede a calculadora, quer simular por conta própria ou só sabe a rua ou o bairro. Os campos levam o que a pessoa já disse; todos são opcionais. Para uma pergunta direta sobre um apartamento num prédio conhecido, avaliar_apartamento responde em texto. Só venda de apartamentos nos bairros cobertos; não calcula aluguel.",
    inputSchema: ENTRADA_ABRIR,
    annotations: leitura("Calculadora de venda"),
    _meta: { ui: { resourceUri: CALCULADORA_URI, visibility: ["model"] } },
  }, async (args: z.output<typeof ENTRADA_ABRIR>) => tratar(async () =>
    resposta(await abrirCalculadora(createServiceClient(), clienteId, args, ctx, randomUUID()), MENSAGENS_CALCULADORA.aberta)));

  registerAppTool(server, "calculadora_buscar_local", {
    title: "Buscar o lugar na calculadora",
    description: "Chamada pela tela da calculadora quando a pessoa digita a rua, escolhe o bairro ou diz o prédio.",
    inputSchema: aberta(CAMPOS_BUSCA),
    annotations: leitura("Buscar o lugar na calculadora"),
    _meta: { ui: { resourceUri: CALCULADORA_URI, visibility: ["app"] } },
  }, async (args: Record<string, unknown>) => tratar(async () => {
    const v = validar(CAMPOS_BUSCA, args);
    return v.ok ? resposta(await buscarLocal(createServiceClient(), v.dados), "Busca da calculadora.") : recusa(v);
  }));

  registerAppTool(server, "calcular_venda", {
    title: "Calcular o preço de venda",
    description: "Chamada pela tela da calculadora quando a pessoa clica em Calcular preço. Conta na cota de cálculos do mês.",
    inputSchema: aberta(CAMPOS_CALCULO),
    // Grava o uso da cota, então não é só leitura.
    annotations: { title: "Calcular o preço de venda", readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    _meta: { ui: { resourceUri: CALCULADORA_URI, visibility: ["app"] } },
  }, async (args: Record<string, unknown>) => tratar(async () => {
    const v = validar(CAMPOS_CALCULO, args);
    if (!v.ok) return recusa(v);
    const r = await calcularVenda(createServiceClient(), clienteId, v.dados, ctx);
    return resposta(r, r.resultado.resumo);
  }));
}
