// Épico 8.21 (regra 11.25): a ferramenta avaliar_apartamento e os campos novos das ferramentas existentes.
import { describe, expect, it } from "vitest";
import { m2WithoutSeal } from "./calculos";
import { DESCRICOES, ESQUEMAS, MENSAGENS_MCP, resetHealthCache, runTool, TITULOS } from "./ferramentas";

const ORDEM = /\b(chame|chamar|use|usar|sempre|nunca|informe|evite|comece|responda|não trate|não diga|não chame)\b/i;
const ID = "82d8617e-488e-44b3-a94b-c3ac1778c48b";

/** Banco falso: tabelas e RPC com respostas fixas; aceita qualquer encadeamento do supabase-js. */
function banco(tabelas: Record<string, unknown[]>, rpc: unknown[] = []) {
  const consulta = (t: string) => {
    const q: Record<string, unknown> = {};
    const fim = { data: tabelas[t] ?? [], error: null };
    for (const m of ["select", "eq", "gte", "lte", "not", "order", "limit", "in", "ilike"]) q[m] = () => q;
    q.range = async () => fim;
    q.maybeSingle = async () => ({ data: (tabelas[t] ?? [])[0] ?? null, error: null });
    q.single = async () => ({ data: (tabelas[t] ?? [])[0] ?? null, error: null });
    q.then = (ok: (v: unknown) => void) => ok(fim);
    return q;
  };
  return { from: consulta, rpc: async () => ({ data: rpc, error: null }) } as never;
}

const execucoes = ["ingestao-itbi", "ingestao-iptu", "coleta-anuncios", "coleta-leiloes", "calibracao"].map((rotina) => ({
  rotina, referencia: null, status: "concluida", iniciada_em: new Date().toISOString(), concluida_em: new Date().toISOString(), linhas_lidas: 1, linhas_gravadas: 1, mensagem_erro: null,
}));
const predio = {
  id: ID, logradouro: "RUA CAMBURIU", numero: 651, numeros_imovel: null, bairro_id: 6, ano_construcao: 2012, qtd_pavimentos: 21, padrao_iptu: "C",
  total_unidades_residenciais: 62, vagas_cadastro_proprio: false, fator_predio: null, bairro: { nome: "Alto da Lapa", slug: "alto-da-lapa" },
};
const planta = { id: "pl1", area_iptu_referencia: 230, area_privativa: 133, fator: 0.58, selo: "calibrada", fonte_area: "anuncios", faixa_erro_pct: 3, vagas_inclusas: 0, quartos: 3, qtd_unidades: 40, especial: false };
const hoje = new Date();
const mesesAtras = (n: number) => new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() - n, 10)).toISOString().slice(0, 10);
const venda = (data: string, valor: number, unidade = "AP 94 E DEP 17") => ({
  id: `v${data}`, data_transacao: data, valor_total: valor, valor_apartamento: valor, valor_vagas: 0, area_privativa: 133, selo_area: "calibrada",
  m2_privativo: Math.round((valor / 133) * 100) / 100, m2_iptu: valor / 230, vagas_inclusas_area: 0, fora_da_curva: false, planta_id: "pl1", predio_id: ID,
  unidade: { complemento: unidade }, predio: { logradouro: "RUA CAMBURIU", numero: 651, ano_construcao: 2012, bairro_id: 6 },
});
const vendas = [venda(mesesAtras(2), 1_750_000), venda(mesesAtras(8), 1_720_000), venda(mesesAtras(14), 1_650_000), venda(mesesAtras(20), 1_700_000), venda(mesesAtras(30), 1_600_000)];
const cobertura = [{ bairro_nome: "Alto da Lapa", vendas_24m: 919, pct_cobertura: 2.3, calculado_em: hoje.toISOString() }, { bairro_nome: "Perdizes", vendas_24m: 3135, pct_cobertura: 3.4, calculado_em: hoje.toISOString() }];
const tabelas = {
  m2_execucoes_ingestao: execucoes, m2_predios: [predio], m2_plantas: [planta], m2_vendas_consolidadas: vendas,
  m2_unidades: [{ complemento: "AP 94 E DEP 17", planta_id: "pl1" }], m2_anuncios: [ // 11.31 (8.35): o nome vem de dois anúncios que concordam
    { nome_condominio: "Edifício 360º", planta_id: "pl1", preco_pedido: null, area_privativa: 133, predio: { bairro_id: 6 } },
    { nome_condominio: "Edifício 360º", planta_id: "pl1", preco_pedido: null, area_privativa: 133, predio: { bairro_id: 6 } },
  ],
  m2_ipca: [],
};

