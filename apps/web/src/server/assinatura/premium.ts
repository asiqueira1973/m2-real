/**
 * Assinatura Premium (Pro) pelo Asaas: regras de domínio usadas pelo MCP, pela página /premium e pelo webhook
 * (regra 11.30; épico 8.27). SÓ SERVIDOR.
 * - assinarPremium: abre a assinatura "aguardando" e cria o checkout; quem liga o Pro é o webhook.
 * - situacaoDaAssinatura: categoria efetiva, situação, "pago até" e até quando é Pro.
 * - cancelarAssinatura: cancela no Asaas e já marca aqui (o webhook confirma depois, sem efeito repetido).
 * - aplicarEvento: grava o aviso do Asaas e atualiza a assinatura.
 */
import type { M2Client } from "@m2-real/db";
import { CALCULO_POR_MES_PRO, PREMIUM_CARENCIA_DIAS, PREMIUM_PRECO_MENSAL, RELATORIO_POR_MES_PRO, MCP_PRO_CHAMADAS_POR_DIA } from "@m2-real/ingestao/regras";
import { cancelarNoAsaas, criarCheckout, type ConfigAsaas, type EventoAsaas } from "./asaas";

/** Erro que a pessoa pode ler (seção 15). */
export class ErroAssinatura extends Error {}

const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 0 });
const dataBr = (iso: string) => {
  const [a, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
};

/** O que o Pro inclui, em uma frase (MCP, página e recusa da cota). */
export const O_QUE_O_PRO_INCLUI = `${RELATORIO_POR_MES_PRO} relatórios do imóvel e ${CALCULO_POR_MES_PRO} cálculos na calculadora de venda por mês, e ${MCP_PRO_CHAMADAS_POR_DIA} consultas por dia ao assistente`;

/** Mensagens da assinatura (seção 15). */
export const MENSAGENS_PREMIUM = {
  indisponivel: "A assinatura do Premium ainda não está disponível. Tente de novo mais tarde.",
  contaAdmin: "Esta conta é Admin e não precisa de assinatura.",
  jaPro: "Esta conta já é Pro.",
  jaAssinante: "Esta conta já tem uma assinatura do Premium. Para ver a situação, peça \"minha assinatura\".",
  semAssinatura: "Esta conta não tem assinatura do Premium para cancelar.",
  jaCancelada: (ate: string | null) => `A assinatura já está cancelada${ate ? `; a conta segue Pro até ${ate}` : ""}.`,
  linkPronto: (link: string) =>
    `Para assinar o Premium (${reais(PREMIUM_PRECO_MENSAL)} por mês no cartão: ${O_QUE_O_PRO_INCLUI}), abra o link e pague na página do Asaas: ${link} . O link vale 1 hora. O Pro é liberado assim que o pagamento é aprovado.`,
  cancelada: (ate: string | null) =>
    `Assinatura cancelada. Não haverá novas cobranças${ate ? `, e a conta segue Pro até ${ate}` : ""}.`,
  previaCancelar: (ate: string | null) =>
    `Cancelar a assinatura do Premium: as cobranças param${ate ? ` e a conta segue Pro até ${ate}, o fim do mês já pago` : ""}. Depois volta ao Básico (3 relatórios e 3 cálculos por mês). Confirme com a pessoa e chame de novo com confirmar=true e o token.`,
  inesperado: "Não deu para falar com o sistema de pagamento agora. Tente de novo em alguns minutos.",
} as const;

/** Situação da assinatura para mostrar (MCP e página). */
export interface SituacaoPremium {
  categoria: "basico" | "pro" | "admin";
  /** Como a conta é Pro: pela assinatura, pelo admin ou não é. */
  pro_por: "assinatura" | "admin" | null;
  situacao: "aguardando" | "ativa" | "atrasada" | "cancelada" | null;
  valor_mensal: number;
  pago_ate: string | null;
  pro_ate: string | null;
  pode_assinar: boolean;
  pode_cancelar: boolean;
  resumo: string;
}

/**
 * Lê a situação. Recebe: banco e conta. Devolve: SituacaoPremium (datas em dd/mm/aaaa, São Paulo).
 */
export async function situacaoDaAssinatura(db: M2Client, clienteId: string): Promise<SituacaoPremium & { assinatura_id: string | null; asaas_assinatura_id: string | null }> {
  const { data, error } = await db.rpc("m2_assinatura_do_cliente", { p_cliente_id: clienteId });
  if (error) throw new Error(`Falha ao ler a assinatura: ${error.message}`);
  const l = data?.[0];
  if (!l) throw new ErroAssinatura("Conta não encontrada.");
  const categoria = l.categoria;
  const proAte = l.pro_ate && new Date(l.pro_ate) > new Date() ? l.pro_ate : null;
  // pro_ate guarda o começo do dia seguinte; mostra o último dia coberto.
  const proAteBr = proAte ? dataBr(new Date(new Date(proAte).getTime() - 1).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })) : null;
  const situacao = l.situacao ?? null;
  const proPor = categoria === "pro" ? (proAte ? "assinatura" : "admin") : null;
  const ativaOuAtrasada = situacao === "ativa" || situacao === "atrasada";
  const pagoAte = l.pago_ate ? dataBr(l.pago_ate) : null;
  const resumo =
    categoria === "admin" ? MENSAGENS_PREMIUM.contaAdmin
    : proPor === "admin" ? "Esta conta é Pro, liberada pelo Fechou por Quanto, sem cobrança."
    : situacao === "ativa" ? `Premium ativo: ${reais(Number(l.valor))} por mês no cartão. Pago até ${pagoAte}.`
    : situacao === "atrasada" ? `O último pagamento do Premium não passou. O Asaas tenta cobrar o cartão de novo; a conta segue Pro até ${proAteBr ?? "hoje"}.`
    : situacao === "cancelada" && proAte ? `Assinatura cancelada; a conta segue Pro até ${proAteBr}.`
    : `Plano Básico (grátis). O Premium custa ${reais(PREMIUM_PRECO_MENSAL)} por mês no cartão: ${O_QUE_O_PRO_INCLUI}.`;
  return {
    categoria, pro_por: proPor, situacao, valor_mensal: l.valor ? Number(l.valor) : PREMIUM_PRECO_MENSAL,
    pago_ate: pagoAte, pro_ate: proAteBr,
    pode_assinar: categoria === "basico" && !ativaOuAtrasada,
    pode_cancelar: ativaOuAtrasada && !!l.asaas_assinatura_id,
    resumo, assinatura_id: l.assinatura_id ?? null, asaas_assinatura_id: l.asaas_assinatura_id ?? null,
  };
}

