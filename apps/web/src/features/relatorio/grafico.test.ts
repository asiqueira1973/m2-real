import { describe, expect, it } from "vitest";
import { RELATORIO_EXEMPLO } from "./exemplo";
import { ALTURA, LARGURA, graficoDoRelatorio } from "./grafico";
import type { LinhaRelatorio } from "./modelo";

const comPedido = (preco: number): LinhaRelatorio => ({
  ...RELATORIO_EXEMPLO,
  dados: { ...RELATORIO_EXEMPLO.dados, avaliacao: { ...RELATORIO_EXEMPLO.dados.avaliacao, avaliacao: { ...RELATORIO_EXEMPLO.dados.avaliacao.avaliacao, preco_pedido: preco } } },
});

describe("8.26: gráfico do relatório (vendas do prédio × faixa provável)", () => {
  it("põe um ponto por venda dentro da área do gráfico, com a faixa por trás e o provável dentro dela", () => {
    const g = graficoDoRelatorio(RELATORIO_EXEMPLO)!;
    expect(g.pontos).toHaveLength(8);
    for (const p of g.pontos) {
      expect(p.x).toBeGreaterThanOrEqual(g.area.x0);
      expect(p.x).toBeLessThanOrEqual(g.area.x1);
      expect(p.y).toBeGreaterThanOrEqual(g.area.y0);
      expect(p.y).toBeLessThanOrEqual(g.area.y1);
    }
    expect(g.faixa.yAlto).toBeLessThan(g.faixa.yBaixo);
    expect(g.provavel.y).toBeGreaterThan(g.faixa.yAlto);
    expect(g.provavel.y).toBeLessThan(g.faixa.yBaixo);
    expect(g.area.x1).toBeLessThanOrEqual(LARGURA);
    expect(g.area.y1).toBeLessThanOrEqual(ALTURA);
  });

  it("a venda mais cara fica mais alta e a mais nova mais à direita", () => {
    const g = graficoDoRelatorio(RELATORIO_EXEMPLO)!;
    const ys = g.pontos.map((p) => p.y);
    expect(Math.min(...ys)).toBe(g.pontos[2]!.y); // AP 212, R$ 25.190/m²
    expect(Math.max(...g.pontos.map((p) => p.x))).toBe(g.pontos[0]!.x); // 24/09/2026
  });

  it("eixo de m² em passos redondos e um rótulo por ano", () => {
    const g = graficoDoRelatorio(RELATORIO_EXEMPLO)!;
    expect(g.eixoY.map((e) => e.rotulo)).toEqual(["R$ 18 mil", "R$ 20 mil", "R$ 22 mil", "R$ 24 mil", "R$ 26 mil"]);
    expect(g.eixoX.map((e) => e.rotulo)).toEqual(["2026"]);
  });

  it("sem preço pedido não há linha tracejada; com ele, a linha e o rótulo do lado certo", () => {
    expect(graficoDoRelatorio(RELATORIO_EXEMPLO)!.pedido).toBeNull();
    const acima = graficoDoRelatorio(comPedido(3_900_000))!;
    expect(acima.pedido!.y).toBeLessThan(acima.provavel.y);
    expect(acima.pedido!.abaixo).toBe(false);
    expect(acima.pedido!.rotulo).toBe("Pedido R$ 25,5 mil");
    expect(acima.legenda).toContain("tracejada");
    const abaixo = graficoDoRelatorio(comPedido(3_300_000))!;
    expect(abaixo.pedido!.abaixo).toBe(true);
  });

  it("um pedido fora da faixa das vendas ainda cabe no gráfico", () => {
    const g = graficoDoRelatorio(comPedido(5_000_000))!;
    expect(g.pedido!.y).toBeGreaterThanOrEqual(g.area.y0);
  });

  it("sem o capítulo de vendas, ou com menos de duas vendas com m², não há gráfico", () => {
    expect(graficoDoRelatorio({ ...RELATORIO_EXEMPLO, dados: { ...RELATORIO_EXEMPLO.dados, vendas_predio: null } })).toBeNull();
    const umaSo = { ...RELATORIO_EXEMPLO.dados.vendas_predio!, lista: RELATORIO_EXEMPLO.dados.vendas_predio!.lista.slice(0, 1) };
    expect(graficoDoRelatorio({ ...RELATORIO_EXEMPLO, dados: { ...RELATORIO_EXEMPLO.dados, vendas_predio: umaSo } })).toBeNull();
  });

  it("com plantas misturadas, as vendas de outra planta viram ponto vazado e a legenda explica", () => {
    expect(graficoDoRelatorio(RELATORIO_EXEMPLO)!.pontos.every((p) => p.cheio)).toBe(true);
    const v = RELATORIO_EXEMPLO.dados.vendas_predio!;
    const g = graficoDoRelatorio({ ...RELATORIO_EXEMPLO, dados: { ...RELATORIO_EXEMPLO.dados, vendas_predio: { ...v, lista: v.lista.map((x, i) => ({ ...x, mesma_planta: i < 2 })) } } })!;
    expect(g.pontos.map((p) => p.cheio)).toEqual([true, true, false, false, false, false, false, false]);
    expect(g.legenda).toContain("Pontos vazados");
  });
});
