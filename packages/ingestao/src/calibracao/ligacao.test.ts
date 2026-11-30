// Bug (8.17, produção): m2_ligar_transacoes_unidades cruzava as ~92 mil guias sem unidade com as
// ~403 mil unidades a cada calibração e estourava os 8 s. A ligação passa a ser incremental: só
// unidades criadas desde o início da última calibração concluída, menos a margem (seção 9.2).
import { describe, expect, it } from "vitest";
import { LIGACAO_MARGEM_HORAS } from "../config/regras";
import { linkSince, linkUnits } from "./dados";

/** Banco falso: devolve as execuções filtradas por rotina e status, da mais recente para a mais antiga. */
function banco(execucoes: { rotina: string; status: string; iniciada_em: string }[]) {
  const filtros: Record<string, string> = {};
  const q: Record<string, unknown> = {};
  q.select = () => q;
  q.eq = (col: string, v: string) => { filtros[col] = v; return q; };
  q.order = () => q;
  q.limit = () => q;
  q.maybeSingle = () => {
    const achada = execucoes
      .filter((e) => e.rotina === filtros.rotina && e.status === filtros.status)
      .sort((a, b) => b.iniciada_em.localeCompare(a.iniciada_em))[0];
    return Promise.resolve({ data: achada ? { iniciada_em: achada.iniciada_em } : null, error: null });
  };
  const rpcs: { f: string; args: unknown }[] = [];
  const db = { from: () => q, rpc: (f: string, args: unknown) => { rpcs.push({ f, args }); return Promise.resolve({ data: 3, error: null }); } };
  return Object.assign(db as never, { rpcs });
}

describe("linkSince: início da ligação incremental (9.2)", () => {
  it("é o início da última calibração concluída menos a margem", async () => {
    const db = banco([
      { rotina: "calibracao", status: "concluida", iniciada_em: "2026-11-27T23:27:48.000Z" },
      { rotina: "calibracao", status: "concluida", iniciada_em: "2026-11-30T02:15:46.000Z" },
      { rotina: "calibracao", status: "falhou", iniciada_em: "2026-11-30T05:00:00.000Z" },
      { rotina: "coleta-anuncios", status: "concluida", iniciada_em: "2026-11-30T06:00:00.000Z" },
    ]);
    const esperado = new Date(Date.parse("2026-11-30T02:15:46.000Z") - LIGACAO_MARGEM_HORAS * 3_600_000).toISOString();
    expect(await linkSince(db)).toBe(esperado);
  });
  it("sem calibração concluída, devolve nulo (varredura completa)", async () => {
    expect(await linkSince(banco([{ rotina: "calibracao", status: "falhou", iniciada_em: "2026-11-30T05:00:00.000Z" }]))).toBeNull();
  });
});

describe("linkUnits: a calibração liga só desde o marco (9.2)", () => {
  it("passa p_desde ao banco e devolve quantas guias ligou", async () => {
    const db = banco([{ rotina: "calibracao", status: "concluida", iniciada_em: "2026-11-30T02:15:46.000Z" }]);
    expect(await linkUnits(db)).toBe(3);
    const esperado = new Date(Date.parse("2026-11-30T02:15:46.000Z") - LIGACAO_MARGEM_HORAS * 3_600_000).toISOString();
    expect((db as unknown as { rpcs: unknown[] }).rpcs).toEqual([{ f: "m2_ligar_transacoes_unidades", args: { p_desde: esperado } }]);
  });
  it("sem calibração concluída, não manda p_desde (varredura completa)", async () => {
    const db = banco([]);
    await linkUnits(db);
    expect((db as unknown as { rpcs: { args: { p_desde?: string } }[] }).rpcs[0]?.args.p_desde).toBeUndefined();
  });
});
