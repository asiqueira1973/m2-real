// Épico 8.20 (regra 11.24): calibração sob demanda nas respostas do MCP.
import { describe, expect, it, vi } from "vitest";
import { calibrationNotice, collectedMessage } from "./calibracao";
import { MENSAGENS_MCP, resetHealthCache, runTool } from "./ferramentas";

/** Verbos no imperativo e ordens ao modelo que o diretório reprova (mesma lista de diretorio.test.ts). */
const ORDEM = /\b(chame|chamar|use|usar|sempre|nunca|informe|evite|comece|responda|não trate|não diga|não chame)\b/i;

describe("11.24: aviso de calibração", () => {
  it("todas as plantas com área melhor que estimada → sem aviso", () => {
    expect(calibrationNotice(["indicativa", "calibrada", "confirmada"], null, null)).toBeNull();
  });
  it("entrou (ou já estava) na fila → na_fila, com o prazo em horas", () => {
    expect(calibrationNotice(["estimada", "calibrada"], "na_fila", null)).toEqual({ situacao: "na_fila", mensagem: MENSAGENS_MCP.calibracaoNaFila });
    expect(MENSAGENS_MCP.calibracaoNaFila).toMatch(/2 horas/);
  });
  it("já pesquisado nos últimos 90 dias → coletado, com a data", () => {
    expect(calibrationNotice(["sem_dado"], "coletado", "2026-11-30T22:00:00Z")).toEqual({ situacao: "coletado", mensagem: collectedMessage("2026-11-30T22:00:00Z") });
    expect(collectedMessage("2026-11-30T22:00:00Z")).toContain("30/11/2026");
  });
  it("chave do painel ou limite da conta → só diz que é estimada", () => {
    expect(calibrationNotice(["estimada"], "sem_conta", null)).toEqual({ situacao: "estimada", mensagem: MENSAGENS_MCP.calibracaoEstimada });
    expect(calibrationNotice(["estimada"], "limite", null)).toEqual({ situacao: "estimada", mensagem: MENSAGENS_MCP.calibracaoEstimada });
  });
  it("os textos descrevem o estado, sem ordens ao modelo", () => {
    for (const m of [MENSAGENS_MCP.calibracaoNaFila, MENSAGENS_MCP.calibracaoEstimada, collectedMessage("2026-11-30T22:00:00Z")]) expect(m).not.toMatch(ORDEM);
  });
});

const execucoes = ["ingestao-itbi", "ingestao-iptu", "coleta-anuncios", "coleta-leiloes", "calibracao"].map((rotina) => ({
  rotina, referencia: null, status: "concluida", iniciada_em: new Date().toISOString(), concluida_em: new Date().toISOString(), linhas_lidas: 1, linhas_gravadas: 1, mensagem_erro: null,
}));

/** Banco falso: tabelas com respostas fixas; a RPC devolve `situacao` e registra os argumentos. */
function banco(tabelas: Record<string, unknown[]>, situacao: string) {
  const rpc = vi.fn(async (_nome: string, _args: unknown) => ({ data: situacao, error: null }));
  const consulta = (t: string) => {
    const q: Record<string, unknown> = {};
    const fim = { data: tabelas[t] ?? [], error: null };
    let naoNulo: string | null = null;
    for (const m of ["select", "eq", "gte", "lte", "order", "limit", "in"]) q[m] = () => q;
    q.not = (col: string) => { naoNulo = col; return q; }; // .not(col, "is", null), como no banco
    q.range = async () => fim;
    q.maybeSingle = async () => ({ data: (tabelas[t] ?? []).find((l) => !naoNulo || (l as Record<string, unknown>)[naoNulo] != null) ?? null, error: null });
    q.single = async () => ({ data: (tabelas[t] ?? [])[0] ?? null, error: null });
    q.then = (ok: (v: unknown) => void) => ok(fim);
    return q;
  };
  return { db: { from: consulta, rpc } as never, rpc };
}

const venda = { id: "v", data_transacao: "2025-11-14", valor_total: 1630000, valor_apartamento: 1390000, valor_vagas: 240000, area_privativa: 95, selo_area: "estimada",
  m2_privativo: 17157.89, m2_iptu: 10530, vagas_inclusas_area: 0, fora_da_curva: false, unidade: { complemento: "APTO.11" } };
const predio = { id: "p", logradouro: "RUA X", numero: 1, numeros_imovel: null, ano_construcao: 1980, qtd_pavimentos: 10, padrao_iptu: "C", total_unidades_residenciais: 40,
  vagas_cadastro_proprio: false, fator_predio: null, bairro_id: 1, bairro: { nome: "Pinheiros", slug: "pinheiros" }, ultima_coleta_em: null };
