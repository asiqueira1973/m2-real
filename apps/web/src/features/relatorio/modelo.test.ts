// Épico 8.26 (regra 11.29): a página /r/<código> lê a foto gravada e só formata (não recalcula).
import { describe, expect, it } from "vitest";
import { RELATORIO_EXEMPLO } from "./exemplo";
import { cartaoQuemAssina, lugaresPerto, paginaRelatorio, paragrafosDaHistoria, quadroOcorrencias, telefone } from "./modelo";

describe("paginaRelatorio (11.29)", () => {
  it("exemplo real (Alameda Jauaperi, 185): preço, faixa, base, corretor e vendas da mesma planta marcadas", () => {
    const p = paginaRelatorio(RELATORIO_EXEMPLO);
    expect(p.titulo).toBe("Ibirapuera Park Houses");
    expect(p.endereco).toBe("Alameda Jauaperi, 185 · Moema");
    expect(p.preco.provavel).toBe("R$ 3.602.000");
    expect(p.preco.faixa).toBe("de R$ 3.434.000 a R$ 3.723.000");
    expect(p.preco.base).toBe("Com base em 8 vendas da mesma planta, neste prédio, dos últimos 36 meses, com os valores atualizados pela inflação até out/2026.");
    expect(p.corretor).toMatchObject({ rotulo: "Seu corretor", meta: "CRECI 000000/SP · (11) 90000-0000", whatsapp: "https://wa.me/5511900000000", contatoNoFim: true });
    expect(p.apto).toEqual(["153 m² privativos", "3 quartos"]);
    expect(p.vendas.linhas.filter((v) => v.mesmaPlanta)).toHaveLength(8);
    expect(p.vendas.linhas.every((v) => v.area === "153 m²")).toBe(true);
    expect(p.vendas.nota).toBe("Valores registrados na Prefeitura na hora da venda, sem atualizar pela inflação. Só as de tamanho parecido, de 115 a 191 m² privativos; outras 12 vendas do prédio são de outro tamanho.");
    expect(p.data).toBe("19 de dezembro de 2026");
    expect(p.pedido).toBeNull();
    expect(p.emVolta.map((e) => e.titulo)).toEqual(["Quem mora perto", "Escolas e comércio", "Ocorrências registradas"]);
  });
  it("prédio conferido (11.32): autoria, anos da obra e o ano do IPTU ao lado, sem \"arquiteto\"", () => {
    const r = structuredClone(RELATORIO_EXEMPLO);
    Object.assign(r.dados.imovel, { nome: "Edifício Piauí", ano_construcao: 1952, autoria: "João Artacho Jurado", anos: "1952", ano_iptu: 1970 });
    const p = paginaRelatorio(r);
    expect(p.fichas).toEqual(expect.arrayContaining(["Projeto de João Artacho Jurado", "Construído em 1952 (no IPTU, 1970)"]));
    expect(p.fichas.join(" ")).not.toMatch(/arquitet/i);
  });
  it("relatório antigo, sem a faixa de tamanho: a nota diz só quantas de quantas", () => {
    const r = structuredClone(RELATORIO_EXEMPLO);
    r.dados.vendas_predio = { meses: 36, total: 20, lista: r.dados.vendas_predio!.lista };
    expect(paginaRelatorio(r).vendas.nota).toBe("Valores registrados na Prefeitura na hora da venda, sem atualizar pela inflação. As 8 primeiras de 20.");
  });
  it("a história não repete os parágrafos que têm seção própria", () => {
    const r = structuredClone(RELATORIO_EXEMPLO);
    const a = r.dados.avaliacao;
    a.historia = { texto: `${a.historia!.texto} ${a.entorno!.texto} ${a.vizinhanca!.texto} ${a.ocorrencias!.texto}` };
    const p = paginaRelatorio(r);
    expect(p.historia.join(" ")).not.toContain("Censo");
    expect(p.historia).toHaveLength(3);
  });
  it("preço pedido e, para quem vende, preço de anúncio quando há margem (11.25)", () => {
    const r = structuredClone(RELATORIO_EXEMPLO);
    r.publico = "proprietario";
    Object.assign(r.dados.avaliacao.avaliacao, { preco_pedido: 3900000, diferenca_pedido_pct: 8.3, posicao_pedido: "acima_da_faixa", margem_negociacao_pct: 7.5, preco_anuncio_sugerido: 3872000 });
    const p = paginaRelatorio(r);
    expect(p.pedido).toEqual({ valor: "R$ 3.900.000", texto: "8,3% acima do preço provável, acima da faixa das vendas registradas." });
    expect(p.anuncio?.valor).toBe("R$ 3.872.000");
    expect(p.publico).toBe("Para quem vai vender");
    r.publico = "comprador";
    expect(paginaRelatorio(r).anuncio).toBeNull();
  });
  it("telefone de 10 e 11 dígitos", () => {
    expect(telefone("1133334444")).toBe("(11) 3333-4444");
    expect(telefone("11987654321")).toBe("(11) 98765-4321");
  });
});

