// Pagamentos do Premium por mês, para emitir as notas (regra 11.30; decisão do usuário, 19/12/2026).
import { describe, expect, it, vi } from "vitest";
import { csvDosPagamentos, intervaloDoMes, mesAtual, pagamentosDoMes, ultimosMeses } from "./pagamentos";

const cfg = { api: "https://api.asaas.test/v3", site: "https://asaas.test", chave: "k" };
const resposta = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });

describe("meses (São Paulo)", () => {
  it("intervalo com o último dia certo, inclusive fevereiro de ano bissexto; texto inválido → nulo", () => {
    expect(intervaloDoMes("2026-12")).toEqual({ de: "2026-12-01", ate: "2026-12-31" });
    expect(intervaloDoMes("2028-02")).toEqual({ de: "2028-02-01", ate: "2028-02-29" });
    expect(intervaloDoMes("2026-13")).toBeNull();
    expect(intervaloDoMes("2026-1")).toBeNull();
  });
  it("mês atual no fuso de São Paulo e os anteriores", () => {
    // 1º de janeiro às 01:00 UTC ainda é 31 de dezembro em São Paulo.
    expect(mesAtual(new Date("2027-01-01T01:00:00Z"))).toBe("2026-12");
    expect(ultimosMeses(3, new Date("2027-01-15T12:00:00Z"))).toEqual(["2027-01", "2026-12", "2026-11"]);
  });
});

describe("pagamentosDoMes (11.30)", () => {
  it("só as cobranças das assinaturas do Premium, com o pagador, por data; estorno aparece mas não soma", async () => {
    const fazerFetch = vi.fn(async (url: string | URL | Request, _init?: RequestInit) => {
      const u = String(url);
      if (u.includes("/payments?") && u.includes("offset=0")) {
        expect(u).toContain("paymentDate%5Bge%5D=2026-12-01");
        expect(u).toContain("paymentDate%5Ble%5D=2026-12-31");
        return resposta({ hasMore: true, data: [
          { id: "pay_2", subscription: "sub_a", customer: "cus_1", status: "CONFIRMED", value: 50, netValue: 47.51, paymentDate: "2026-12-20", invoiceUrl: "https://asaas.test/i/2" },
          { id: "pay_x", subscription: "sub_outro", customer: "cus_9", status: "RECEIVED", value: 900, paymentDate: "2026-12-05" },
        ] });
      }
      if (u.includes("/payments?") && u.includes("offset=100")) {
        return resposta({ hasMore: false, data: [
          { id: "pay_1", subscription: "sub_b", customer: "cus_2", status: "REFUNDED", value: 50, netValue: 47.51, paymentDate: "2026-12-03" },
          { id: "pay_3", subscription: "sub_a", customer: "cus_1", status: "RECEIVED", value: 50, netValue: 47.51, paymentDate: "2026-12-28" },
        ] });
      }
      if (u.endsWith("/customers/cus_1")) return resposta({ name: "Ana Souza", cpfCnpj: "12345678909", email: "ana@exemplo.com" });
      if (u.endsWith("/customers/cus_2")) return resposta({ name: "Bruno; Lima", cpfCnpj: null, email: "bruno@exemplo.com" });
      throw new Error(`URL inesperada: ${u}`);
    });
    const r = await pagamentosDoMes(cfg, "2026-12", new Set(["sub_a", "sub_b"]), fazerFetch as never);
    expect(r.linhas.map((l) => [l.data, l.cobranca, l.situacao, l.conta])).toEqual([
      ["2026-12-03", "pay_1", "Estornado", false],
      ["2026-12-20", "pay_2", "Pago (cartão, crédito a cair)", true],
      ["2026-12-28", "pay_3", "Recebido", true],
    ]);
    expect(r.linhas[1]).toMatchObject({ nome: "Ana Souza", cpfCnpj: "12345678909", email: "ana@exemplo.com", valor: 50, liquido: 47.51 });
    expect([r.total, r.liquido]).toEqual([100, 95.02]);
    // Um pedido por pagador, não por cobrança; o pagador de fora do Premium nem é lido.
    const urls = fazerFetch.mock.calls.map((c) => String(c[0]));
    expect(urls.filter((u) => u.includes("/customers/"))).toHaveLength(2);
    expect(urls.some((u) => u.includes("cus_9"))).toBe(false);
    expect(fazerFetch.mock.calls[0]![1]).toMatchObject({ headers: { access_token: "k" } });

    const csv = csvDosPagamentos(r.linhas);
    expect(csv.startsWith("\uFEFFData;Valor;Líquido;Situação;Nome;CPF/CNPJ;E-mail;Cobrança no Asaas\r\n")).toBe(true);
    expect(csv).toContain('2026-12-03;50,00;47,51;Estornado;"Bruno; Lima";;bruno@exemplo.com;pay_1\r\n');
  });
  it("Asaas recusou: erro sem a chave na mensagem; mês inválido: erro antes de chamar", async () => {
    const recusa = vi.fn(async () => new Response("acesso negado", { status: 401 }));
    await expect(pagamentosDoMes(cfg, "2026-12", new Set(), recusa as never)).rejects.toThrow(/HTTP 401/);
    await expect(pagamentosDoMes(cfg, "2026-12", new Set(), recusa as never)).rejects.not.toThrow(/k$/);
    const nada = vi.fn();
    await expect(pagamentosDoMes(cfg, "dez", new Set(), nada as never)).rejects.toThrow(/Mês inválido/);
    expect(nada).not.toHaveBeenCalled();
  });
});

describe("carregarPagamentosDoMes (tela do painel)", () => {
  it("sem ASAAS_API_KEY: avisa sem chamar nada; com ela, lê as assinaturas em lotes abaixo do max_rows e monta o CSV", async () => {
    const { carregarPagamentosDoMes } = await import("./pagamentos");
    expect(await carregarPagamentosDoMes("2026-12", {} as never, null)).toEqual({ sem_asaas: true });
    const faixas: [number, number][] = [];
    const lote = (de: number, ate: number) => Array.from({ length: Math.min(ate, 599) - de + 1 }, (_, i) => ({ asaas_assinatura_id: `sub_${de + i}` }));
    const consulta = { not: () => consulta, order: () => consulta, range: async (de: number, ate: number) => { faixas.push([de, ate]); return { data: lote(de, ate), error: null }; } };
    const db = { from: () => ({ select: () => consulta }) } as never;
    const fazerFetch = vi.fn(async (url: string | URL | Request) => String(url).includes("/payments?")
      ? resposta({ hasMore: false, data: [{ id: "pay_1", subscription: "sub_550", customer: "cus_1", status: "RECEIVED", value: 50, netValue: 47.51, paymentDate: "2026-12-10" }] })
      : resposta({ name: "Ana", cpfCnpj: "12345678909", email: "ana@exemplo.com" }));
    const r = await carregarPagamentosDoMes("2026-12", db, cfg, fazerFetch as never);
    expect(faixas).toEqual([[0, 499], [500, 999]]);
    expect(r.sem_asaas).toBe(false);
    if (r.sem_asaas) return;
    expect(r.linhas.map((l) => l.cobranca)).toEqual(["pay_1"]);
    expect(r.csv).toContain("2026-12-10;50,00;47,51;Recebido;Ana;12345678909;ana@exemplo.com;pay_1");
    expect(r.producao).toBe(false);
  });
});
