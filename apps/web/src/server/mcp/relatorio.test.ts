// Épico 8.26 (regra 11.29): validação, formulário, foto dos dados, cota e código do relatório.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RELATORIO_CODIGO_TAMANHO, RELATORIO_POR_MES_BASICO, RELATORIO_VENDAS_LISTADAS, RELATORIO_VENDAS_TOLERANCIA_AREA } from "@m2-real/ingestao/regras";

const PREDIO = "11111111-1111-4111-8111-111111111111";
const PLANTA = "22222222-2222-4222-8222-222222222222";
const OUTRA = "33333333-3333-4333-8333-333333333333";
const runTool = vi.fn();
const appraisalBuilding = vi.fn();
vi.mock("./ferramentas", () => ({ runTool: (...a: unknown[]) => runTool(...a) }));
vi.mock("./dados", () => ({ appraisalBuilding: (...a: unknown[]) => appraisalBuilding(...a) }));

const { CAPITULOS_RELATORIO, MENSAGENS_RELATORIO, codigoDaPrevia, fotoDosDados, previaRelatorio, gerarRelatorio, montarFormularioRelatorio, novoCodigo, validarRelatorio, apagarRelatorio } = await import("./relatorio");

const predio = {
  predio: { id: PREDIO, endereco: "Alameda Jauaperi, 185", bairro: "Moema", ano_construcao: 1998, qtd_pavimentos: 12, total_unidades: 48, logradouro: "Alameda Jauaperi", bairro_id: 1 },
  plantas: [
    { id: PLANTA, area_privativa: 98, selo: "calibrada", qtd_unidades: 24, especial: false, quartos: 3 },
    { id: OUTRA, area_privativa: null, selo: "sem_dado", qtd_unidades: 2, especial: false, quartos: null },
  ],
};
const corretor = { nome: "  Ana   Souza ", creci: "12345-j", creci_uf: "sp", telefone: "+55 (11) 98765-4321" };
const base = { predio_id: PREDIO, publico: "comprador", ...corretor };

type Rpc = Record<string, unknown>;
function fakeDb(rpcs: Rpc, perfil: unknown = null) {
  const rpc = vi.fn(async (nome: string, _args?: unknown) => ({ data: rpcs[nome] ?? null, error: null }));
  const consulta = { eq: () => consulta, maybeSingle: async () => ({ data: perfil, error: null }) };
  return { db: { rpc, from: () => ({ select: () => consulta }) } as never, rpc };
}

beforeEach(() => {
  runTool.mockReset();
  appraisalBuilding.mockReset().mockResolvedValue(predio);
});

describe("validarRelatorio (11.29)", () => {
  it("normaliza nome, CRECI, UF, telefone (tira o 55) e preço em reais", () => {
    const v = validarRelatorio({ ...base, preco_pedido: "R$ 1.500.000,00", unidade: " 94 ", preparado_para: "" });
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(v.dados).toMatchObject({ nome: "Ana Souza", creci: "12345-J", creci_uf: "SP", telefone: "11987654321", preco_pedido: 1500000, unidade: "94" });
    // Sem a pergunta (Premium aberto), a lista de espera fica como estava: o campo não vira "false".
    expect(v.dados.quer_premium).toBeUndefined();
    expect(v.dados.preparado_para).toBeUndefined();
  });
  it("quem assina é opcional: relatório para a própria pessoa, sem nome, CRECI nem telefone", () => {
    const v = validarRelatorio({ ...base, nome: "", creci: " ", creci_uf: "", telefone: "" });
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(v.dados.nome).toBeUndefined();
    expect(v.dados.creci).toBeUndefined();
    expect(v.dados.creci_uf).toBeUndefined();
    expect(v.dados.telefone).toBeUndefined();
  });
  it("nome sem CRECI vale (\"Preparado por\"); a UF sem CRECI é descartada", () => {
    const v = validarRelatorio({ ...base, creci: undefined, creci_uf: "RJ", telefone: undefined });
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(v.dados).toMatchObject({ nome: "Ana Souza" });
    expect(v.dados.creci_uf).toBeUndefined();
  });
  it("CRECI sem nome é recusado (não diz de quem é) e CRECI sem UF fica SP", () => {
    const v = validarRelatorio({ ...base, nome: "" });
    expect(v.ok).toBe(false);
    if (v.ok) return;
    expect(v.erros.map((e) => e.campo)).toEqual(["nome"]);
    const w = validarRelatorio({ ...base, creci_uf: "" });
    expect(w.ok && w.dados.creci_uf).toBe("SP");
  });
  it("erro por campo, com a mensagem e sem repetir o valor digitado", () => {
    const v = validarRelatorio({ ...base, creci: "abc", telefone: "123", publico: "x", preco_pedido: "muito" });
    expect(v.ok).toBe(false);
    if (v.ok) return;
    expect(v.erros.map((e) => e.campo).sort()).toEqual(["creci", "preco_pedido", "publico", "telefone"]);
    expect(JSON.stringify(v.erros)).not.toMatch(/abc|muito/);
  });
});

