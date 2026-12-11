// Épico 8.21 (regra 11.25): série do IPCA do Banco Central (SGS 433) para corrigir as vendas pela inflação.
import { describe, expect, it } from "vitest";
import { chainIndex, IPCA_URL, parseSgs, refreshIpca } from "./ipca.js";

describe("IPCA (8.21): leitura da série do SGS", () => {
  it("dd/mm/aaaa e variação com ponto → mês (1º dia) e variação numérica; linha inválida fica de fora", () => {
    expect(parseSgs([{ data: "01/01/2021", valor: "0.25" }, { data: "01/02/2021", valor: "0.86" }, { data: "x", valor: "1" }, { data: "01/03/2021", valor: "" }])).toEqual([
      { mes: "2021-01-01", variacao_pct: 0.25 },
      { mes: "2021-02-01", variacao_pct: 0.86 },
    ]);
    expect(() => parseSgs({ erro: "x" })).toThrow(/série/);
  });
  it("índice encadeado com base 100 antes do primeiro mês, em ordem de mês", () => {
    const r = chainIndex([{ mes: "2021-02-01", variacao_pct: 1 }, { mes: "2021-01-01", variacao_pct: 10 }]);
    expect(r.map((x) => x.mes)).toEqual(["2021-01-01", "2021-02-01"]);
    expect(r[0]!.indice).toBeCloseTo(110);
    expect(r[1]!.indice).toBeCloseTo(111.1);
  });
  it("URL da série 433 desde janeiro de 2021", () => {
    expect(IPCA_URL).toMatch(/bcdata\.sgs\.433\/dados\?formato=json&dataInicial=01\/01\/2021/);
  });
});

describe("IPCA (8.21): carga", () => {
  /** Banco falso que guarda o upsert de m2_ipca. */
  function banco(erro: string | null = null) {
    const gravado: { linhas: unknown[]; onConflict?: string } = { linhas: [] };
    const db = {
      from: (t: string) => {
        expect(t).toBe("m2_ipca");
        return { upsert: async (linhas: unknown[], o: { onConflict: string }) => { gravado.linhas = linhas; gravado.onConflict = o.onConflict; return { data: null, error: erro ? { message: erro } : null }; } };
      },
    } as never;
    return { db, gravado };
  }
  const resposta = (corpo: unknown, ok = true) => async () => ({ ok, status: ok ? 200 : 503, json: async () => corpo }) as never;

  it("baixa, encadeia e grava por mês (idempotente)", async () => {
    const { db, gravado } = banco();
    const r = await refreshIpca(db, resposta([{ data: "01/01/2021", valor: "0.25" }, { data: "01/02/2021", valor: "0.86" }]));
    expect(r).toEqual({ ok: true, meses: 2, ultimo_mes: "2021-02" });
    expect(gravado.onConflict).toBe("mes");
    expect(gravado.linhas[1]).toMatchObject({ mes: "2021-02-01", variacao_pct: 0.86 });
  });
  it("falha do Banco Central ou do banco não lança: devolve o erro (a carga do ITBI continua)", async () => {
    expect(await refreshIpca(banco().db, resposta(null, false))).toMatchObject({ ok: false, erro: expect.stringMatching(/503/) });
    expect(await refreshIpca(banco().db, async () => { throw new Error("fetch failed"); })).toMatchObject({ ok: false, erro: expect.stringMatching(/fetch failed/) });
    expect(await refreshIpca(banco("permissão negada").db, resposta([{ data: "01/01/2021", valor: "0.25" }]))).toMatchObject({ ok: false, erro: expect.stringMatching(/permissão/) });
    expect(await refreshIpca(banco().db, resposta([]))).toMatchObject({ ok: false });
  });
  it("Banco Central que não responde: desiste no tempo-limite e devolve o erro (verificação do 8.21)", async () => {
    const trava = (_url: string, init?: { signal?: AbortSignal }) =>
      new Promise((_ok, falha) => init?.signal?.addEventListener("abort", () => falha(new Error("tempo esgotado")))) as never;
    expect(await refreshIpca(banco().db, trava, 20)).toMatchObject({ ok: false, erro: expect.stringMatching(/tempo/) });
  });
});