const planta = (selo: string) => ({ area_iptu_referencia: 130, area_privativa: 95, fator: 0.73, selo, fonte_area: "fator_referencia", faixa_erro_pct: 10,
  vagas_inclusas: null, quartos: null, qtd_unidades: 20, especial: false });

describe("11.24: vendas_predio e ficha_predio põem o prédio na fila", () => {
  it("token OAuth e planta estimada → chama a fila com o token e devolve o aviso", async () => {
    resetHealthCache();
    const { db, rpc } = banco({ m2_execucoes_ingestao: execucoes, m2_vendas_consolidadas: [venda], m2_predios: [predio], m2_plantas: [planta("estimada")] }, "na_fila");
    const r = await runTool(db, "vendas_predio", { predio_id: "p", meses: 36 }, { tokenId: "t1" });
    expect(rpc).toHaveBeenCalledWith("m2_enfileira_calibracao", expect.objectContaining({ p_predio: "p", p_token: "t1" }));
    expect(r.calibracao).toEqual({ situacao: "na_fila", mensagem: MENSAGENS_MCP.calibracaoNaFila });
  });
  it("chave do painel → não entra na fila", async () => {
    resetHealthCache();
    const { db, rpc } = banco({ m2_execucoes_ingestao: execucoes, m2_predios: [predio], m2_plantas: [planta("estimada")] }, "na_fila");
    const r = await runTool(db, "ficha_predio", { predio_id: "p" }, { tokenId: null });
    expect(rpc).not.toHaveBeenCalledWith("m2_enfileira_calibracao", expect.anything());
    expect(r.calibracao).toEqual({ situacao: "estimada", mensagem: MENSAGENS_MCP.calibracaoEstimada });
  });
  it("erro na fila (ex.: migration ainda não aplicada) não derruba a resposta: sai sem aviso", async () => {
    resetHealthCache();
    const { db } = banco({ m2_execucoes_ingestao: execucoes, m2_predios: [predio], m2_plantas: [planta("estimada")] }, "na_fila");
    (db as unknown as { rpc: unknown }).rpc = async () => ({ data: null, error: { message: "function m2_enfileira_calibracao does not exist" } });
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await runTool(db, "ficha_predio", { predio_id: "p" }, { tokenId: "t1" });
    expect(r).toMatchObject({ predio_id: "p" });
    expect(r).not.toHaveProperty("calibracao");
    expect(erro).toHaveBeenCalled();
    erro.mockRestore();
  });
  it("prédio todo calibrado → sem fila e sem aviso", async () => {
    resetHealthCache();
    const { db, rpc } = banco({ m2_execucoes_ingestao: execucoes, m2_predios: [predio], m2_plantas: [planta("calibrada")] }, "na_fila");
    const r = await runTool(db, "ficha_predio", { predio_id: "p" }, { tokenId: "t1" });
    expect(rpc).not.toHaveBeenCalledWith("m2_enfileira_calibracao", expect.anything());
    expect(r).not.toHaveProperty("calibracao");
  });

  it("comparaveis põe na fila o prédio de referência", async () => {
    resetHealthCache();
    const { db, rpc } = banco({ m2_execucoes_ingestao: execucoes, m2_predios: [predio], m2_plantas: [planta("estimada")], m2_vendas_consolidadas: [] }, "na_fila");
    const r = await runTool(db, "comparaveis", { predio_id: "p", meses: 24, limite: 10 }, { tokenId: "t1" });
    expect(rpc).toHaveBeenCalledWith("m2_enfileira_calibracao", expect.objectContaining({ p_predio: "p" }));
    expect(r.calibracao).toEqual({ situacao: "na_fila", mensagem: MENSAGENS_MCP.calibracaoNaFila });
  });
  it("comparaveis com prédio sem área privativa em nenhuma planta (só sem_dado) também põe na fila", async () => {
    resetHealthCache();
    const { db, rpc } = banco({ m2_execucoes_ingestao: execucoes, m2_predios: [predio], m2_plantas: [{ ...planta("sem_dado"), area_privativa: null }] }, "na_fila");
    const r = await runTool(db, "comparaveis", { predio_id: "p", meses: 24, limite: 10 }, { tokenId: "t1" });
    expect(r.mensagem).toBe(MENSAGENS_MCP.semAreaPrivativa);
    expect(rpc).toHaveBeenCalledWith("m2_enfileira_calibracao", expect.objectContaining({ p_predio: "p" }));
    expect(r.calibracao).toEqual({ situacao: "na_fila", mensagem: MENSAGENS_MCP.calibracaoNaFila });
  });
});
