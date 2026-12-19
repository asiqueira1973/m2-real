// Épico 8.27 (regra 11.30): integração com o Asaas: checkout só cartão e recorrente, token do webhook e leitura do evento.
import { describe, expect, it, vi } from "vitest";
import { PREMIUM_CHECKOUT_MINUTOS, PREMIUM_PRECO_MENSAL } from "@m2-real/ingestao/regras";
import { cancelarNoAsaas, configAsaas, configAsaasPara, premiumAberto, corpoDoCheckout, criarCheckout, dataHoraAsaas, ErroAsaas, lerEvento, motivoDaRecusa, tokenDoWebhookConfere } from "./asaas";

const CFG = { api: "https://api-sandbox.asaas.com/v3", site: "https://sandbox.asaas.com", chave: "chave" };

describe("configAsaas", () => {
  it("sem chave, o Premium fica indisponível (nulo)", () => expect(configAsaas({})).toBeNull());
  it("sandbox por padrão; produção só com ASAAS_AMBIENTE=producao", () => {
    expect(configAsaas({ ASAAS_API_KEY: "k" })!.api).toBe("https://api-sandbox.asaas.com/v3");
    expect(configAsaas({ ASAAS_API_KEY: "k", ASAAS_AMBIENTE: "producao" })!.api).toBe("https://api.asaas.com/v3");
  });
});

describe("trava do teste no sandbox (8.27)", () => {
  it("aberto para todos só com a chave de produção", () => {
    expect(premiumAberto({ ASAAS_API_KEY: "k", ASAAS_AMBIENTE: "producao" })).toBe(true);
    expect(premiumAberto({ ASAAS_API_KEY: "k", ASAAS_AMBIENTE: "sandbox" })).toBe(false);
    expect(premiumAberto({ ASAAS_AMBIENTE: "producao" })).toBe(false);
  });
  it("no sandbox, só os e-mails da lista (sem diferença de maiúsculas e espaços)", () => {
    const env = { ASAAS_API_KEY: "k", ASAAS_AMBIENTE: "sandbox", ASAAS_EMAILS_TESTE: " Teste@Exemplo.com ,outro@exemplo.com" };
    expect(configAsaasPara("teste@exemplo.com", env)?.api).toBe("https://api-sandbox.asaas.com/v3");
    expect(configAsaasPara("OUTRO@exemplo.com", env)).not.toBeNull();
    expect(configAsaasPara("ana@exemplo.com", env)).toBeNull();
    expect(configAsaasPara(null, env)).toBeNull();
    expect(configAsaasPara("teste@exemplo.com", { ASAAS_API_KEY: "k" })).toBeNull();
  });
  it("em produção, qualquer conta (até sem e-mail)", () => {
    expect(configAsaasPara(null, { ASAAS_API_KEY: "k", ASAAS_AMBIENTE: "producao" })?.api).toBe("https://api.asaas.com/v3");
  });
});

