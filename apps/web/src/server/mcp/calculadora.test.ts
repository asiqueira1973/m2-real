// Épico 8.38 (regra 11.34): busca do lugar, estimativa geral (rua e bairro), estimativa do prédio e cota da calculadora.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AVALIACAO_MIN_VENDAS_BAIRRO, CALCULADORA_VENDAS_LISTADAS, CALCULO_POR_MES_BASICO, CALCULO_POR_MES_PRO } from "@m2-real/ingestao/regras";
import type { ContextoMcp } from "./contexto";

const PREDIO = "11111111-1111-4111-8111-111111111111";
const PLANTA = "22222222-2222-4222-8222-222222222222";
const dados = { appraisalBuilding: vi.fn(), areaSales: vi.fn(), ipcaSeries: vi.fn(), searchBuilding: vi.fn(), searchStreet: vi.fn(), streetBuildings: vi.fn() };
vi.mock("./dados", () => dados);
const appraiseForCalculator = vi.fn();
vi.mock("./ferramentas", async (original) => ({ MENSAGENS_MCP: (await original<typeof import("./ferramentas")>()).MENSAGENS_MCP, appraiseForCalculator: (...a: unknown[]) => appraiseForCalculator(...a) }));
const premiumAberto = vi.fn(() => true);
vi.mock("@/server/assinatura/asaas", () => ({ premiumAberto: () => premiumAberto() }));

const { abrirCalculadora, buscarLocal, calcularVenda, CAMPOS_BUSCA, CAMPOS_CALCULO, ENTRADA_ABRIR, ENTRADA_ESTIMAR, estimarVenda, MENSAGENS_CALCULADORA, validar } = await import("./calculadora");

const ctx = {} as ContextoMcp;
const predio = {
  predio: { id: PREDIO, endereco: "ALAMEDA JAUAPERI, 185", logradouro: "ALAMEDA JAUAPERI", bairro: "Moema", ano_construcao: 2024, total_unidades: 110 },
  plantas: [
    { id: "x", area_privativa: 40, selo: "estimada", qtd_unidades: 4, especial: false, quartos: 1 },
    { id: PLANTA, area_privativa: 98, selo: "calibrada", qtd_unidades: 24, especial: false, quartos: 3 },
    { id: "y", area_privativa: null, selo: "sem_dado", qtd_unidades: 2, especial: false, quartos: null },
    { id: "z", area_privativa: 200, selo: "estimada", qtd_unidades: 1, especial: true, quartos: 4 },
  ],
};
const achado = (o = {}) => ({ predio_id: PREDIO, endereco: "ALAMEDA JAUAPERI, 185", bairro: "Moema", ano_construcao: 2024, total_unidades: 110, similaridade: 1, ...o });
const rua = (o = {}) => ({ logradouro: "ALAMEDA JAUAPERI", bairro: "Moema", bairro_slug: "moema", predios: 2, similaridade: 1, ...o });
const venda = (i: number) => ({ data: `2026-0${(i % 9) + 1}-10`, endereco: "ALAMEDA JAUAPERI, 185", valor_total: 1_000_000 + i * 10_000, area_privativa: 100, selo_area: "calibrada", m2_privativo: 10_000 + i * 100, tem_vaga_separada: false, elegivel_m2: true });
const vendas = (n: number) => Array.from({ length: n }, (_, i) => venda(i));

/** Banco falso: cota e registro com os números dados. */
function fakeDb(usados = 0, limite: number | null = CALCULO_POR_MES_BASICO, permitido = true) {
  const rpc = vi.fn(async (nome: string) => ({ data: nome === "m2_cota_calculo" ? [{ usados, limite }] : [{ permitido, usados: usados + (permitido ? 1 : 0), limite }], error: null }));
  return { db: { rpc } as never, registros: () => rpc.mock.calls.filter(([n]) => n === "m2_registra_calculo").length };
}
const calculo = (o: object) => { const v = validar(CAMPOS_CALCULO, o); if (!v.ok) throw new Error(JSON.stringify(v.erros)); return v.dados; };
const busca = (o: object) => { const v = validar(CAMPOS_BUSCA, o); if (!v.ok) throw new Error(JSON.stringify(v.erros)); return v.dados; };

