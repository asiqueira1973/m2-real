// Épico 8.21 (regra 11.25): avaliação do apartamento, IPCA, liquidez, pedido x fechado, história do prédio
// e resumo para WhatsApp. Funções puras, sem banco.
import { describe, expect, it } from "vitest";
import {
  appraise, askingMargin, buildingStory, chooseLevel, findUnitPlant, inflationFactor, ipcaReference, liquidity, pickPlant,
  whatsappSummary, withInflation, type VendaAval,
} from "./avaliacao";
import { m2WithoutSeal, type VendaMcp } from "./calculos";

/** Verbos no imperativo e ordens ao modelo que o diretório de conectores reprova (o mesmo de diretorio.test.ts). */
const ORDEM = /\b(chame|chamar|use|usar|sempre|nunca|informe|evite|comece|responda|não trate|não diga|não chame)\b/i;

const IPCA = [
  { mes: "2024-01-01", indice: 100 },
  { mes: "2024-02-01", indice: 101 },
  { mes: "2025-01-01", indice: 110 },
];

const venda = (p: Partial<VendaAval> = {}): VendaAval => ({
  data: "2025-06-01", unidade: "AP 1", valor_total: 1_000_000, valor_apartamento: 1_000_000, valor_vagas: 0, area_privativa: 100,
  selo_area: "calibrada", m2_privativo: 10_000, m2_iptu: 7_000, vagas_inclusas_area: null, fora_da_curva: false,
  planta_id: "pl1", valor_corrigido: 1_000_000, m2_privativo_corrigido: 10_000, ...p,
});
const m2s = (...valores: number[]) => valores.map((m) => venda({ m2_privativo: m, m2_privativo_corrigido: m }));

describe("11.25: correção pelo IPCA", () => {
  it("fator = índice do último mês ÷ índice do mês da venda; 1 sem índice do mês ou sem série", () => {
    expect(inflationFactor(IPCA, "2024-01-20")).toBeCloseTo(1.1);
    expect(inflationFactor(IPCA, "2024-02-03")).toBeCloseTo(110 / 101);
    expect(inflationFactor(IPCA, "2025-01-31")).toBe(1);
    expect(inflationFactor(IPCA, "2025-06-01")).toBe(1); // depois do último mês publicado
    expect(inflationFactor(IPCA, "2023-12-01")).toBe(1); // antes da série
    expect(inflationFactor([], "2024-01-01")).toBe(1);
    expect(ipcaReference(IPCA)).toBe("2025-01");
    expect(ipcaReference([])).toBeNull();
  });
  it("acrescenta valor_corrigido e m2_privativo_corrigido sem mexer no valor original", () => {
    const [v] = withInflation([{ data: "2024-01-10", valor_total: 1_000_000, m2_privativo: 10_000 } as VendaMcp], IPCA);
    expect(v).toMatchObject({ valor_total: 1_000_000, valor_corrigido: 1_100_000, m2_privativo: 10_000, m2_privativo_corrigido: 11_000 });
    const [semM2] = withInflation([{ data: "2024-01-10", valor_total: 1, m2_privativo: null } as VendaMcp], IPCA);
    expect(semM2!.m2_privativo_corrigido).toBeNull();
  });
});

describe("11.25: planta da avaliação", () => {
  const plantas = [
    { id: "a", area_privativa: 60, selo: "estimada", qtd_unidades: 10, especial: false },
    { id: "b", area_privativa: 90, selo: "calibrada", qtd_unidades: 30, especial: false },
    { id: "c", area_privativa: 200, selo: "estimada", qtd_unidades: 2, especial: true },
    { id: "d", area_privativa: null, selo: "sem_dado", qtd_unidades: 50, especial: false },
  ];
  it("pela área: a planta não especial mais próxima a ±20%; sem área: a mais comum com área", () => {
    expect(pickPlant(plantas, 65)?.id).toBe("a");
    expect(pickPlant(plantas, 85)?.id).toBe("b");
    expect(pickPlant(plantas, 150)).toBeNull();
    expect(pickPlant(plantas, null)?.id).toBe("b");
  });
  it("pela unidade: o primeiro número do complemento do IPTU", () => {
    const unidades = [{ complemento: "AP 52 E DEP 9", planta_id: "a" }, { complemento: "APTO.152", planta_id: "b" }, { complemento: null, planta_id: "c" }];
    expect(findUnitPlant(unidades, "52")).toBe("a");
    expect(findUnitPlant(unidades, "apto 152")).toBe("b");
    expect(findUnitPlant(unidades, "15")).toBeNull();
    expect(findUnitPlant(unidades, "cobertura")).toBeNull();
  });
});