describe("checkout (11.30)", () => {
  it("só cartão, recorrente mensal, valor do Pro, referência e voltas para /premium", () => {
    const c = corpoDoCheckout("id-1", "https://fechouporquanto.com.br", new Date("2026-12-19T15:00:00Z"));
    expect(c.billingTypes).toEqual(["CREDIT_CARD"]);
    expect(c.chargeTypes).toEqual(["RECURRENT"]);
    expect(c.subscription).toEqual({ cycle: "MONTHLY", nextDueDate: "2026-12-19 12:00:00" });
    expect(c.items[0]!.value).toBe(PREMIUM_PRECO_MENSAL);
    expect(c.minutesToExpire).toBe(PREMIUM_CHECKOUT_MINUTOS);
    expect(c.externalReference).toBe("id-1");
    expect(c.callback.successUrl).toBe("https://fechouporquanto.com.br/premium?checkout=pago");
  });
  it("dataHoraAsaas usa o horário de São Paulo", () => expect(dataHoraAsaas(new Date("2026-12-20T02:30:05Z"))).toBe("2026-12-19 23:30:05"));
  it("criarCheckout manda a chave no cabeçalho e devolve o link (ou monta a partir do id)", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ id: "chk_1" }), { status: 200 }));
    const r = await criarCheckout(CFG, "id-1", "https://x", f as unknown as typeof fetch);
    expect(r).toEqual({ id: "chk_1", link: "https://sandbox.asaas.com/checkoutSession/show?id=chk_1" });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api-sandbox.asaas.com/v3/checkouts");
    expect((init.headers as Record<string, string>).access_token).toBe("chave");
    const comLink = vi.fn(async () => new Response(JSON.stringify({ id: "chk_2", link: "https://l" }), { status: 200 }));
    expect((await criarCheckout(CFG, "id-1", "https://x", comLink as unknown as typeof fetch)).link).toBe("https://l");
  });
  it("recusa do Asaas vira ErroAsaas", async () => {
    const f = vi.fn(async () => new Response("{}", { status: 400 }));
    await expect(criarCheckout(CFG, "id", "https://x", f as unknown as typeof fetch)).rejects.toBeInstanceOf(ErroAsaas);
  });
  it("cancelar usa DELETE na assinatura", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ deleted: true }), { status: 200 }));
    await cancelarNoAsaas(CFG, "sub_1", f as unknown as typeof fetch);
    expect(f.mock.calls[0]).toEqual(["https://api-sandbox.asaas.com/v3/subscriptions/sub_1", expect.objectContaining({ method: "DELETE" })]);
  });
});

describe("webhook", () => {
  const T = "token-do-webhook-123456";
  it("token: só o igual passa; vazio ou curto nunca", () => {
    expect(tokenDoWebhookConfere(T, T)).toBe(true);
    expect(tokenDoWebhookConfere("outro", T)).toBe(false);
    expect(tokenDoWebhookConfere(null, T)).toBe(false);
    expect(tokenDoWebhookConfere("curto", "curto")).toBe(false);
    expect(tokenDoWebhookConfere(T, undefined)).toBe(false);
  });
  it("ignora espaço ou quebra de linha colados em volta do token (cópia no painel)", () => {
    expect(tokenDoWebhookConfere(T, `${T}\n`)).toBe(true);
    expect(tokenDoWebhookConfere(` ${T} `, T)).toBe(true);
  });
  it("diz por que recusou, sem mostrar o token", () => {
    expect(motivoDaRecusa(null, T)).toBe("sem_cabecalho");
    expect(motivoDaRecusa(T, undefined)).toBe("token_nao_configurado");
    expect(motivoDaRecusa("curto", "curto")).toBe("token_curto");
    expect(motivoDaRecusa("outro", T)).toBe("diferente");
  });
  it("lê os ids da cobrança, da assinatura e do checkout, sem dados do pagador", () => {
    expect(lerEvento({ id: "evt_1", event: "PAYMENT_CONFIRMED", payment: { id: "pay_1", subscription: "sub_1", customer: "cus_1", dueDate: "2027-01-19", externalReference: null, creditCard: { creditCardNumber: "1234" } } }))
      .toEqual({ id: "evt_1", tipo: "PAYMENT_CONFIRMED", checkoutId: null, assinaturaAsaasId: "sub_1", clienteAsaasId: "cus_1", referencia: null, vencimento: "2027-01-19" });
    expect(lerEvento({ id: "evt_2", event: "CHECKOUT_PAID", checkout: { id: "chk_1", customer: "cus_1", externalReference: "ref" } }))
      .toMatchObject({ checkoutId: "chk_1", clienteAsaasId: "cus_1", referencia: "ref" });
    expect(lerEvento({ id: "evt_3", event: "SUBSCRIPTION_CREATED", subscription: { id: "sub_1", customer: "cus_1" } }))
      .toMatchObject({ assinaturaAsaasId: "sub_1", clienteAsaasId: "cus_1" });
  });
  it("sem id ou tipo, não é evento", () => {
    expect(lerEvento({ event: "X" })).toBeNull();
    expect(lerEvento("texto")).toBeNull();
  });
});