beforeEach(() => {
  for (const f of Object.values(dados)) f.mockReset();
  appraiseForCalculator.mockReset();
  premiumAberto.mockReturnValue(true);
  dados.appraisalBuilding.mockResolvedValue(predio);
  dados.ipcaSeries.mockResolvedValue([]);
  dados.searchBuilding.mockResolvedValue([]);
  dados.searchStreet.mockResolvedValue([]);
  dados.streetBuildings.mockResolvedValue([{ id: PREDIO, numero: 185, ano_construcao: 2024 }, { id: "b", numero: null, ano_construcao: null }]);
});

describe("buscarLocal (11.34)", () => {
  const { db } = fakeDb();
  it("só a rua: devolve a rua, com os prédios dela para quem souber qual é", async () => {
    dados.searchStreet.mockResolvedValue([rua()]);
    const r = await buscarLocal(db, busca({ endereco: "jauaperi" }));
    expect(r.local).toMatchObject({ tipo: "rua", rotulo: "Alameda Jauaperi", detalhe: "Moema", lugar: { logradouro: "ALAMEDA JAUAPERI", bairro: "moema" }, predios: [{ predio_id: PREDIO, rotulo: "Número 185 · de 2024" }] });
    expect(r.aviso).toBeNull();
  });
  it("só o bairro: a conta é do bairro todo, sem consultar o banco", async () => {
    expect((await buscarLocal(db, busca({ bairro: "moema" }))).local).toMatchObject({ tipo: "bairro", rotulo: "Moema", lugar: { bairro: "moema" } });
    expect(dados.searchStreet).not.toHaveBeenCalled();
  });
  it("rua com número: vai direto ao prédio, com as plantas de área conhecida e o caminho de volta para a rua", async () => {
    dados.searchBuilding.mockResolvedValue([achado()]);
    const { local } = await buscarLocal(db, busca({ endereco: "Alameda Jauaperi, 185" }));
    expect(local).toMatchObject({ tipo: "predio", rotulo: "Alameda Jauaperi, 185", detalhe: "Moema · de 2024 · 110 apartamentos", rua: { logradouro: "ALAMEDA JAUAPERI", bairro: "moema" } });
    expect(local!.plantas.map((p) => [p.area_privativa, p.selo])).toEqual([[98, "Calibrada"], [40, "Estimada"]]);
  });
  it("número que não existe: usa a rua e avisa", async () => {
    dados.searchStreet.mockResolvedValue([rua()]);
    const r = await buscarLocal(db, busca({ endereco: "Alameda Jauaperi, 9999" }));
    expect(r.local?.tipo).toBe("rua");
    expect(r.aviso).toBe(MENSAGENS_CALCULADORA.numeroNaoAchado("Alameda Jauaperi"));
  });
  it("a mesma rua em dois bairros, ou nomes parecidos: a pessoa escolhe", async () => {
    dados.searchStreet.mockResolvedValue([rua(), rua({ bairro: "Campo Belo", bairro_slug: "campo-belo", predios: 1 })]);
    const r = await buscarLocal(db, busca({ endereco: "jauaperi" }));
    expect(r.local).toBeNull();
    expect(r.opcoes.map((o) => o.detalhe)).toEqual(["Moema · 2 prédios", "Campo Belo · 1 prédio"]);
    dados.searchStreet.mockResolvedValue([rua({ similaridade: 0.6 })]);
    expect((await buscarLocal(db, busca({ endereco: "jauapery" }))).opcoes).toHaveLength(1);
  });
  it("nome de prédio também serve; o bairro escolhido filtra os prédios", async () => {
    dados.searchBuilding.mockResolvedValue([achado({ similaridade: 0.9 }), achado({ predio_id: "b", bairro: "Jardins" })]);
    const r = await buscarLocal(db, busca({ endereco: "Edifício Bretagne", bairro: "moema" }));
    expect(r.opcoes.map((o) => o.lugar)).toEqual([{ predio_id: PREDIO }]);
  });
  it("nada achado e nada digitado são recusas no campo do endereço", async () => {
    await expect(buscarLocal(db, busca({ endereco: "rua inventada" }))).rejects.toMatchObject({ campo: "endereco", message: MENSAGENS_CALCULADORA.ruaNaoAchada });
    await expect(buscarLocal(db, busca({ endereco: "rua inventada", bairro: "moema" }))).rejects.toMatchObject({ message: MENSAGENS_CALCULADORA.ruaForaDoBairro("Moema") });
    await expect(buscarLocal(db, busca({}))).rejects.toMatchObject({ campo: "endereco" });
  });
});