describe("11.25: nível da avaliação", () => {
  it("mesma planta (≥3) → mesmo prédio com área ±20% (≥3) → comparáveis do bairro (≥5) → nada", () => {
    const planta = [venda(), venda(), venda()];
    expect(chooseLevel(planta, [], "pl1", 100)?.nivel).toBe("mesma_planta");
    const predio = [venda({ planta_id: "x", area_privativa: 110 }), venda({ planta_id: "y", area_privativa: 95 }), venda(), venda({ planta_id: "z", area_privativa: 200 })];
    expect(chooseLevel(predio, [], "pl1", 100)).toMatchObject({ nivel: "mesmo_predio" });
    expect(chooseLevel(predio, [], "pl1", 100)!.vendas).toHaveLength(3);
    expect(chooseLevel([venda()], [venda(), venda(), venda(), venda(), venda()], "pl1", 100)?.nivel).toBe("comparaveis_bairro");
    expect(chooseLevel([venda()], [venda(), venda()], "pl1", 100)).toBeNull();
  });
  it("só entram vendas da mediana (11.17): sem fora da curva, sem selo sem_dado, com m²", () => {
    const r = chooseLevel([venda(), venda(), venda({ fora_da_curva: true }), venda({ selo_area: "sem_dado" }), venda({ m2_privativo: null, m2_privativo_corrigido: null })], [], "pl1", 100);
    expect(r).toBeNull();
  });
});

describe("11.25: preço provável, faixa e confiança", () => {
  it("mediana × área, faixa p25–p75, arredondados ao milhar, com selo e área (princípio 1)", () => {
    const r = appraise({ vendas: m2s(10_000, 11_000, 12_000, 13_000, 14_000), nivel: "mesma_planta", area: 100, seloPlanta: "calibrada", precoPedido: null, margem: null });
    expect(r).toMatchObject({ preco_provavel: 1_200_000, faixa_min: 1_100_000, faixa_max: 1_300_000, m2_privativo: 12_000, area_privativa: 100, selo_area: "calibrada", n_vendas: 5 });
    expect(m2WithoutSeal(r)).toEqual([]);
  });
  it("alta: mesma planta, n ≥ 5, área calibrada/confirmada e variação ≤ 15%", () => {
    const apertada = m2s(10_000, 10_200, 10_400, 10_600, 10_800);
    expect(appraise({ vendas: apertada, nivel: "mesma_planta", area: 100, seloPlanta: "calibrada", precoPedido: null, margem: null }).confianca).toBe("alta");
    expect(appraise({ vendas: apertada, nivel: "mesma_planta", area: 100, seloPlanta: "estimada", precoPedido: null, margem: null }).confianca).toBe("media");
    expect(appraise({ vendas: apertada, nivel: "mesmo_predio", area: 100, seloPlanta: "calibrada", precoPedido: null, margem: null }).confianca).toBe("media");
    expect(appraise({ vendas: m2s(10_000, 10_500, 11_000), nivel: "mesma_planta", area: 100, seloPlanta: "calibrada", precoPedido: null, margem: null }).confianca).toBe("media");
  });
  it("baixa: variação acima de 30% fora da mesma planta, ou poucas vendas", () => {
    const larga = m2s(6_000, 8_000, 12_000, 14_000, 16_000);
    const r = appraise({ vendas: larga, nivel: "comparaveis_bairro", area: 100, seloPlanta: "estimada", precoPedido: null, margem: null });
    expect(r.confianca).toBe("baixa");
    expect(r.motivo_confianca).toMatch(/vendas/);
  });
  it("preço pedido: diferença em % e posição em relação à faixa", () => {
    const base = { vendas: m2s(10_000, 11_000, 12_000, 13_000, 14_000), nivel: "mesma_planta" as const, area: 100, seloPlanta: "calibrada", margem: null };
    expect(appraise({ ...base, precoPedido: 1_500_000 })).toMatchObject({ preco_pedido: 1_500_000, diferenca_pedido_pct: 25, posicao_pedido: "acima_da_faixa" });
    expect(appraise({ ...base, precoPedido: 1_250_000 }).posicao_pedido).toBe("dentro_da_faixa");
    expect(appraise({ ...base, precoPedido: 1_000_000 })).toMatchObject({ diferenca_pedido_pct: -16.7, posicao_pedido: "abaixo_da_faixa" });
    expect(appraise({ ...base, precoPedido: null })).not.toHaveProperty("preco_pedido");
  });
  it("preço de anúncio sugerido só com margem observada", () => {
    const base = { vendas: m2s(12_000, 12_000, 12_000), nivel: "mesma_planta" as const, area: 100, seloPlanta: "calibrada", precoPedido: null };
    expect(appraise({ ...base, margem: 0.1 })).toMatchObject({ margem_negociacao_pct: 10, preco_anuncio_sugerido: 1_320_000 });
    expect(appraise({ ...base, margem: null })).toMatchObject({ margem_negociacao_pct: null, preco_anuncio_sugerido: null });
  });
});

