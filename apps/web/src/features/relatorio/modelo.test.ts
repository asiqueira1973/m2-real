// Épico 8.26 (regra 11.29): a página /r/<código> lê a foto gravada e só formata (não recalcula).
import { describe, expect, it } from "vitest";
import { RELATORIO_EXEMPLO } from "./exemplo";
import { paginaRelatorio, telefone } from "./modelo";

describe("paginaRelatorio (11.29)", () => {
  it("exemplo real (Alameda Jauaperi, 185): preço, faixa, base, corretor e vendas da mesma planta marcadas", () => {
    const p = paginaRelatorio(RELATORIO_EXEMPLO);
    expect(p.titulo).toBe("Ibirapuera Park Houses");
    expect(p.endereco).toBe("Alameda Jauaperi, 185 · Moema");
    expect(p.preco.provavel).toBe("R$ 3.602.000");
    expect(p.preco.faixa).toBe("de R$ 3.434.000 a R$ 3.723.000");
    expect(p.preco.base).toBe("8 vendas da mesma planta, neste prédio, dos últimos 36 meses, corrigidas pelo IPCA até out/2026.");
    expect(p.corretor).toMatchObject({ creci: "CRECI 000000/SP", telefone: "(11) 90000-0000", whatsapp: "https://wa.me/5511900000000" });
    expect(p.apto).toEqual(["153 m² privativos", "3 quartos"]);
    expect(p.vendas.linhas.filter((v) => v.mesmaPlanta)).toHaveLength(8);
    expect(p.vendas.linhas.every((v) => v.area === "153 m²")).toBe(true);
    expect(p.vendas.nota).toBe("Valores declarados na transferência (ITBI da Prefeitura de São Paulo), sem correção. Só as de tamanho parecido, de 115 a 191 m² privativos; outras 12 vendas do prédio são de outro tamanho.");
    expect(p.data).toBe("19 de dezembro de 2026");
    expect(p.pedido).toBeNull();
    expect(p.emVolta.map((e) => e.titulo)).toEqual(["Quem mora perto", "Escolas e comércio", "Ocorrências registradas"]);
  });
  it("relatório antigo, sem a faixa de tamanho: a nota diz só quantas de quantas", () => {
    const r = structuredClone(RELATORIO_EXEMPLO);
    r.dados.vendas_predio = { meses: 36, total: 20, lista: r.dados.vendas_predio!.lista };
    expect(paginaRelatorio(r).vendas.nota).toBe("Valores declarados na transferência (ITBI da Prefeitura de São Paulo), sem correção. As 8 primeiras de 20.");
  });
  it("a história não repete os parágrafos que têm seção própria", () => {
    const r = structuredClone(RELATORIO_EXEMPLO);
    const a = r.dados.avaliacao;
    a.historia = { texto: `${a.historia!.texto} ${a.entorno!.texto} ${a.vizinhanca!.texto} ${a.ocorrencias!.texto}` };
    const p = paginaRelatorio(r);
    expect(p.historia).toBe(RELATORIO_EXEMPLO.dados.avaliacao.historia!.texto);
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