describe("abrirCalculadora (11.34)", () => {
  it("sem nada, abre no endereço, com os bairros e a cota; não registra cálculo", async () => {
    const f = fakeDb(1);
    const r = await abrirCalculadora(f.db, "c", ENTRADA_ABRIR.parse({}), ctx, "id");
    expect(r).toMatchObject({ local: null, opcoes: [], aviso: null, cota: { usados: 1, limite: CALCULO_POR_MES_BASICO } });
    expect(r.bairros).toContainEqual({ slug: "moema", nome: "Moema" });
    expect(f.registros()).toBe(0);
  });
  it("aceita o bairro pelo nome e leva o que a pessoa já disse", async () => {
    const r = await abrirCalculadora(fakeDb().db, "c", ENTRADA_ABRIR.parse({ bairro: "Vila Madalena", area_privativa: 72.5, preco_pedido: 900000 }), ctx, "id");
    expect(r.local).toMatchObject({ tipo: "bairro", rotulo: "Vila Madalena" });
    expect(r.valores).toMatchObject({ bairro: "vila-madalena", area: "72,5", preco: "900000" });
  });
  it("bairro fora da lista ou rua não achada: abre com o aviso", async () => {
    expect((await abrirCalculadora(fakeDb().db, "c", ENTRADA_ABRIR.parse({ bairro: "Copacabana" }), ctx, "id")).aviso).toMatch(/Copacabana/);
    expect((await abrirCalculadora(fakeDb().db, "c", ENTRADA_ABRIR.parse({ endereco: "rua inventada" }), ctx, "id")).aviso).toBe(MENSAGENS_CALCULADORA.ruaNaoAchada);
  });
  it("cota esgotada não abre; no ChatGPT a mensagem não fala do Premium", async () => {
    await expect(abrirCalculadora(fakeDb(3).db, "c", ENTRADA_ABRIR.parse({}), ctx, "id")).rejects.toThrow(/Premium.*30/);
    await expect(abrirCalculadora(fakeDb(3).db, "c", ENTRADA_ABRIR.parse({}), { semVenda: true } as ContextoMcp, "id")).rejects.toThrow(/^(?!.*Premium)/);
  });
});