describe("11.25: margem entre o pedido nos anúncios e o fechado no ITBI", () => {
  it("mediana de pedido ÷ fechado − 1, só com a amostra mínima", () => {
    const pares = [{ pedido_m2: 11_000, fechado_m2: 10_000 }, { pedido_m2: 12_000, fechado_m2: 10_000 }, { pedido_m2: 10_500, fechado_m2: 10_000 }];
    expect(askingMargin(pares, 3)).toBeCloseTo(0.1);
    expect(askingMargin(pares, 4)).toBeNull();
    expect(askingMargin([], 0)).toBeNull();
  });
});

describe("11.25: liquidez", () => {
  const cobertura = [
    { bairro_nome: "Perdizes", vendas_24m: 2400 }, { bairro_nome: "Alto da Lapa", vendas_24m: 960 }, { bairro_nome: "Moema", vendas_24m: 1200 },
  ];
  it("vendas do prédio em 12 meses, giro sobre as unidades e posição do bairro pelas vendas por mês", () => {
    expect(liquidity({ vendas12m: 6, unidades: 60, cobertura, bairro: "Alto da Lapa" })).toEqual({
      vendas_12m_predio: 6, giro_anual_pct: 10, vendas_mes_bairro: 40, posicao_bairro: "3º de 3 bairros",
    });
    expect(liquidity({ vendas12m: 0, unidades: null, cobertura, bairro: "Perdizes" })).toMatchObject({ giro_anual_pct: null, vendas_mes_bairro: 100, posicao_bairro: "1º de 3 bairros" });
    expect(liquidity({ vendas12m: 1, unidades: 10, cobertura: [], bairro: "Perdizes" })).toMatchObject({ vendas_mes_bairro: null, posicao_bairro: null });
  });
});

describe("história do prédio (pedido do usuário: contar a história dos prédios)", () => {
  const agora = new Date("2026-12-11T12:00:00Z");
  const predio = { nome: "Edifício 360º", endereco: "RUA CAMBURIU, 651", bairro: "Alto da Lapa", ano_construcao: 2012, qtd_pavimentos: 21, total_unidades: 62 };
  const vendas = [
    venda({ data: "2021-03-18", valor_total: 1_465_000, m2_privativo: 11_000, m2_privativo_corrigido: 13_000, unidade: "AP 94" }),
    venda({ data: "2021-07-05", valor_total: 1_450_000, m2_privativo: 11_000, m2_privativo_corrigido: 13_000 }),
    venda({ data: "2021-09-10", valor_total: 1_460_000, m2_privativo: 11_000, m2_privativo_corrigido: 13_000 }),
    venda({ data: "2022-12-15", valor_total: 5_750_000, m2_privativo: 14_200, m2_privativo_corrigido: 15_000, unidade: "AP 212" }),
    venda({ data: "2026-01-10", valor_total: 1_700_000, m2_privativo: 13_200, m2_privativo_corrigido: 13_300 }),
    venda({ data: "2026-03-16", valor_total: 2_800_000, m2_privativo: 13_200, m2_privativo_corrigido: 13_200 }),
    venda({ data: "2026-05-01", valor_total: 1_750_000, m2_privativo: 13_200, m2_privativo_corrigido: 13_200 }),
  ];
  it("fatos: idade, vendas, primeira e última, maior venda e valorização nominal e real", () => {
    const h = buildingStory(predio, vendas, agora);
    expect(h).toMatchObject({
      nome: "Edifício 360º", idade_anos: 14, vendas_registradas: 7, primeira_venda: "2021-03-18", ultima_venda: "2026-05-01",
      maior_venda: { data: "2022-12-15", valor_total: 5_750_000, unidade: "AP 212" },
      valorizacao: { de: 2021, m2_inicio: 11_000, m2_recente: 13_200, nominal_pct: 20, acima_da_inflacao_pct: 1.5 },
    });
  });
  it("texto corrido, em português, com os fatos e sem ordens ao modelo", () => {
    const { texto } = buildingStory(predio, vendas, agora);
    expect(texto).toMatch(/Edifício 360º/);
    expect(texto).toMatch(/2012/);
    expect(texto).toMatch(/62 apartamentos/);
    expect(texto).toMatch(/7 vendas/);
    expect(texto).toMatch(/R\$ 5,75 milhões/);
    expect(texto).toMatch(/20%/);
    expect(texto).not.toMatch(ORDEM);
  });
  it("sem nome, sem ano e sem vendas suficientes para a valorização: só o que se sabe", () => {
    const h = buildingStory({ ...predio, nome: null, ano_construcao: null }, vendas.slice(0, 2), agora);
    expect(h.nome).toBeNull();
    expect(h.idade_anos).toBeNull();
    expect(h.valorizacao).toBeNull();
    expect(h.texto).toMatch(/Rua Camburiu, 651/);
    expect(buildingStory(predio, [], agora)).toMatchObject({ vendas_registradas: 0, primeira_venda: null, maior_venda: null });
  });
  // Verificação do 8.21: m² da valorização sem selo (princípio 1), ano de início e preposição do bairro.
  it("valorização: o m² de cada ponta sai com a distribuição por selo (princípio 1)", () => {
    const h = buildingStory(predio, vendas, agora);
    expect(m2WithoutSeal(h)).toEqual([]);
    expect(h.valorizacao).toMatchObject({ distribuicao_selos: { calibrada: 6 } });
    expect(m2WithoutSeal({ valorizacao: { m2_inicio: 1 } })).toEqual(["$.valorizacao.m2_inicio"]);
    expect(m2WithoutSeal({ m2_privativo_corrigido: 1 })).toEqual(["$.m2_privativo_corrigido"]);
  });
  it("valorização começa no 1º ano com 3+ vendas (um ano anterior com 1 venda não a anula)", () => {
    const h = buildingStory(predio, [venda({ data: "2020-05-05", valor_total: 1_000_000, m2_privativo: 9_000, m2_privativo_corrigido: 12_000 }), ...vendas], agora);
    expect(h.valorizacao).toMatchObject({ de: 2021, m2_inicio: 11_000 });
  });
  it("preposição certa para cada bairro (em Perdizes, na Pompeia, nos Jardins, no Alto da Lapa)", () => {
    const texto = (bairro: string) => buildingStory({ ...predio, bairro }, vendas, agora).texto;
    expect(texto("Perdizes")).toMatch(/, em Perdizes\./);
    expect(texto("Pompeia")).toMatch(/, na Pompeia\./);
    expect(texto("Vila Madalena")).toMatch(/, na Vila Madalena\./);
    expect(texto("Jardins")).toMatch(/, nos Jardins\./);
    expect(texto("Alto da Lapa")).toMatch(/, no Alto da Lapa\./);
    expect(texto("Moema")).not.toMatch(/no Moema/);
  });
});

