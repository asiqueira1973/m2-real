// Épico 8.27 (regra 11.30): assinar, situação e cancelamento do Premium, com banco e Asaas falsos.
import { describe, expect, it, vi } from "vitest";
import type { M2Client } from "@m2-real/db";
import { PREMIUM_CARENCIA_DIAS, PREMIUM_PRECO_MENSAL } from "@m2-real/ingestao/regras";
import { aplicarEvento, assinarPremium, cancelarAssinatura, ErroAssinatura, MENSAGENS_PREMIUM, situacaoDaAssinatura } from "./premium";

const CFG = { api: "https://api-sandbox.asaas.com/v3", site: "https://sandbox.asaas.com", chave: "k" };
type Rpc = (nome: string, args: Record<string, unknown>) => { data?: unknown; error?: { message: string } | null };
const banco = (rpc: Rpc) => {
  const chamadas: [string, Record<string, unknown>][] = [];
  const db = { rpc: async (nome: string, args: Record<string, unknown>) => { chamadas.push([nome, args]); return { data: null, error: null, ...rpc(nome, args) }; } };
  return { db: db as unknown as M2Client, chamadas };
};
const futuro = new Date(Date.now() + 10 * 86_400_000).toISOString();
const linha = (x: Record<string, unknown>) => ({ data: [{ categoria: "basico", assinatura_id: null, situacao: null, valor: null, pago_ate: null, pro_ate: null, asaas_assinatura_id: null, ...x }] });

describe("assinarPremium (11.30)", () => {
  it("abre a assinatura, cria o checkout com a referência e guarda o checkout", async () => {
    const { db, chamadas } = banco((n) => (n === "m2_cria_assinatura" ? { data: "a-1" } : {}));
    const f = vi.fn(async () => new Response(JSON.stringify({ id: "chk_1", link: "https://pagar" }), { status: 200 }));
    const r = await assinarPremium(db, "c1", CFG, "https://site", f as unknown as typeof fetch);
    expect(r.link).toBe("https://pagar");
    expect(r.mensagem).toMatch(/R\$\s50/);
    expect(chamadas).toEqual([
      ["m2_cria_assinatura", { p_cliente_id: "c1", p_valor: PREMIUM_PRECO_MENSAL }],
      ["m2_registra_checkout", { p_assinatura_id: "a-1", p_checkout_id: "chk_1" }],
    ]);
    expect(JSON.parse((f.mock.calls[0] as unknown as [string, RequestInit])[1].body as string).externalReference).toBe("a-1");
  });
  it("sem chave do Asaas: indisponível, sem gravar nada", async () => {
    const { db, chamadas } = banco(() => ({}));
    await expect(assinarPremium(db, "c1", null, "https://site")).rejects.toThrow(MENSAGENS_PREMIUM.indisponivel);
    expect(chamadas).toEqual([]);
  });
  it("Admin, Pro do admin e quem já assina recebem a mensagem certa", async () => {
    for (const [erro, msg] of [["conta_admin", MENSAGENS_PREMIUM.contaAdmin], ["ja_pro", MENSAGENS_PREMIUM.jaPro], ["ja_assinante", MENSAGENS_PREMIUM.jaAssinante]] as const) {
      const { db } = banco(() => ({ error: { message: erro } }));
      await expect(assinarPremium(db, "c1", CFG, "https://site")).rejects.toThrow(msg);
    }
  });
  it("Asaas fora do ar: mensagem genérica, sem checkout guardado", async () => {
    const { db, chamadas } = banco((n) => (n === "m2_cria_assinatura" ? { data: "a-1" } : {}));
    const f = vi.fn(async () => new Response("erro", { status: 500 }));
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(assinarPremium(db, "c1", CFG, "https://site", f as unknown as typeof fetch)).rejects.toBeInstanceOf(ErroAssinatura);
    expect(chamadas.map((c) => c[0])).toEqual(["m2_cria_assinatura"]);
    erro.mockRestore();
  });
});

describe("situacaoDaAssinatura", () => {
  it("Básico sem assinatura pode assinar", async () => {
    const s = await situacaoDaAssinatura(banco(() => linha({})).db, "c1");
    expect([s.categoria, s.pode_assinar, s.pode_cancelar, s.pro_por]).toEqual(["basico", true, false, null]);
    expect(s.resumo).toMatch(/R\$\s50/);
  });
  it("ativa: Pro pela assinatura, pode cancelar, mostra o pago até", async () => {
    const s = await situacaoDaAssinatura(banco(() => linha({ categoria: "pro", assinatura_id: "a1", situacao: "ativa", valor: 50, pago_ate: "2027-01-19", pro_ate: futuro, asaas_assinatura_id: "sub_1" })).db, "c1");
    expect([s.pro_por, s.pode_assinar, s.pode_cancelar, s.pago_ate]).toEqual(["assinatura", false, true, "19/01/2027"]);
  });
  it("Pro dado pelo admin não pode assinar nem cancelar", async () => {
    const s = await situacaoDaAssinatura(banco(() => linha({ categoria: "pro" })).db, "c1");
    expect([s.pro_por, s.pode_assinar, s.pode_cancelar]).toEqual(["admin", false, false]);
  });
});

describe("cancelarAssinatura (11.30)", () => {
  it("cancela no Asaas e aplica o evento local, que não se repete", async () => {
    let cancelada = false;
    const { db, chamadas } = banco((n) => {
      if (n === "m2_assinatura_do_cliente") return linha({ categoria: "pro", assinatura_id: "a1", situacao: cancelada ? "cancelada" : "ativa", valor: 50, pago_ate: "2027-01-19", pro_ate: futuro, asaas_assinatura_id: "sub_1" });
      if (n === "m2_aplica_evento_asaas") { cancelada = true; return { data: "aplicado" }; }
      return {};
    });
    const f = vi.fn(async () => new Response("{}", { status: 200 }));
    const m = await cancelarAssinatura(db, "c1", CFG, f as unknown as typeof fetch);
    expect(m).toMatch(/^Assinatura cancelada/);
    const evento = chamadas.find((c) => c[0] === "m2_aplica_evento_asaas")![1];
    expect(evento).toMatchObject({ p_evento_id: "local:cancelamento:a1", p_tipo: "SUBSCRIPTION_DELETED", p_carencia_dias: PREMIUM_CARENCIA_DIAS });
  });
  it("sem assinatura ativa: recusa sem chamar o Asaas", async () => {
    const f = vi.fn();
    await expect(cancelarAssinatura(banco(() => linha({})).db, "c1", CFG, f as unknown as typeof fetch)).rejects.toThrow(MENSAGENS_PREMIUM.semAssinatura);
    expect(f).not.toHaveBeenCalled();
  });
});

describe("aplicarEvento", () => {
  it("passa a carência das regras e devolve o resultado do banco", async () => {
    const { db, chamadas } = banco(() => ({ data: "repetido" }));
    expect(await aplicarEvento(db, { id: "e", tipo: "PAYMENT_CONFIRMED", checkoutId: null, assinaturaAsaasId: "s", clienteAsaasId: null, referencia: null, vencimento: "2027-01-19" })).toBe("repetido");
    expect(chamadas[0]![1]).toMatchObject({ p_vencimento: "2027-01-19", p_carencia_dias: PREMIUM_CARENCIA_DIAS });
  });
});
