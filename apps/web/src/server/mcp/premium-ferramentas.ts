/**
 * Ferramentas da assinatura Premium no MCP (regra 11.30; épico 8.27). SÓ SERVIDOR. Só aparecem para token OAuth com
 * conta (a chave do painel não tem conta):
 * - assinar_premium: devolve o link do checkout do Asaas (cartão), válido por 1 hora; quem libera o Pro é o webhook;
 * - minha_assinatura (só lê): categoria, situação, "pago até" e até quando é Pro;
 * - cancelar_assinatura: 1ª chamada devolve a prévia e um token HMAC; a 2ª, com confirmar=true e o token, cancela.
 */
import type { McpServer } from "@modelcontextprotocol/server";
import { createServiceClient } from "@m2-real/db/server";
import { z } from "zod";
import { configAsaasPara } from "@/server/assinatura/asaas";
import { assinarPremium, cancelarAssinatura, ErroAssinatura, MENSAGENS_PREMIUM, situacaoDaAssinatura } from "@/server/assinatura/premium";
import { siteOrigin } from "@/server/oauth/server";
import type { ContextoMcp } from "./contexto";
import { conferirTokenDePrevia, emitirTokenDePrevia, segredoDaPrevia } from "./previa";

/** Nomes das ferramentas do Premium (o teste de tools/list confere). */
export const FERRAMENTAS_PREMIUM = ["assinar_premium", "minha_assinatura", "cancelar_assinatura"] as const;

type Resultado = { content: { type: "text"; text: string }[]; structuredContent?: Record<string, unknown>; isError?: boolean };
const resposta = (estruturado: Record<string, unknown>, texto: string, isError = false): Resultado =>
  ({ content: [{ type: "text", text: texto }], structuredContent: estruturado, ...(isError ? { isError } : {}) });

/** Erro para a pessoa (ErroAssinatura) ou a mensagem genérica (o detalhe fica no log). */
function comoErro(e: unknown): Resultado {
  const mensagem = e instanceof ErroAssinatura ? e.message : MENSAGENS_PREMIUM.inesperado;
  if (!(e instanceof ErroAssinatura)) console.error("erro_premium_mcp", (e as Error).message);
  return resposta({ ok: false, mensagem }, mensagem, true);
}

/**
 * Registra as ferramentas do Premium. Recebe: o servidor e o contexto. Devolve: nada (sem conta, no ChatGPT ou com o
 * Premium fechado para esta conta pela trava do sandbox, não registra nada).
 */
export function registrarFerramentasDoPremium(server: McpServer, ctx: ContextoMcp): void {
  const clienteId = ctx.clienteId;
  if (!clienteId) return;
  // 11.30: no ChatGPT, o Premium não é vendido nem administrado; quem assina usa o site.
  if (ctx.semVenda) return;
  // Trava do teste (8.27): com a chave de teste do Asaas, só os e-mails de ASAAS_EMAILS_TESTE veem o Premium.
  const cfg = configAsaasPara(ctx.email);
  if (!cfg) return;
  const vazio = z.object({});

  server.registerTool("assinar_premium", {
    title: "Assinar o Premium",
    description: "Gera o link para a pessoa assinar o Premium do Fechou por Quanto (R$ 50 por mês no cartão, pelo Asaas): 30 relatórios do imóvel e 30 cálculos na calculadora de venda por mês, e 600 consultas por dia. Use quando a pessoa pedir para assinar ou quando a cota do Básico acabar e ela quiser continuar. O pagamento é feito na página do Asaas; o link vale 1 hora. Não grava nada no cartão.",
    inputSchema: vazio,
    annotations: { title: "Assinar o Premium", readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  }, async () => {
    try {
      const r = await assinarPremium(createServiceClient(), clienteId, cfg, siteOrigin());
      return resposta({ ok: true, link: { rotulo: "Assinar o Premium", url: r.link }, valor_mensal: r.valor_mensal }, r.mensagem);
    } catch (e) {
      return comoErro(e);
    }
  });

  server.registerTool("minha_assinatura", {
    title: "Minha assinatura",
    description: "Mostra o plano da conta (Básico, Pro ou Admin), a situação da assinatura do Premium, até quando está pago e se pode assinar ou cancelar.",
    inputSchema: vazio,
    annotations: { title: "Minha assinatura", readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  }, async () => {
    try {
      const { assinatura_id: _a, asaas_assinatura_id: _b, ...s } = await situacaoDaAssinatura(createServiceClient(), clienteId);
      return resposta({ ok: true, ...s }, s.resumo);
    } catch (e) {
      return comoErro(e);
    }
  });

  const cancelar = z.object({
    confirmar: z.boolean().optional().describe("true só depois de mostrar a prévia à pessoa e ela concordar"),
    token_previa: z.string().optional().describe("o token devolvido pela prévia"),
  });
  server.registerTool("cancelar_assinatura", {
    title: "Cancelar o Premium",
    description: "Cancela a assinatura do Premium: as cobranças param e a conta segue Pro até o fim do mês já pago. Duas chamadas: a primeira, sem confirmar, devolve a prévia e um token_previa; mostre a prévia e, se a pessoa concordar, chame de novo com confirmar=true e o token.",
    inputSchema: cancelar,
    annotations: { title: "Cancelar o Premium", readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
  }, async (args: z.output<typeof cancelar>) => {
    try {
      const db = createServiceClient();
      const segredo = segredoDaPrevia();
      const sub = ctx.tokenId!;
      if (!args.confirmar) {
        const s = await situacaoDaAssinatura(db, clienteId);
        if (s.situacao === "cancelada") throw new ErroAssinatura(MENSAGENS_PREMIUM.jaCancelada(s.pro_ate));
        if (!s.pode_cancelar) throw new ErroAssinatura(MENSAGENS_PREMIUM.semAssinatura);
        const texto = MENSAGENS_PREMIUM.previaCancelar(s.pago_ate);
        return resposta({ ok: true, previa: texto, token_previa: emitirTokenDePrevia(segredo, sub, "cancelar_assinatura", { clienteId }) }, texto);
      }
      if (conferirTokenDePrevia(segredo, sub, "cancelar_assinatura", { clienteId }, args.token_previa) !== "ok") {
        const m = "A prévia expirou ou não confere. Peça a prévia de novo antes de cancelar.";
        return resposta({ ok: false, mensagem: m }, m, true);
      }
      const mensagem = await cancelarAssinatura(db, clienteId, cfg);
      return resposta({ ok: true, mensagem }, mensagem);
    } catch (e) {
      return comoErro(e);
    }
  });
}