describe("11.25: resumo para WhatsApp", () => {
  const avaliacao = appraise({ vendas: m2s(10_000, 11_000, 12_000, 13_000, 14_000), nivel: "mesma_planta", area: 100, seloPlanta: "calibrada", precoPedido: 1_500_000, margem: null });
  it("linhas curtas em texto simples: prédio, preço e faixa, m² com selo, base, pedido e o aviso", () => {
    const t = whatsappSummary({ nome: "Edifício 360º", endereco: "RUA CAMBURIU, 651", bairro: "Alto da Lapa", avaliacao, nivel: "mesma_planta" });
    const linhas = t.split("\n");
    expect(linhas.length).toBeGreaterThanOrEqual(5);
    expect(linhas.length).toBeLessThanOrEqual(8);
    expect(t).toMatch(/Edifício 360º/);
    expect(t).toMatch(/R\$ 1\.200\.000/);
    expect(t).toMatch(/R\$ 1\.100\.000 a R\$ 1\.300\.000/);
    expect(t).toMatch(/Calibrada/);
    expect(t).toMatch(/25% acima/);
    expect(t).toMatch(/não é laudo/i);
    expect(t).toMatch(/fechouporquanto\.com\.br/);
    expect(t).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(t).not.toMatch(ORDEM);
  });

  // Bug (11/12/2026): "(área Indicativa)" saía com o nome do selo em maiúscula no meio da frase,
  // diferente de "(área informada)". O selo vira rótulo próprio; a área informada fica como frase.
  it("selo da área como rótulo; área informada pelo usuário como frase", () => {
    const comSelo = whatsappSummary({ nome: null, endereco: "RUA CAMBURIU, 651", bairro: "Alto da Lapa", avaliacao, nivel: "mesma_planta" });
    expect(comSelo).toMatch(/\(selo da área: Calibrada\)/);
    expect(comSelo).not.toMatch(/\(área Calibrada\)/);
    const informada = appraise({ vendas: m2s(10_000, 11_000, 12_000), nivel: "mesma_planta", area: 100, seloPlanta: "informada", precoPedido: null, margem: null });
    const t = whatsappSummary({ nome: null, endereco: "RUA CAMBURIU, 651", bairro: "Alto da Lapa", avaliacao: informada, nivel: "mesma_planta" });
    expect(t).toMatch(/\(área informada\)/);
  });

  it("motivo da confiança no mesmo padrão", () => {
    expect(avaliacao.motivo_confianca).toMatch(/selo da área privativa: Calibrada\.$/);
    const informada = appraise({ vendas: m2s(10_000, 11_000, 12_000), nivel: "mesma_planta", area: 100, seloPlanta: "informada", precoPedido: null, margem: null });
    expect(informada.motivo_confianca).toMatch(/área privativa informada\.$/);
  });
});