describe("8.26: destaque da mesma planta na tabela de vendas", () => {
  it("com todas as vendas da mesma planta, nenhuma linha fica em negrito", () => {
    expect(paginaRelatorio(RELATORIO_EXEMPLO).vendas.linhas.some((v) => v.destaque)).toBe(false);
  });
  it("quando a tabela mistura plantas, só as da mesma planta ficam em negrito", () => {
    const v = RELATORIO_EXEMPLO.dados.vendas_predio!;
    const misturada = { ...v, lista: v.lista.map((x, i) => ({ ...x, mesma_planta: i < 3 })) };
    const p = paginaRelatorio({ ...RELATORIO_EXEMPLO, dados: { ...RELATORIO_EXEMPLO.dados, vendas_predio: misturada } });
    expect(p.vendas.linhas.map((l) => l.destaque)).toEqual([true, true, true, false, false, false, false, false]);
  });
});

describe("8.26: relatório como apresentação do corretor (decisão do usuário, 19/12/2026)", () => {
  const a = RELATORIO_EXEMPLO.dados.avaliacao;

  it("a história vira três parágrafos curtos, sem 'a Prefeitura registrou'", () => {
    const ps = paragrafosDaHistoria(a.historia!.texto);
    expect(ps).toHaveLength(3);
    expect(ps[0]).toMatch(/^O Ibirapuera Park Houses fica na Alameda Jauaperi, 185/);
    expect(ps[1]).toBe("Desde 2025, 28 apartamentos foram vendidos; o mais recente em setembro de 2026. A maior venda foi de R$ 3,85 milhões, em agosto de 2026.");
    expect(ps[2]).toMatch(/^O metro quadrado privativo subiu/);
  });

  it("escolas e comércio em grupos com título, resumo e até 5 itens, do mais perto ao mais longe", () => {
    const g = lugaresPerto(a.vizinhanca)!;
    expect(g.map((x) => x.titulo)).toEqual(["Escolas", "Supermercados", "Farmácias", "Academias", "Restaurantes e bares", "Outros"]);
    expect(g[0]!.resumo).toBe("23 escolas a até 1 km (3 públicas e 20 particulares).");
    expect(g[0]!.itens).toHaveLength(5);
    expect(g[0]!.itens[0]).toBe("Nossa Senhora Aparecida Colegio Franciscano · particular · infantil, fundamental e médio · 270 m");
    expect(g[0]!.itens[2]).toBe("Cesar Martinez · estadual · fundamental · 420 m");
    expect(g[2]!).toEqual({ titulo: "Farmácias", resumo: "6 farmácias a até 300 m.", itens: ["Florallys Farmacia · 70 m", "Alpha Farma · 150 m", "Dermofit Farmacia de Manipulacao · 180 m"] });
    expect(g[5]!).toEqual({ titulo: "Outros", resumo: "4 padarias a até 300 m.", itens: ["Padaria Patisserie Mara MELLO. · 220 m"] });
    expect(g.every((x) => x.itens.length <= 5)).toBe(true);
  });

  it("mercados com raio próprio (21/12/2026): o resumo e o destaque dizem 500 m; relatório antigo, sem o campo, fica em 300 m", () => {
    const c = { ...a.vizinhanca!.comercio!, raio_mercados_m: 500 };
    const g = lugaresPerto({ ...a.vizinhanca!, comercio: c })!;
    expect(g.find((x) => x.titulo === "Supermercados")!.resumo).toBe("3 supermercados a até 500 m.");
    expect(g.find((x) => x.titulo === "Farmácias")!.resumo).toBe("6 farmácias a até 300 m.");
    const novo = paginaRelatorio({ ...RELATORIO_EXEMPLO, dados: { ...RELATORIO_EXEMPLO.dados, avaliacao: { ...a, vizinhanca: { ...a.vizinhanca!, comercio: c } } } });
    expect(novo.destaques).toContain("3 supermercados a até 500 m; 6 farmácias e 3 academias a até 300 m");
    expect(paginaRelatorio(RELATORIO_EXEMPLO).destaques).toContain("3 supermercados, 6 farmácias e 3 academias a até 300 m");
  });

  it("8.31: Saúde e Serviços, cada item dizendo o que é", () => {
    const c = {
      ...a.vizinhanca!.comercio!, raio_mercados_m: 500, clinicas: 2, papelarias: 1, pet_shops: 0,
      mais_proximos: { ...a.vizinhanca!.comercio!.mais_proximos!, clinicas: [{ nome: "Clinica Bem", distancia_m: 90 }], papelarias: [{ nome: "Papelaria Central", distancia_m: 88 }] },
    };
    const g = lugaresPerto({ ...a.vizinhanca!, comercio: c })!;
    expect(g.find((x) => x.titulo === "Saúde")).toEqual({ titulo: "Saúde", resumo: "2 clínicas a até 300 m.", itens: ["Clínica Clinica Bem · 90 m"] });
    expect(g.find((x) => x.titulo === "Serviços")).toEqual({ titulo: "Serviços", resumo: "1 papelaria a até 300 m.", itens: ["Papelaria Papelaria Central · 90 m"] });
    // Relatório antigo, sem os grupos novos: nem Saúde nem Serviços.
    expect(lugaresPerto(a.vizinhanca!)!.map((x) => x.titulo)).not.toContain("Saúde");
  });

  it("grupo sem nenhum lugar não aparece; sem os dados por grupo, a página usa o texto", () => {
    const c = { ...a.vizinhanca!.comercio!, academias: 0, mais_proximos: { ...a.vizinhanca!.comercio!.mais_proximos!, academias: [] } };
    expect(lugaresPerto({ ...a.vizinhanca!, comercio: c })!.map((x) => x.titulo)).not.toContain("Academias");
    expect(lugaresPerto({ texto: "só o texto" })).toBeNull();
  });

  it("ocorrências: barras contra o prédio típico do bairro, selo por linha e geral", () => {
    const q = quadroOcorrencias(a.ocorrencias)!;
    expect(q.linhas.map((l) => [l.rotulo, l.predio, l.mediana, l.comparacao])).toEqual([
      ["Roubos", 97, 118, "abaixo"], ["Furtos", 347, 352, "perto"], ["Roubos de celular", 54, 74, "abaixo"], ["Furtos de celular", 133, 141, "perto"],
    ]);
    expect(q.geral).toBe("abaixo");
    expect(q.selo).toBe("Menos que o prédio típico do bairro");
    expect(q.linhas[0]!.pctMediana).toBe(100);
    const pior = quadroOcorrencias({ ...a.ocorrencias!, roubos: 200, furtos: 400, roubos_celular: 74, furtos_celular: 141 })!;
    expect(pior.geral).toBe("acima");
    expect(quadroOcorrencias({ ...a.ocorrencias!, mediana_bairro: undefined })).toBeNull();
  });

  it("resumo com destaques e textos sem 'Receita Federal registra', 'o Censo contou' ou 'SSP-SP tem'", () => {
    const p = paginaRelatorio(RELATORIO_EXEMPLO);
    expect(p.destaques).toEqual([
      "12 apartamentos vendidos no prédio em 12 meses",
      "23 escolas a até 1 km",
      "3 supermercados, 6 farmácias e 3 academias a até 300 m",
      "Menos ocorrências por perto que o prédio típico do bairro",
    ]);
    // Só o texto mostrado: com grupos, a página mostra os quadros e não o parágrafo gravado.
    const textos = p.emVolta.filter((e) => !e.grupos).map((e) => e.texto).join(" ");
    expect(p.emVolta.find((e) => e.titulo === "Escolas e comércio")!.grupos).not.toBeNull();
    expect(textos).not.toMatch(/Receita Federal registra|Censo 2022 contou|SSP-SP tem/);
    expect(p.emVolta[0]!.texto).toBe("Num raio de 500 m moram 6.463 pessoas, em 3.688 domicílios. 95% das casas ocupadas são apartamentos (na cidade, 36%). 28% têm 60 anos ou mais (na cidade, 18%) e 14% têm até 14 anos (na cidade, 17%).");
    expect(p.aviso).toBe("É uma estimativa feita com vendas reais registradas na Prefeitura. Não é um laudo de avaliação.");
  });

  it("com preço pedido, o primeiro destaque diz se está acima ou abaixo do provável", () => {
    const r = { ...RELATORIO_EXEMPLO, dados: { ...RELATORIO_EXEMPLO.dados, avaliacao: { ...a, avaliacao: { ...a.avaliacao, preco_pedido: 3_900_000, diferenca_pedido_pct: 8.3, posicao_pedido: "acima_da_faixa" } } } };
    expect(paginaRelatorio(r).destaques[0]).toBe("Preço pedido 8,3% acima do preço provável");
  });
});

