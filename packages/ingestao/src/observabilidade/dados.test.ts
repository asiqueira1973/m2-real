// Épico 8.20: a saúde lê as execuções de cada rotina separadamente. Com a fila de calibração abrindo
// execuções de hora em hora, uma janela única das N mais recentes deixaria o IPTU (anual) e o ITBI
// (mensal) de fora, e a saúde acusaria "nunca executada" por engano.
import { describe, expect, it } from "vitest";
import { ROTINAS } from "../config/regras";
import { loadHealth } from "./dados";

const AGORA = new Date("2026-12-01T20:00:00Z");
const diasAtras = (d: number) => new Date(AGORA.getTime() - d * 86_400_000).toISOString();

/** Banco falso: cada consulta filtrada por rotina devolve só as execuções dela, até o limite pedido. */
function banco(execucoes: { rotina: string; iniciada_em: string }[]) {
  const consultas: string[] = [];
  const from = (tabela: string) => {
    let rotina: string | null = null;
    let limite = Infinity;
    const q: Record<string, unknown> = {};
    q.select = () => q;
    q.eq = (col: string, v: string) => { if (col === "rotina") rotina = v; return q; };
    q.order = () => q;
    q.limit = (n: number) => { limite = n; return q; };
    q.then = (ok: (v: unknown) => void) => {
      if (tabela === "m2_cobertura_bairros") return ok({ data: [], error: null });
      consultas.push(rotina ?? "(todas)");
      const linhas = execucoes.filter((e) => rotina === null || e.rotina === rotina)
        .sort((a, b) => Date.parse(b.iniciada_em) - Date.parse(a.iniciada_em)).slice(0, limite)
        .map((e) => ({ ...e, referencia: null, status: "concluida", concluida_em: e.iniciada_em, linhas_lidas: 10, linhas_gravadas: 10, mensagem_erro: null }));
      return ok({ data: linhas, error: null });
    };
    return q;
  };
  return { db: { from } as never, consultas };
}

describe("loadHealth (8.20)", () => {
  it("lê cada rotina separadamente: 500 execuções da fila não escondem o IPTU de 200 dias atrás", async () => {
    const fila = Array.from({ length: 500 }, (_, i) => ({ rotina: "coleta-fila", iniciada_em: new Date(AGORA.getTime() - i * 3_600_000).toISOString() }));
    const { db, consultas } = banco([
      ...fila,
      { rotina: "ingestao-itbi", iniciada_em: diasAtras(10) }, { rotina: "ingestao-iptu", iniciada_em: diasAtras(200) },
      { rotina: "coleta-leiloes", iniciada_em: diasAtras(2) }, { rotina: "calibracao", iniciada_em: diasAtras(1) },
    ]);
    const r = await loadHealth(db, AGORA);
    expect(consultas.sort()).toEqual([...ROTINAS].sort());
    expect(r.rotinas.find((x) => x.rotina === "ingestao-iptu")!.estado).toBe("ok");
    expect(r.ok).toBe(true);
  });
});
