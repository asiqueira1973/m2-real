// Bug (8.17, produção): m2_ligar_transacoes_unidades cruzava as ~92 mil guias sem unidade com as
// ~403 mil unidades a cada calibração e estourava os 8 s. A ligação passa a ser incremental: só
// unidades criadas desde o início da última calibração concluída, menos a margem (seção 9.2).
// Bug (30/11/2026, produção): depois da recarga do IPTU 2026 (+35 mil unidades), a janela incremental
// pegou todas de uma vez e estourou os 8 s. A ligação passa a andar em lotes de unidades (8.17.1).
import { describe, expect, it } from "vitest";
import { LIGACAO_LOTE_UNIDADES, LIGACAO_MARGEM_HORAS } from "../config/regras";
import { linkSince, linkUnits } from "./dados";

interface Lote { processadas: number; ligadas: number; cursor_criado_em: string | null; cursor_id: string | null }
type Resposta = Lote | { erro: { message: string; code?: string } };
interface Args { p_limite: number; p_desde?: string; p_cursor_criado_em?: string; p_cursor_id?: string }

/** Banco falso: devolve as execuções filtradas por rotina e status (da mais recente para a mais antiga)
 * e, a cada chamada da ligação em lotes, a próxima resposta da lista (depois dela, lote vazio). */
function banco(execucoes: { rotina: string; status: string; iniciada_em: string }[], lotes: Resposta[] = []) {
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
  const rpcs: { f: string; args: Args }[] = [];
  const respostas = [...lotes];
  const db = {
    from: () => q,
    rpc: (f: string, args: Args) => {
      rpcs.push({ f, args });
      const r = respostas.shift() ?? { processadas: 0, ligadas: 0, cursor_criado_em: null, cursor_id: null };
      return Promise.resolve("erro" in r ? { data: null, error: r.erro } : { data: [r], error: null });
    },
  };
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

const N = LIGACAO_LOTE_UNIDADES;
const MARCO = "2026-11-30T02:15:46.000Z";
const DESDE = new Date(Date.parse(MARCO) - LIGACAO_MARGEM_HORAS * 3_600_000).toISOString();
const calibrada = [{ rotina: "calibracao", status: "concluida", iniciada_em: MARCO }];
const rpcsDe = (db: unknown) => (db as { rpcs: { f: string; args: Args }[] }).rpcs;
const sem = { retry: { esperasMs: [0, 0, 0] } };

describe("linkUnits: a calibração liga em lotes desde o marco (9.2)", () => {
  it("1ª chamada com p_desde e sem cursor; as seguintes com o cursor da anterior; soma as ligadas", async () => {
    const db = banco(calibrada, [
      { processadas: N, ligadas: 5, cursor_criado_em: "2026-11-30T10:00:00.123456+00:00", cursor_id: "u-1" },
      { processadas: N, ligadas: 0, cursor_criado_em: "2026-11-30T10:00:00.123456+00:00", cursor_id: "u-2" },
      { processadas: 7, ligadas: 2, cursor_criado_em: "2026-11-30T11:00:00+00:00", cursor_id: "u-3" },
    ]);
    expect(await linkUnits(db, sem)).toBe(7);
    const rpcs = rpcsDe(db);
    expect(rpcs.map((r) => r.f)).toEqual(Array(3).fill("m2_ligar_transacoes_unidades_lote"));
    expect(rpcs[0]!.args).toEqual({ p_limite: N, p_desde: DESDE });
    // O cursor volta como veio do banco (microssegundos), sem passar por Date.
    expect(rpcs[1]!.args).toEqual({ p_limite: N, p_desde: DESDE, p_cursor_criado_em: "2026-11-30T10:00:00.123456+00:00", p_cursor_id: "u-1" });
    expect(rpcs[2]!.args).toEqual({ p_limite: N, p_desde: DESDE, p_cursor_criado_em: "2026-11-30T10:00:00.123456+00:00", p_cursor_id: "u-2" });
  });
  it("para no lote incompleto, sem chamar de novo", async () => {
    const db = banco(calibrada, [{ processadas: 3, ligadas: 1, cursor_criado_em: "2026-11-30T10:00:00+00:00", cursor_id: "u-1" }]);
    expect(await linkUnits(db, sem)).toBe(1);
    expect(rpcsDe(db)).toHaveLength(1);
  });
  it("com múltiplo exato do lote, para no lote vazio", async () => {
    const db = banco(calibrada, [{ processadas: N, ligadas: 4, cursor_criado_em: "2026-11-30T10:00:00+00:00", cursor_id: "u-1" }]);
    expect(await linkUnits(db, sem)).toBe(4);
    expect(rpcsDe(db)).toHaveLength(2);
  });
  it("sem calibração concluída, não manda p_desde (varredura completa, também em lotes)", async () => {
    const db = banco([]);
    expect(await linkUnits(db, sem)).toBe(0);
    expect(rpcsDe(db)[0]!.args).toEqual({ p_limite: N });
  });
  it("timeout no meio repete o mesmo lote, com o mesmo cursor", async () => {
    const db = banco(calibrada, [
      { processadas: N, ligadas: 1, cursor_criado_em: "2026-11-30T10:00:00+00:00", cursor_id: "u-1" },
      { erro: { message: "canceling statement due to statement timeout", code: "57014" } },
      { processadas: 2, ligadas: 1, cursor_criado_em: "2026-11-30T11:00:00+00:00", cursor_id: "u-2" },
    ]);
    expect(await linkUnits(db, sem)).toBe(2);
    const rpcs = rpcsDe(db);
    expect(rpcs).toHaveLength(3);
    expect(rpcs[2]!.args).toEqual(rpcs[1]!.args);
  });
  it("erro definitivo falha a ligação", async () => {
    const db = banco(calibrada, [{ erro: { message: "permission denied", code: "42501" } }]);
    await expect(linkUnits(db, sem)).rejects.toThrow(/permission denied/);
  });
});