describe("8.21: avaliar_apartamento", () => {
  it("está na lista de ferramentas, com título e descrição sem ordens ao modelo", () => {
    expect(TITULOS.avaliar_apartamento).toBe("Avaliar apartamento");
    expect(DESCRICOES.avaliar_apartamento).not.toMatch(ORDEM);
    expect(ESQUEMAS.avaliar_apartamento.safeParse({ predio_id: ID, preco_pedido: -1 }).success).toBe(false);
    expect(ESQUEMAS.avaliar_apartamento.safeParse({ predio_id: ID, unidade: "94", preco_pedido: 2_000_000 }).success).toBe(true);
  });

  it("avalia pela mesma planta, com faixa, confiança, liquidez, história e resumo para WhatsApp", async () => {
    resetHealthCache();
    const r = await runTool(banco(tabelas, cobertura), "avaliar_apartamento", { predio_id: ID, unidade: "94", preco_pedido: 2_000_000 });
    expect(r.planta).toMatchObject({ area_privativa: 133, selo: "calibrada", origem: "unidade" });
    expect(r.avaliacao).toMatchObject({ nivel: "mesma_planta", n_vendas: 5, confianca: "alta", posicao_pedido: "acima_da_faixa" });
    expect((r.avaliacao as { preco_provavel: number }).preco_provavel).toBe(1_700_000);
    expect(r.liquidez).toMatchObject({ vendas_12m_predio: 2, posicao_bairro: "2º de 2 bairros" });
    expect((r.historia as { texto: string }).texto).toMatch(/Edifício 360º/);
    expect(String(r.resumo_whatsapp)).toMatch(/R\$ 1\.700\.000/);
    expect(r.aviso).toMatch(/não é laudo/i);
    expect(m2WithoutSeal(r)).toEqual([]);
    expect(JSON.stringify(r)).not.toMatch(ORDEM);
  });

  it("unidade e área juntas: vale a planta da unidade, com a área e o selo dela (verificação do 8.21)", async () => {
    resetHealthCache();
    const r = await runTool(banco(tabelas, cobertura), "avaliar_apartamento", { predio_id: ID, unidade: "94", area_privativa: 90 });
    expect(r.planta).toMatchObject({ area_privativa: 133, selo: "calibrada", origem: "unidade" });
    expect(r.avaliacao).toMatchObject({ area_privativa: 133, selo_area: "calibrada" });
  });

  it("prédio inexistente e prédio sem vendas suficientes: mensagens da seção 15", async () => {
    resetHealthCache();
    const semPredio = await runTool(banco({ ...tabelas, m2_predios: [] }), "avaliar_apartamento", { predio_id: ID });
    expect(semPredio.mensagem).toBe(MENSAGENS_MCP.predioNaoEncontrado);
    const semVendas = await runTool(banco({ ...tabelas, m2_vendas_consolidadas: vendas.slice(0, 1) }, cobertura), "avaliar_apartamento", { predio_id: ID });
    expect(semVendas.mensagem).toBe(MENSAGENS_MCP.semVendasParaAvaliar);
    expect(semVendas).toHaveProperty("historia");
  });
});

describe("8.21: campos novos nas ferramentas existentes", () => {
  it("vendas_predio: valor corrigido pelo IPCA em cada venda e mediana corrigida", async () => {
    resetHealthCache();
    const ipca = [{ mes: `${mesesAtras(30).slice(0, 7)}-01`, indice: 100 }, { mes: `${mesesAtras(2).slice(0, 7)}-01`, indice: 110 }];
    const r = await runTool(banco({ ...tabelas, m2_ipca: ipca }), "vendas_predio", { predio_id: ID, meses: 36 });
    const antiga = (r.vendas as { data: string; valor_corrigido: number }[]).find((v) => v.data === mesesAtras(30))!;
    expect(antiga.valor_corrigido).toBe(1_760_000);
    expect(r.ipca_referencia).toBe(mesesAtras(2).slice(0, 7));
    expect(r.mediana).toHaveProperty("mediana_m2_corrigido");
    expect(m2WithoutSeal(r)).toEqual([]);
  });

  it("comparaveis: valor corrigido em cada venda, mediana corrigida e mês do IPCA", async () => {
    resetHealthCache();
    const outro = vendas.map((v) => ({ ...v, predio_id: "outro" }));
    const r = await runTool(banco({ ...tabelas, m2_vendas_consolidadas: outro }), "comparaveis", { predio_id: ID, meses: 36, limite: 10 });
    expect((r.vendas as unknown[]).length).toBeGreaterThan(0);
    expect((r.vendas as Record<string, unknown>[])[0]).toHaveProperty("valor_corrigido");
    expect(r.mediana).toHaveProperty("mediana_m2_corrigido");
    expect(r).toHaveProperty("ipca_referencia");
    expect(m2WithoutSeal(r)).toEqual([]);
  });

  it("ficha_predio: história e liquidez do prédio", async () => {
    resetHealthCache();
    const r = await runTool(banco(tabelas, cobertura), "ficha_predio", { predio_id: ID });
    expect(r.historia).toMatchObject({ nome: "Edifício 360º", vendas_registradas: 5 });
    expect(r.liquidez).toMatchObject({ vendas_12m_predio: 2 });
  });
});