describe("calcularVenda (11.34)", () => {
  it("só com a rua e o tamanho: preço pela mediana da rua, vendas com endereço, e conta 1", async () => {
    dados.areaSales.mockResolvedValue(vendas(8));
    const f = fakeDb();
    const r = await calcularVenda(f.db, "c", calculo({ logradouro: "ALAMEDA JAUAPERI", bairro: "moema", area_privativa: "100", preco_pedido: "1.200.000" }), ctx);
    expect(r.resultado).toMatchObject({ nivel: "mesma_rua", n_vendas: 8, endereco: "Alameda Jauaperi", bairro: "Moema", area_privativa: 100, selo_area: "informada", preco_pedido: 1_200_000, notas: [] });
    expect(r.resultado.preco_provavel).toBeGreaterThan(r.resultado.faixa_min);
    expect(r.resultado.preco_provavel).toBeLessThan(r.resultado.faixa_max);
    expect(r.resultado.vendas).toHaveLength(CALCULADORA_VENDAS_LISTADAS);
    expect(r.resultado.vendas[0]).toMatchObject({ endereco: "Alameda Jauaperi, 185", selo_area: "Calibrada" });
    expect(r.cota.usados).toBe(1);
    expect(f.registros()).toBe(1);
  });
  // Teste do usuário em produção (02/01/2027): 4 das 5 vendas listadas eram do mesmo prédio e a tela dizia "prédios de idades e padrões diferentes".
  it("mais da metade das vendas num prédio só: diz qual; espalhadas ou em rua sem número, não", async () => {
    const em = (...enderecos: string[]) => enderecos.map((endereco, i) => ({ ...venda(i), endereco }));
    const dominante = async (v: object[]) => {
      dados.areaSales.mockResolvedValue(v);
      return (await calcularVenda(fakeDb().db, "c", calculo({ logradouro: "ALAMEDA JAUAPERI", bairro: "moema", area_privativa: 100 }), ctx)).resultado.predio_dominante;
    };
    const [a, b, c] = ["ALAMEDA JAUAPERI, 755", "ALAMEDA JAUAPERI, 887", "ALAMEDA JAUAPERI, 10"] as const;
    expect(await dominante(em(a, a, a, b, a, a, b))).toEqual({ endereco: "Alameda Jauaperi, 755", vendas: 5 });
    expect(await dominante(em(a, a, a, b, b, c))).toBeNull();
    expect(await dominante(em(...Array<string>(6).fill("ALAMEDA JAUAPERI")))).toBeNull();
  });
  it("poucas vendas na rua: usa o bairro e diz; poucas no bairro: sem preço e sem contar", async () => {
    dados.areaSales.mockImplementation(async (_db, _b, r) => vendas(r ? AVALIACAO_MIN_VENDAS_BAIRRO - 1 : 20));
    const r = await calcularVenda(fakeDb().db, "c", calculo({ logradouro: "ALAMEDA JAUAPERI", bairro: "moema", area_privativa: 100 }), ctx);
    expect(r.resultado).toMatchObject({ nivel: "mesmo_bairro", n_vendas: 20, notas: [MENSAGENS_CALCULADORA.poucasNaRua] });
    dados.areaSales.mockResolvedValue(vendas(2));
    const f = fakeDb();
    await expect(calcularVenda(f.db, "c", calculo({ bairro: "moema", area_privativa: 100 }), ctx)).rejects.toThrow(MENSAGENS_CALCULADORA.semVendas);
    expect(f.registros()).toBe(0);
  });
  it("sem prédio, a área é obrigatória; fora do intervalo é erro no campo", async () => {
    await expect(calcularVenda(fakeDb().db, "c", calculo({ bairro: "moema" }), ctx)).rejects.toMatchObject({ campo: "area_privativa" });
    const v = validar(CAMPOS_CALCULO, { bairro: "moema", area_privativa: "5" });
    expect(v.ok ? [] : v.erros.map((e) => e.campo)).toEqual(["area_privativa"]);
  });
  it("com o prédio, usa a avaliação do prédio e avisa quando o apartamento não foi achado", async () => {
    appraiseForCalculator.mockResolvedValue({
      endereco: "ALAMEDA JAUAPERI, 185", bairro: "Moema", nome: null, calibracao: { mensagem: "ainda é estimada" }, planta: { origem: "planta_mais_comum", area_privativa: 98 }, vendas_base: [],
      avaliacao: { preco_provavel: 1, faixa_min: 1, faixa_max: 1, area_privativa: 98, selo_area: "calibrada", m2_privativo: 1, nivel: "mesma_planta", n_vendas: 3, confianca: "alta", motivo_confianca: "", preco_anuncio_sugerido: null },
    });
    const r = await calcularVenda(fakeDb().db, "c", calculo({ predio_id: PREDIO, unidade: "999" }), ctx);
    expect(r.resultado.notas).toEqual([MENSAGENS_CALCULADORA.unidadeNaoAchada("999", 98)]);
    expect(r.resultado.selo_area).toBe("Calibrada");
    expect(dados.areaSales).not.toHaveBeenCalled();
  });
  it("cota: recusa antes da conta e também quando o banco recusa no registro (chamadas ao mesmo tempo)", async () => {
    dados.areaSales.mockResolvedValue(vendas(8));
    const d = calculo({ bairro: "moema", area_privativa: 100 });
    await expect(calcularVenda(fakeDb(CALCULO_POR_MES_PRO, CALCULO_POR_MES_PRO).db, "c", d, ctx)).rejects.toThrow(/30/);
    expect(dados.areaSales).not.toHaveBeenCalled();
    await expect(calcularVenda(fakeDb(2, 3, false).db, "c", d, ctx)).rejects.toThrow(/3/);
  });
});

