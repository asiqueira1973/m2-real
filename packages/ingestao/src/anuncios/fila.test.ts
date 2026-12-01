// Épico 8.20 (regra 11.24): fila de calibração sob demanda.
import { describe, expect, it, vi } from "vitest";
import { queueBudget, runQueueCollection } from "./fila.js";

describe("11.24: orçamento de créditos da fila", () => {
  it("o menor entre o que sobra do dia e o teto da execução; nunca negativo", () => {
    expect(queueBudget(140, 150, 800)).toBe(10);
    expect(queueBudget(0, 150, 800)).toBe(150);
    expect(queueBudget(0, 150, 100)).toBe(100);
    expect(queueBudget(150, 150, 800)).toBe(0);
    expect(queueBudget(170, 150, 800)).toBe(0);
  });
});

/** Banco falso: devolve as linhas por tabela e registra os updates (tabela, valores, ids). */
function banco(tabelas: { execucoes?: unknown[]; fila?: unknown[]; predios?: unknown[] }) {
  const updates: { tabela: string; valores: Record<string, unknown>; ids: string[]; filtroStatus?: string; antesDe?: string }[] = [];
  const dados: Record<string, unknown[]> = {
    m2_execucoes_ingestao: tabelas.execucoes ?? [],
    m2_fila_calibracao: tabelas.fila ?? [],
    m2_predios: tabelas.predios ?? [],
  };
  const from = (tabela: string) => {
    const consulta: Record<string, unknown> = {};
    for (const m of ["select", "eq", "gte", "order", "limit", "in"]) consulta[m] = () => consulta;
    consulta.then = (ok: (v: unknown) => void) => ok({ data: dados[tabela] ?? [], error: null });
    consulta.update = (valores: Record<string, unknown>) => {
      const u: (typeof updates)[number] = { tabela, valores, ids: [] as string[] };
      updates.push(u);
      const filtro: Record<string, unknown> = {};
      filtro.in = (_col: string, ids: string[]) => { u.ids = ids; return filtro; };
      filtro.eq = (col: string, v: string) => { if (col === "status") u.filtroStatus = v; else u.ids = [v]; return filtro; };
      filtro.lt = (_col: string, v: string) => { u.antesDe = v; return filtro; };
      filtro.then = (ok: (v: unknown) => void) => ok({ error: null });
      return filtro;
    };
    return consulta;
  };
  return { db: { from } as never, updates };
}

const AGORA = new Date("2026-12-01T20:00:00Z");
const base = { apiKey: "k", anthropicApiKey: "a", maxCreditos: 800, agora: () => AGORA };

describe("11.24: rotina coleta-fila", () => {
  it("sem orçamento no dia, não coleta nem abre execução", async () => {
    const coletar = vi.fn();
    const { db } = banco({ execucoes: [{ creditos_firecrawl: 100 }, { creditos_firecrawl: 50 }], fila: [{ predio_id: "p1" }] });
    const r = await runQueueCollection(db, { ...base, coletar: coletar as never });
    expect(r).toMatchObject({ executou: false, gravados: 0 });
    expect(coletar).not.toHaveBeenCalled();
  });

  it("fila vazia, não coleta nem abre execução", async () => {
    const coletar = vi.fn();
    const { db } = banco({ execucoes: [], fila: [] });
    const r = await runQueueCollection(db, { ...base, coletar: coletar as never });
    expect(r).toMatchObject({ executou: false, gravados: 0 });
    expect(coletar).not.toHaveBeenCalled();
  });

  it("coleta os prédios da fila com o orçamento que sobra; quem foi coletado vira 'coletado', quem parou no teto volta para a fila", async () => {
    const depois = new Date(AGORA.getTime() + 60_000).toISOString();
    const { db, updates } = banco({
      execucoes: [{ creditos_firecrawl: 100 }],
      fila: [{ predio_id: "p1" }, { predio_id: "p2" }],
      predios: [{ id: "p1", ultima_coleta_em: depois }, { id: "p2", ultima_coleta_em: null }],
    });
    const coletar = vi.fn(async () => ({ id: "exec-1", result: { linhasLidas: 3, linhasGravadas: 2, linhasDescartadas: 1 } }));
    const r = await runQueueCollection(db, { ...base, coletar: coletar as never });

    expect(coletar).toHaveBeenCalledWith(db, expect.objectContaining({ predioIds: ["p1", "p2"], maxCreditos: 50, rotina: "coleta-fila" }));
    expect(r).toEqual({ executou: true, gravados: 2 });
    const fila = updates.filter((u) => u.tabela === "m2_fila_calibracao");
    expect(fila).toContainEqual(expect.objectContaining({ valores: { status: "coletando" }, ids: ["p1", "p2"] }));
    expect(fila).toContainEqual(expect.objectContaining({ valores: expect.objectContaining({ status: "coletado", execucao_id: "exec-1" }), ids: ["p1"] }));
    expect(fila).toContainEqual(expect.objectContaining({ valores: { status: "na_fila" }, ids: ["p2"] }));
  });

  it("prédio preso em 'coletando' por execução que morreu (timeout, runner cancelado) volta para a fila no início", async () => {
    const { db, updates } = banco({ execucoes: [], fila: [] });
    await runQueueCollection(db, { ...base, coletar: vi.fn() as never });
    const volta = updates.find((u) => u.tabela === "m2_fila_calibracao" && u.filtroStatus === "coletando");
    expect(volta).toMatchObject({ valores: { status: "na_fila" } });
    expect(Date.parse(volta!.antesDe!)).toBeLessThan(AGORA.getTime());
  });

  it("se a coleta falhar, os prédios voltam para a fila e o erro sobe", async () => {
    const { db, updates } = banco({ execucoes: [], fila: [{ predio_id: "p1" }], predios: [{ id: "p1", ultima_coleta_em: null }] });
    const coletar = vi.fn(async () => { throw new Error("Firecrawl fora do ar"); });
    await expect(runQueueCollection(db, { ...base, coletar: coletar as never })).rejects.toThrow("Firecrawl fora do ar");
    expect(updates).toContainEqual(expect.objectContaining({ tabela: "m2_fila_calibracao", valores: { status: "na_fila" }, ids: ["p1"] }));
  });
});
