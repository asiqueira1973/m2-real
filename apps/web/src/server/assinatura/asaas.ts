/**
 * Integração com o Asaas para a assinatura Premium (regra 11.30; épico 8.27). SÓ SERVIDOR: usa ASAAS_API_KEY e
 * ASAAS_WEBHOOK_TOKEN (secretos), que nunca vão para o navegador.
 * - criarCheckout: checkout hospedado, só cartão, recorrente mensal. O cartão e os dados do pagador ficam no Asaas.
 * - cancelarNoAsaas: cancela a assinatura (as cobranças futuras param).
 * - lerEvento / tokenDoWebhookConfere: o aviso que o Asaas manda ao /api/asaas/webhook.
 */
import { timingSafeEqual } from "node:crypto";
import { PREMIUM_CHECKOUT_MINUTOS, PREMIUM_PRECO_MENSAL } from "@m2-real/ingestao/regras";

export interface ConfigAsaas {
  /** Base da API v3 (sandbox ou produção). */
  api: string;
  /** Base das páginas do Asaas (para montar o link do checkout quando a API não o devolve). */
  site: string;
  chave: string;
}

/** Erro de configuração ou recusa do Asaas: mensagem para o log; a pessoa vê a genérica. */
export class ErroAsaas extends Error {}

/**
 * Lê a configuração do ambiente. Recebe: as variáveis (ASAAS_API_KEY e ASAAS_AMBIENTE: sandbox | producao).
 * Devolve: a configuração, ou nulo se a chave não está configurada (o Premium fica indisponível sem quebrar o resto).
 */
export function configAsaas(env: Record<string, string | undefined> = process.env): ConfigAsaas | null {
  const chave = env.ASAAS_API_KEY;
  if (!chave) return null;
  const producao = env.ASAAS_AMBIENTE === "producao";
  return producao
    ? { api: "https://api.asaas.com/v3", site: "https://www.asaas.com", chave }
    : { api: "https://api-sandbox.asaas.com/v3", site: "https://sandbox.asaas.com", chave };
}

/**
 * Premium aberto para todos (regra 11.30): só com a chave de produção do Asaas. Com a chave de teste (sandbox), o site
 * e o MCP seguem dizendo "Premium em breve" para todo mundo, exceto os e-mails de ASAAS_EMAILS_TESTE.
 * Recebe: as variáveis. Devolve: verdadeiro se qualquer conta pode ver e assinar o Premium.
 */
export function premiumAberto(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.ASAAS_API_KEY) && env.ASAAS_AMBIENTE === "producao";
}

/**
 * Configuração do Asaas para uma conta (trava do teste no sandbox, 8.27). Recebe: o e-mail da conta (ou nulo) e as
 * variáveis. Devolve: a configuração se o Premium está aberto ou se o e-mail está na lista de teste (separada por
 * vírgula, sem diferença de maiúsculas); nulo nos outros casos (o Premium fica "em breve" para essa conta).
 */