describe("montarFormularioRelatorio (8.26)", () => {
  it("lista só plantas com área, preenche o perfil guardado, leva o prédio em fixos e avisa a cota", async () => {
    const { db } = fakeDb({ m2_cota_relatorio: [{ usados: 1, limite: 3 }] }, { nome: "Ana Souza", creci: "12345-J", creci_uf: "SP", telefone: "11987654321", quer_premium_em: "2026-12-19T10:00:00Z" });
    const f = await montarFormularioRelatorio(db, "c1", { predio_id: PREDIO, preco_pedido: 1500000.4 }, "f1");
    const planta = f.campos.find((c) => c.nome === "planta_id") as { opcoes: { valor: string; dica?: string }[] };
    expect(planta.opcoes).toEqual([expect.objectContaining({ valor: PLANTA, dica: "Calibrada" })]);
    expect(f.valores).toMatchObject({ nome: "Ana Souza", creci: "12345-J", quer_premium: true, publico: "comprador", preco_pedido: "1500000" });
    expect(f.fixos).toEqual({ predio_id: PREDIO });
    expect(f.avisos).toEqual(["Alameda Jauaperi, 185 · Moema", "Você ainda pode gerar 2 relatórios este mês."]);
  });
  it("o endereço do aviso vem em caixa de título, como na página", async () => {
    appraisalBuilding.mockResolvedValue({ ...predio, predio: { ...predio.predio, endereco: "ALAMEDA JAUAPERI, 185" } });
    const { db } = fakeDb({ m2_cota_relatorio: [{ usados: 0, limite: null }] });
    const f = await montarFormularioRelatorio(db, "c1", { predio_id: PREDIO }, "f1");
    expect(f.avisos?.[0]).toBe("Alameda Jauaperi, 185 · Moema");
  });
  it("cota esgotada: nem abre o formulário", async () => {
    const { db } = fakeDb({ m2_cota_relatorio: [{ usados: 3, limite: 3 }] });
    await expect(montarFormularioRelatorio(db, "c1", { predio_id: PREDIO }, "f1")).rejects.toThrow(/3 relatórios deste mês/);
  });
});

const avaliacao = { predio_id: PREDIO, endereco: "Alameda Jauaperi, 185", nome: "Edifício Teste", avaliacao: { preco_provavel: 1400000 }, vendas_base: [{}], resumo_whatsapp: "x", calibracao: { y: 1 } };
const venda = (data: string, planta: string | null, fora = false, area: number | null = 98) => ({ data, unidade: "1", valor_total: 1, area_privativa: area, selo_area: "calibrada", m2_privativo: 1, planta_id: planta, fora_da_curva: fora });

