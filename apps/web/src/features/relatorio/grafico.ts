/**
 * Gráfico do relatório do imóvel (regra 11.29; épico 8.26): o m² de cada venda registrada no prédio ao longo do tempo,
 * com a faixa provável de hoje por trás, a linha do preço provável e, quando o corretor informou, a linha tracejada do
 * preço pedido. Função pura que devolve a geometria já em coordenadas de desenho (viewBox LARGURA × ALTURA), para a
 * página (SVG do navegador) e o PDF (SVG do react-pdf) desenharem o mesmo gráfico.
 * Recebe: a linha gravada. Devolve: a geometria, ou null quando há menos de duas vendas com m² (não há o que mostrar).
 */
import type { LinhaRelatorio } from "./modelo";

export const LARGURA = 500;
export const ALTURA = 170;
const MARGEM = { esquerda: 64, direita: 8, topo: 10, base: 22 };
const PASSOS = [100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000];
const DIA = 86_400_000;

/** Linha horizontal; abaixo diz se o rótulo vai embaixo da linha (o do pedido, quando ele está abaixo do provável). */
type Linha = { y: number; rotulo: string; abaixo?: boolean };
export type Grafico = {
  area: { x0: number; x1: number; y0: number; y1: number };
  /** cheio: falso para as vendas de outra planta quando o gráfico mistura plantas (ponto vazado). */
  pontos: { x: number; y: number; cheio: boolean }[];
  faixa: { yAlto: number; yBaixo: number; rotulo: string };
  provavel: Linha;
  pedido: Linha | null;
  eixoY: Linha[];
  eixoX: { x: number; rotulo: string }[];
  legenda: string;
};

/** 23500 → "R$ 23,5 mil". */
const mil = (v: number) => `R$ ${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(v / 1000)} mil`;

/** Monta o gráfico. Recebe: a linha gravada. Devolve: a geometria ou null. */
export function graficoDoRelatorio(r: LinhaRelatorio): Grafico | null {
  const a = r.dados.avaliacao.avaliacao;
  const vendas = (r.dados.vendas_predio?.lista ?? []).filter((v) => v.m2_privativo !== null && v.m2_privativo > 0);
  if (vendas.length < 2 || !(a.area_privativa > 0)) return null;

  // Faixa e preços de hoje em m² da área avaliada, para ficarem na mesma escala das vendas.
  const m2 = (preco: number) => preco / a.area_privativa;
  const pedidoM2 = a.preco_pedido !== undefined ? m2(a.preco_pedido) : null;
  const valores = [...vendas.map((v) => v.m2_privativo!), m2(a.faixa_min), m2(a.faixa_max), m2(a.preco_provavel), ...(pedidoM2 !== null ? [pedidoM2] : [])];
  const bruto = { min: Math.min(...valores), max: Math.max(...valores) };
  const passo = PASSOS.find((p) => (bruto.max - bruto.min) / p <= 5) ?? PASSOS[PASSOS.length - 1]!;
  const yMin = Math.floor(bruto.min / passo) * passo;
  const yMax = Math.max(Math.ceil(bruto.max / passo) * passo, yMin + passo);

  // Tempo: do 1º dia do mês da venda mais antiga até o dia em que o relatório foi gerado.
  const datas = vendas.map((v) => Date.parse(`${v.data.slice(0, 10)}T12:00:00Z`));
  const antiga = new Date(Math.min(...datas));
  const t0 = Date.UTC(antiga.getUTCFullYear(), antiga.getUTCMonth(), 1);
  const t1 = Math.max(Date.parse(r.dados.gerado_em), Math.max(...datas) + DIA);

  const misturada = vendas.some((v) => v.mesma_planta) && vendas.some((v) => !v.mesma_planta);
  const area = { x0: MARGEM.esquerda, x1: LARGURA - MARGEM.direita, y0: MARGEM.topo, y1: ALTURA - MARGEM.base };
  const x = (t: number) => area.x0 + ((t - t0) / (t1 - t0)) * (area.x1 - area.x0);
  const y = (v: number) => area.y1 - ((v - yMin) / (yMax - yMin)) * (area.y1 - area.y0);

  const eixoY: Linha[] = [];
  for (let v = yMin; v <= yMax + 1e-6; v += passo) eixoY.push({ y: y(v), rotulo: mil(v) });

  // Um rótulo por ano (em 1º de janeiro); se o período não cruza a virada, um só, no início.
  const eixoX: { x: number; rotulo: string }[] = [];
  for (let ano = antiga.getUTCFullYear() + 1; Date.UTC(ano, 0, 1) <= t1; ano++) eixoX.push({ x: x(Date.UTC(ano, 0, 1)), rotulo: String(ano) });
  if (!eixoX.length) eixoX.push({ x: area.x0, rotulo: String(antiga.getUTCFullYear()) });

  return {
    area,
    pontos: vendas.map((v, i) => ({ x: x(datas[i]!), y: y(v.m2_privativo!), cheio: !!v.mesma_planta || !misturada })),
    faixa: { yAlto: y(m2(a.faixa_max)), yBaixo: y(m2(a.faixa_min)), rotulo: "Faixa provável" },
    provavel: { y: y(m2(a.preco_provavel)), rotulo: `Provável ${mil(m2(a.preco_provavel))}` },
    pedido: pedidoM2 !== null ? { y: y(pedidoM2), rotulo: `Pedido ${mil(pedidoM2)}`, abaixo: pedidoM2 < m2(a.preco_provavel) } : null,
    eixoY, eixoX,
    legenda: `Cada ponto é uma venda do prédio, pelo m² privativo declarado no ITBI (sem correção). A faixa e a linha do preço provável são de hoje, corrigidas pelo IPCA${pedidoM2 !== null ? "; a linha tracejada é o preço pedido" : ""}, divididas pelos ${new Intl.NumberFormat("pt-BR").format(a.area_privativa)} m² do apartamento.${misturada ? " Pontos vazados: vendas de outra planta." : ""}`,
  };
}