/** Erros do banco que viram mensagem para a pessoa. */
function erroDoBanco(mensagem: string): ErroAssinatura | null {
  if (mensagem.includes("conta_admin")) return new ErroAssinatura(MENSAGENS_PREMIUM.contaAdmin);
  if (mensagem.includes("ja_pro")) return new ErroAssinatura(MENSAGENS_PREMIUM.jaPro);
  if (mensagem.includes("ja_assinante")) return new ErroAssinatura(MENSAGENS_PREMIUM.jaAssinante);
  return null;
}

/**
 * Abre o checkout do Premium (regra 11.30). Recebe: banco, conta, configuração do Asaas (nula: indisponível), URL do
 * site e, nos testes, um fetch falso. Devolve: o link e quando expira. Lança ErroAssinatura com a mensagem para a pessoa.
 */
export async function assinarPremium(db: M2Client, clienteId: string, cfg: ConfigAsaas | null, urlSite: string, fazerFetch: typeof fetch = fetch): Promise<{ link: string; valor_mensal: number; mensagem: string }> {
  if (!cfg) throw new ErroAssinatura(MENSAGENS_PREMIUM.indisponivel);
  const { data: id, error } = await db.rpc("m2_cria_assinatura", { p_cliente_id: clienteId, p_valor: PREMIUM_PRECO_MENSAL });
  if (error) throw erroDoBanco(error.message) ?? new Error(`Falha ao abrir a assinatura: ${error.message}`);
  let checkout: { id: string; link: string };
  try {
    checkout = await criarCheckout(cfg, id as string, urlSite, fazerFetch);
  } catch (e) {
    console.error("erro_asaas_checkout", (e as Error).message);
    throw new ErroAssinatura(MENSAGENS_PREMIUM.inesperado);
  }
  const { error: e2 } = await db.rpc("m2_registra_checkout", { p_assinatura_id: id as string, p_checkout_id: checkout.id });
  if (e2) throw new Error(`Falha ao guardar o checkout: ${e2.message}`);
  return { link: checkout.link, valor_mensal: PREMIUM_PRECO_MENSAL, mensagem: MENSAGENS_PREMIUM.linkPronto(checkout.link) };
}

/**
 * Cancela a assinatura (regra 11.30): no Asaas e, em seguida, aqui (Pro até o fim do mês pago, sem carência).
 * Recebe: banco, conta, configuração e fetch. Devolve: a mensagem. Lança ErroAssinatura.
 */
export async function cancelarAssinatura(db: M2Client, clienteId: string, cfg: ConfigAsaas | null, fazerFetch: typeof fetch = fetch): Promise<string> {
  const s = await situacaoDaAssinatura(db, clienteId);
  if (s.situacao === "cancelada") throw new ErroAssinatura(MENSAGENS_PREMIUM.jaCancelada(s.pro_ate));
  if (!s.pode_cancelar || !s.asaas_assinatura_id) throw new ErroAssinatura(MENSAGENS_PREMIUM.semAssinatura);
  if (!cfg) throw new ErroAssinatura(MENSAGENS_PREMIUM.indisponivel);
  try {
    await cancelarNoAsaas(cfg, s.asaas_assinatura_id, fazerFetch);
  } catch (e) {
    console.error("erro_asaas_cancelar", (e as Error).message);
    throw new ErroAssinatura(MENSAGENS_PREMIUM.inesperado);
  }
  // Evento local com id fixo por assinatura: o SUBSCRIPTION_DELETED do webhook chega depois e não muda nada.
  await aplicarEvento(db, { id: `local:cancelamento:${s.assinatura_id}`, tipo: "SUBSCRIPTION_DELETED", checkoutId: null, assinaturaAsaasId: s.asaas_assinatura_id, clienteAsaasId: null, referencia: s.assinatura_id, vencimento: null });
  const depois = await situacaoDaAssinatura(db, clienteId);
  return MENSAGENS_PREMIUM.cancelada(depois.pro_ate);
}

/**
 * Aplica o aviso do Asaas (regra 11.30). Recebe: banco e evento. Devolve: repetido, aplicado, ignorado ou sem_assinatura.
 */
export async function aplicarEvento(db: M2Client, ev: EventoAsaas): Promise<string> {
  const { data, error } = await db.rpc("m2_aplica_evento_asaas", {
    p_evento_id: ev.id, p_tipo: ev.tipo, p_checkout_id: ev.checkoutId as string, p_assinatura_asaas_id: ev.assinaturaAsaasId as string,
    p_cliente_asaas_id: ev.clienteAsaasId as string, p_referencia: ev.referencia as string, p_vencimento: ev.vencimento as string,
    p_carencia_dias: PREMIUM_CARENCIA_DIAS,
  });
  if (error) throw new Error(`Falha ao aplicar o evento do Asaas: ${error.message}`);
  return data as string;
}