describe("fotoDosDados (11.29)", () => {
  it("usa a área da planta escolhida, tira o resumo e a fila, põe a mesma planta primeiro e corta em RELATORIO_VENDAS_LISTADAS", async () => {
    const vendas = [venda("2026-01-01", OUTRA), venda("2025-01-01", PLANTA), venda("2026-06-01", PLANTA, true), ...Array.from({ length: 12 }, (_, i) => venda(`2024-0${(i % 9) + 1}-01`, OUTRA))];
    runTool.mockImplementation(async (_db: unknown, nome: string) => (nome === "avaliar_apartamento" ? avaliacao : { vendas, mediana: { mediana_m2_privativo: 1 } }));
    const v = validarRelatorio({ ...base, planta_id: PLANTA });
    if (!v.ok) throw new Error("inválido");
    const d = await fotoDosDados({} as never, v.dados, { tokenId: "t" }, new Date("2026-12-19T12:00:00Z"));
    expect(runTool.mock.calls[0]![2]).toMatchObject({ predio_id: PREDIO, area_privativa: 98 });
    expect(d.avaliacao).not.toHaveProperty("resumo_whatsapp");
    expect(d.avaliacao).not.toHaveProperty("calibracao");
    expect(d.imovel).toMatchObject({ endereco: "Alameda Jauaperi, 185", nome: "Edifício Teste", ano_construcao: 1998 });
    const lista = (d.vendas_predio as { lista: { data: string; mesma_planta: boolean; selo_area: string }[]; total: number }).lista;
    expect(lista).toHaveLength(RELATORIO_VENDAS_LISTADAS);
    expect(lista[0]).toMatchObject({ data: "2025-01-01", mesma_planta: true, selo_area: "Calibrada" });
    expect((d.vendas_predio as { total: number }).total).toBe(14);
  });
  it("lista só as vendas de tamanho parecido com o avaliado e conta as outras (RELATORIO_VENDAS_TOLERANCIA_AREA)", async () => {
    const t = RELATORIO_VENDAS_TOLERANCIA_AREA;
    const vendas = [venda("2026-05-01", PLANTA, false, 153), venda("2026-04-01", OUTRA, false, 24.53), venda("2026-03-01", OUTRA, false, 153 * (1 + t)), venda("2026-02-01", OUTRA, false, 153 * (1 + t) + 1), venda("2026-01-01", OUTRA, false, null)];
    runTool.mockImplementation(async (_db: unknown, nome: string) => (nome === "avaliar_apartamento" ? { ...avaliacao, avaliacao: { preco_provavel: 1, area_privativa: 153 } } : { vendas }));
    const v = validarRelatorio(base);
    if (!v.ok) throw new Error("inválido");
    const d = await fotoDosDados({} as never, v.dados, { tokenId: "t" });
    const vp = d.vendas_predio as { lista: { data: string }[]; total: number; outros_tamanhos: number; area_de: number; area_ate: number };
    expect(vp.lista.map((x) => x.data)).toEqual(["2026-05-01", "2026-03-01"]);
    expect(vp).toMatchObject({ total: 2, outros_tamanhos: 3, area_de: Math.round(153 * (1 - t)), area_ate: Math.round(153 * (1 + t)) });
  });
  it("capítulos: todos por padrão; desmarcado não entra na foto nem fica escondido na história", async () => {
    const extras = {
      historia: { texto: "O prédio tem 12 andares. Censo: 500 moradores. Escolas: 3. Ocorrências: 10 roubos." },
      liquidez: { vendas_12m_predio: 2 }, entorno: { texto: "Censo: 500 moradores." }, vizinhanca: { texto: "Escolas: 3." }, ocorrencias: { texto: "Ocorrências: 10 roubos." },
    };
    runTool.mockImplementation(async (_db: unknown, nome: string) => (nome === "avaliar_apartamento" ? { ...avaliacao, ...extras } : { vendas: [venda("2026-01-01", PLANTA)] }));
    const todos = validarRelatorio(base);
    if (!todos.ok) throw new Error("inválido");
    expect(Object.keys(CAPITULOS_RELATORIO).every((c) => todos.dados[c as keyof typeof todos.dados] === true)).toBe(true);
    const cheio = await fotoDosDados({} as never, todos.dados, { tokenId: "t" });
    expect(cheio.avaliacao).toMatchObject({ historia: { texto: "O prédio tem 12 andares." }, entorno: extras.entorno, vizinhanca: extras.vizinhanca, ocorrencias: extras.ocorrencias, liquidez: extras.liquidez });
    const sem = validarRelatorio({ ...base, incluir_ocorrencias: false, incluir_vendas: false, incluir_moradores: false });
    if (!sem.ok) throw new Error("inválido");
    const enxuto = await fotoDosDados({} as never, sem.dados, { tokenId: "t" });
    expect(enxuto.avaliacao).not.toHaveProperty("ocorrencias");
    expect(enxuto.avaliacao).not.toHaveProperty("entorno");
    expect(enxuto.avaliacao).toHaveProperty("vizinhanca");
    expect(JSON.stringify(enxuto)).not.toContain("roubos");
    expect(enxuto.vendas_predio).toBeNull();
    const semPredio = validarRelatorio({ ...base, incluir_predio: false });
    if (!semPredio.ok) throw new Error("inválido");
    const d = await fotoDosDados({} as never, semPredio.dados, { tokenId: "t" });
    expect(d.avaliacao).not.toHaveProperty("historia");
    expect(d.avaliacao).not.toHaveProperty("liquidez");
  });
  it("formulário traz um marcar por capítulo, todos marcados; a prévia diz o que vai e o que fica fora", async () => {
    const { db } = fakeDb({ m2_cota_relatorio: [{ usados: 0, limite: null }] });
    const f = await montarFormularioRelatorio(db, "c1", { predio_id: PREDIO }, "f1");
    for (const c of Object.keys(CAPITULOS_RELATORIO)) {
      expect(f.campos.find((x) => x.nome === c)?.tipo).toBe("marcar");
      expect(f.valores[c]).toBe(true);
    }
    const v = validarRelatorio({ ...base, incluir_ocorrencias: false });
    if (!v.ok) throw new Error("inválido");
    const p = previaRelatorio(v.dados);
    expect(p.capitulos[0]).toBe("Quanto vale");
    expect(p.fora).toEqual([CAPITULOS_RELATORIO.incluir_ocorrencias]);
  });
  it("sem avaliação possível: erro para a pessoa, sem gravar", async () => {
    runTool.mockResolvedValue({ mensagem: "sem vendas" });
    const v = validarRelatorio(base);
    if (!v.ok) throw new Error("inválido");
    await expect(fotoDosDados({} as never, v.dados, { tokenId: "t" })).rejects.toThrow(/não contou na cota/);
  });
});