describe("cartaoQuemAssina (11.29; CRECI opcional, decisão do usuário 19/12/2026)", () => {
  it("corretor: CRECI e telefone, cartão de contato no fim", () => {
    expect(cartaoQuemAssina({ nome: "Ana Souza", creci: "123456-F", creci_uf: "SP", telefone: "11987654321" })).toEqual({
      rotulo: "Seu corretor", nome: "Ana Souza", meta: "CRECI 123456-F/SP · (11) 98765-4321", whatsapp: "https://wa.me/5511987654321", contatoNoFim: true,
    });
  });
  it("sem CRECI: \"Preparado por\", sem cartão de contato no fim", () => {
    expect(cartaoQuemAssina({ nome: "Bruno", creci: null, creci_uf: null, telefone: null })).toEqual({
      rotulo: "Preparado por", nome: "Bruno", meta: "", whatsapp: null, contatoNoFim: false,
    });
    expect(cartaoQuemAssina({ nome: "Bruno", telefone: "11987654321" })?.contatoNoFim).toBe(false);
  });
  it("sem ninguém (relatório para a própria pessoa): sem cartão", () => {
    expect(cartaoQuemAssina({})).toBeNull();
    expect(cartaoQuemAssina({ nome: " ", creci: "", telefone: "" })).toBeNull();
    expect(paginaRelatorio({ ...RELATORIO_EXEMPLO, corretor: {} }).corretor).toBeNull();
  });
});