export function configAsaasPara(email: string | null | undefined, env: Record<string, string | undefined> = process.env): ConfigAsaas | null {
  const cfg = configAsaas(env);
  if (!cfg) return null;
  if (premiumAberto(env)) return cfg;
  const lista = (env.ASAAS_EMAILS_TESTE ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return email && lista.includes(email.trim().toLowerCase()) ? cfg : null;
}

/** Data e hora em São Paulo no formato que o Asaas pede ("AAAA-MM-DD HH:MM:SS"). Recebe: o instante. */
export function dataHoraAsaas(d: Date): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
      .formatToParts(d).map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

/**
 * Corpo do checkout (regra 11.30): só cartão, recorrente mensal, um item do Pro, primeira cobrança agora e o
 * nosso id da assinatura como externalReference. Recebe: o id, a URL do site e o instante. Devolve: o JSON.
 */
export function corpoDoCheckout(assinaturaId: string, urlSite: string, agora: Date) {
  const volta = (situacao: string) => `${urlSite}/premium?checkout=${situacao}`;
  return {
    billingTypes: ["CREDIT_CARD"],
    chargeTypes: ["RECURRENT"],
    minutesToExpire: PREMIUM_CHECKOUT_MINUTOS,
    externalReference: assinaturaId,
    callback: { successUrl: volta("pago"), cancelUrl: volta("cancelado"), expiredUrl: volta("expirado") },
    items: [{ name: "Fechou por Quanto Premium", description: "Assinatura mensal para corretores: mais consultas ao assistente, relatórios do imóvel e os próximos recursos", quantity: 1, value: PREMIUM_PRECO_MENSAL }],
    subscription: { cycle: "MONTHLY", nextDueDate: dataHoraAsaas(agora) },
  };
}

async function chamar(cfg: ConfigAsaas, caminho: string, init: RequestInit, fazerFetch: typeof fetch): Promise<Record<string, unknown>> {
  const resp = await fazerFetch(`${cfg.api}${caminho}`, {
    ...init,
    headers: { access_token: cfg.chave, "Content-Type": "application/json", "User-Agent": "fechouporquanto", ...(init.headers ?? {}) },
  });
  const texto = await resp.text();
  if (!resp.ok) throw new ErroAsaas(`Asaas recusou ${init.method ?? "GET"} ${caminho} (HTTP ${resp.status}): ${texto.slice(0, 300)}`);
  return texto ? (JSON.parse(texto) as Record<string, unknown>) : {};
}

/**
 * Cria o checkout no Asaas. Recebe: configuração, id da assinatura, URL do site e, nos testes, um fetch falso.
 * Devolve: id do checkout e o link para o corretor pagar.
 */
export async function criarCheckout(cfg: ConfigAsaas, assinaturaId: string, urlSite: string, fazerFetch: typeof fetch = fetch, agora = new Date()): Promise<{ id: string; link: string }> {
  const r = await chamar(cfg, "/checkouts", { method: "POST", body: JSON.stringify(corpoDoCheckout(assinaturaId, urlSite, agora)) }, fazerFetch);
  const id = typeof r.id === "string" ? r.id : null;
  if (!id) throw new ErroAsaas("Asaas não devolveu o id do checkout");
  const link = typeof r.link === "string" ? r.link : `${cfg.site}/checkoutSession/show?id=${encodeURIComponent(id)}`;
  return { id, link };
}

/** Cancela a assinatura no Asaas. Recebe: configuração, id da assinatura no Asaas e o fetch. Devolve: nada. */
export async function cancelarNoAsaas(cfg: ConfigAsaas, assinaturaAsaasId: string, fazerFetch: typeof fetch = fetch): Promise<void> {
  await chamar(cfg, `/subscriptions/${encodeURIComponent(assinaturaAsaasId)}`, { method: "DELETE" }, fazerFetch);
}

/**
 * Confere o token do webhook (cabeçalho asaas-access-token) em tempo constante.
 * Recebe: o recebido e o esperado (ASAAS_WEBHOOK_TOKEN). Devolve: verdadeiro só se os dois existem e são iguais.
 */
export function tokenDoWebhookConfere(recebido: string | null, esperado: string | undefined): boolean {
  return motivoDaRecusa(recebido, esperado) === null;
}

/**
 * Por que o token do webhook não confere, para o log (nunca o token em si). Espaço ou quebra de linha em volta,
 * comuns ao colar no painel da Vercel ou do Asaas, são ignorados.
 * Recebe: o recebido e o esperado. Devolve: nulo se confere; senão o motivo.
 */
export function motivoDaRecusa(recebido: string | null, esperado: string | undefined): "sem_cabecalho" | "token_nao_configurado" | "token_curto" | "diferente" | null {
  const r = recebido?.trim();
  const e = esperado?.trim();
  if (!e) return "token_nao_configurado";
  if (!r) return "sem_cabecalho";
  if (e.length < 16) return "token_curto";
  const a = Buffer.from(r);
  const b = Buffer.from(e);
  return a.length === b.length && timingSafeEqual(a, b) ? null : "diferente";
}

/** Evento do Asaas reduzido aos campos usados (nada do pagador nem do cartão). */
export interface EventoAsaas {
  id: string;
  tipo: string;
  checkoutId: string | null;
  assinaturaAsaasId: string | null;
  clienteAsaasId: string | null;
  referencia: string | null;
  vencimento: string | null;
}

const texto = (v: unknown): string | null => (typeof v === "string" && v.length > 0 && v.length <= 200 ? v : null);
const objeto = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});

/**
 * Lê o corpo do webhook. Os ids vêm do checkout, da assinatura ou da cobrança, conforme o evento.
 * Recebe: o JSON recebido. Devolve: o evento, ou nulo se faltam o id ou o tipo.
 */
export function lerEvento(corpo: unknown): EventoAsaas | null {
  const c = objeto(corpo);
  const id = texto(c.id);
  const tipo = texto(c.event);
  if (!id || !tipo) return null;
  const checkout = objeto(c.checkout);
  const assinatura = objeto(c.subscription);
  const cobranca = objeto(c.payment);
  const venc = texto(cobranca.dueDate);
  return {
    id,
    tipo,
    checkoutId: texto(checkout.id) ?? texto(cobranca.checkoutSession) ?? texto(assinatura.checkoutSession),
    assinaturaAsaasId: texto(assinatura.id) ?? texto(cobranca.subscription) ?? texto(checkout.subscription),
    clienteAsaasId: texto(assinatura.customer) ?? texto(cobranca.customer) ?? texto(checkout.customer),
    referencia: texto(assinatura.externalReference) ?? texto(cobranca.externalReference) ?? texto(checkout.externalReference),
    vencimento: venc && /^\d{4}-\d{2}-\d{2}$/.test(venc) ? venc : null,
  };
}