describe("gerarRelatorio e apagarRelatorio (11.29)", () => {
  it("grava com código de 22 caracteres, guarda o corretor depois e devolve link e texto para WhatsApp", async () => {
    runTool.mockImplementation(async (_db: unknown, nome: string) => (nome === "avaliar_apartamento" ? avaliacao : { vendas: [] }));
    const { db, rpc } = fakeDb({ m2_cria_relatorio: [{ permitido: true, usados: 2, limite: 3 }] });
    const v = validarRelatorio({ ...base, preparado_para: "Bia" });
    if (!v.ok) throw new Error("inválido");
    const r = await gerarRelatorio(db, "c1", v.dados, { tokenId: "t" });
    // Grava o relatório (com a cota) e só depois guarda o perfil do corretor.
    expect(rpc.mock.calls.map((c) => c[0])).toEqual(["m2_cria_relatorio", "m2_salva_corretor"]);
    const args = rpc.mock.calls[0]![1] as Record<string, unknown>;
    expect(args).toMatchObject({ p_cliente_id: "c1", p_limite_basico: RELATORIO_POR_MES_BASICO, p_corretor: { nome: "Ana Souza", creci: "12345-J", creci_uf: "SP", telefone: "11987654321" } });
    expect(String(args.p_codigo)).toHaveLength(RELATORIO_CODIGO_TAMANHO);
    expect(r.link?.url).toMatch(new RegExp(`/r/${args.p_codigo}$`));
    expect(r.resumo).toBe("Relatório de Alameda Jauaperi, 185 pronto (2 de 3 deste mês).");
    expect(r.texto_whatsapp).toMatch(/^Oi, Bia! /);
  });
  it("o banco recusa pela cota: erro com a mensagem da cota", async () => {
    runTool.mockImplementation(async (_db: unknown, nome: string) => (nome === "avaliar_apartamento" ? avaliacao : { vendas: [] }));
    const { db } = fakeDb({ m2_cria_relatorio: [{ permitido: false, usados: 3, limite: 3 }] });
    const v = validarRelatorio(base);
    if (!v.ok) throw new Error("inválido");
    await expect(gerarRelatorio(db, "c1", v.dados, { tokenId: "t" })).rejects.toThrow(/já gerou os 3 relatórios/);
  });
  it("sem quem assina: grava o relatório sem assinatura e mantém a lista de espera do Premium", async () => {
    runTool.mockImplementation(async (_db: unknown, nome: string) => (nome === "avaliar_apartamento" ? avaliacao : { vendas: [] }));
    const { db, rpc } = fakeDb({ m2_cria_relatorio: [{ permitido: true, usados: 1, limite: 3 }] }, { quer_premium_em: "2026-12-19T10:00:00Z" });
    const v = validarRelatorio({ predio_id: PREDIO, publico: "comprador" });
    if (!v.ok) throw new Error("inválido");
    await gerarRelatorio(db, "c1", v.dados, { tokenId: "t" });
    const args = Object.fromEntries(rpc.mock.calls.map((c) => [c[0], c[1]])) as Record<string, Record<string, unknown>>;
    expect(args.m2_cria_relatorio!.p_corretor).toEqual({ nome: null, creci: null, creci_uf: null, telefone: null });
    expect(args.m2_salva_corretor).toMatchObject({ p_nome: null, p_creci: null, p_creci_uf: null, p_telefone: null, p_quer_premium: true });
  });
  it("sem avaliação possível: não grava nada, nem o perfil do corretor", async () => {
    runTool.mockResolvedValue({ mensagem: "sem vendas" });
    const { db, rpc } = fakeDb({ m2_cria_relatorio: [{ permitido: true, usados: 1, limite: 3 }] });
    const v = validarRelatorio({ ...base, quer_premium: true });
    if (!v.ok) throw new Error("inválido");
    await expect(gerarRelatorio(db, "c1", v.dados, { tokenId: "t" })).rejects.toThrow(/não contou na cota/);
    const chamadas = rpc.mock.calls.map((c) => c[0]);
    expect(chamadas).not.toContain("m2_salva_corretor");
    expect(chamadas).not.toContain("m2_cria_relatorio");
  });
  it("cota esgotada: não grava o perfil do corretor", async () => {
    runTool.mockImplementation(async (_db: unknown, nome: string) => (nome === "avaliar_apartamento" ? avaliacao : { vendas: [] }));
    const { db, rpc } = fakeDb({ m2_cria_relatorio: [{ permitido: false, usados: 3, limite: 3 }] });
    const v = validarRelatorio(base);
    if (!v.ok) throw new Error("inválido");
    await expect(gerarRelatorio(db, "c1", v.dados, { tokenId: "t" })).rejects.toThrow(/já gerou os 3 relatórios/);
    expect(rpc.mock.calls.map((c) => c[0])).not.toContain("m2_salva_corretor");
  });
  it("a mesma prévia confirmada de novo devolve o mesmo relatório, sem gravar outro nem gastar cota", async () => {
    const codigo = codigoDaPrevia("s".repeat(40), "123.abc");
    expect(codigo).toHaveLength(RELATORIO_CODIGO_TAMANHO);
    expect(codigoDaPrevia("s".repeat(40), "123.abc")).toBe(codigo);
    expect(codigoDaPrevia("s".repeat(40), "123.abd")).not.toBe(codigo);
    const { db, rpc } = fakeDb({
      m2_relatorio_por_codigo: [{ codigo, preparado_para: "Bia", dados: { imovel: { endereco: "Alameda Jauaperi, 185" } } }],
      m2_cota_relatorio: [{ usados: 2, limite: 3 }],
    });
    const v = validarRelatorio({ ...base, preparado_para: "Bia" });
    if (!v.ok) throw new Error("inválido");
    const r = await gerarRelatorio(db, "c1", v.dados, { tokenId: "t" }, codigo);
    expect(r.codigo).toBe(codigo);
    expect(r.link?.url).toMatch(new RegExp(`/r/${codigo}$`));
    expect(r.resumo).toBe("Relatório de Alameda Jauaperi, 185 pronto (2 de 3 deste mês).");
    const chamadas = rpc.mock.calls.map((c) => c[0]);
    expect(chamadas).not.toContain("m2_cria_relatorio");
    expect(chamadas).not.toContain("m2_salva_corretor");
    expect(runTool).not.toHaveBeenCalled();
  });
  it("códigos aleatórios e distintos; apagar aceita o link e recusa relatório de outra conta", async () => {
    expect(novoCodigo()).not.toBe(novoCodigo());
    const sim = fakeDb({ m2_apaga_relatorio: true });
    await apagarRelatorio(sim.db, "c1", "https://fechouporquanto.com.br/r/abcdefghijklmnopqrstuv");
    expect(sim.rpc).toHaveBeenCalledWith("m2_apaga_relatorio", { p_cliente_id: "c1", p_codigo: "abcdefghijklmnopqrstuv" });
    await expect(apagarRelatorio(fakeDb({ m2_apaga_relatorio: false }).db, "c1", "x")).rejects.toThrow(/não encontrado/);
  });
});

describe("cota esgotada e Premium (8.27)", () => {
  it("só aponta para assinar_premium com o Premium aberto", () => {
    expect(MENSAGENS_RELATORIO.cotaEsgotada(3, true)).toMatch(/assinar_premium/);
    expect(MENSAGENS_RELATORIO.cotaEsgotada(3, false)).not.toMatch(/assinar_premium/);
    expect(MENSAGENS_RELATORIO.cotaEsgotada(3, false)).toMatch(/em breve/);
  });
});