describe("estimarVenda: a calculadora em texto (11.34)", () => {
  const estimar = (f: ReturnType<typeof fakeDb>, o: object, c = ctx) => estimarVenda(f.db, "c", ENTRADA_ESTIMAR.parse(o), c);
  it("rua, bairro e área: o mesmo preço da tela, com as notas, e conta 1", async () => {
    dados.searchStreet.mockResolvedValue([rua()]);
    dados.areaSales.mockResolvedValue(vendas(8));
    const f = fakeDb();
    const texto = await estimar(f, { endereco: "jauaperi", bairro: "Moema", area_privativa: 100 });
    const tela = (await calcularVenda(fakeDb().db, "c", calculo({ logradouro: "ALAMEDA JAUAPERI", bairro: "moema", area_privativa: "100" }), ctx)).resultado;
    expect(texto).toMatchObject({ preco_provavel: tela.preco_provavel, faixa_min: tela.faixa_min, faixa_max: tela.faixa_max, confianca: tela.confianca, vendas: tela.vendas, calculos_do_mes: { usados: 1 } });
    expect("notas" in texto && texto.notas).toEqual([expect.stringContaining("Alameda Jauaperi, 185")]);
    expect(f.registros()).toBe(1);
  });
  it("só o bairro: nota de estimativa geral; número sem prédio: avisa que usou a rua", async () => {
    dados.areaSales.mockResolvedValue(vendas(8).map((v, i) => ({ ...v, endereco: `RUA ${i}, 1${i}` })));
    expect(await estimar(fakeDb(), { bairro: "moema", area_privativa: 100 })).toMatchObject({ nivel: "mesmo_bairro", notas: [expect.stringContaining("Estimativa geral")] });
    dados.searchStreet.mockResolvedValue([rua()]);
    expect(await estimar(fakeDb(), { endereco: "Alameda Jauaperi, 9999", area_privativa: 100 })).toMatchObject({ notas: [MENSAGENS_CALCULADORA.numeroNaoAchado("Alameda Jauaperi"), expect.any(String)] });
  });
  it("mais de um lugar: devolve as opções prontas para chamar de novo, sem contar", async () => {
    dados.searchStreet.mockResolvedValue([rua(), rua({ bairro: "Campo Belo", bairro_slug: "campo-belo" })]);
    const f = fakeDb();
    expect(await estimar(f, { endereco: "jauaperi", area_privativa: 100 })).toMatchObject({
      mensagem: MENSAGENS_CALCULADORA.escolha, opcoes: [{ chamar_com: { endereco: "Alameda Jauaperi", bairro: "moema" } }, { chamar_com: { endereco: "Alameda Jauaperi", bairro: "campo-belo" } }],
    });
    dados.searchStreet.mockResolvedValue([]);
    dados.searchBuilding.mockResolvedValue([achado({ similaridade: 0.9 })]);
    expect(await estimar(f, { endereco: "Edifício Bretagne" })).toMatchObject({ opcoes: [{ chamar_com: { predio_id: PREDIO } }] });
    expect(f.registros()).toBe(0);
  });
  it("sem área, sem lugar, bairro fora da lista e cota esgotada são recusas, sem contar; no ChatGPT não fala do Premium", async () => {
    const f = fakeDb();
    await expect(estimar(f, { bairro: "moema" })).rejects.toMatchObject({ campo: "area_privativa" });
    await expect(estimar(f, { area_privativa: 100 })).rejects.toMatchObject({ campo: "endereco" });
    await expect(estimar(f, { bairro: "Copacabana", area_privativa: 100 })).rejects.toThrow(/Copacabana/);
    await expect(estimar(f, { bairro: "moema", area_privativa: 5 })).rejects.toMatchObject({ campo: "area_privativa" });
    expect(f.registros()).toBe(0);
    await expect(estimar(fakeDb(3), { bairro: "moema", area_privativa: 100 })).rejects.toThrow(/Premium/);
    await expect(estimar(fakeDb(3), { bairro: "moema", area_privativa: 100 }, { semVenda: true } as ContextoMcp)).rejects.toThrow(/^(?!.*Premium)/);
  });
});
