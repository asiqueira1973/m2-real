/**
 * Avaliação do apartamento e os blocos que a acompanham (épico 8.21; regra 11.25): correção pelo IPCA,
 * escolha da planta, nível da avaliação (mesma planta → mesmo prédio → bairro), preço provável com faixa e
 * confiança, margem entre o preço pedido nos anúncios e o fechado no ITBI, liquidez, história do prédio e
 * resumo para WhatsApp. Funções puras, testadas sem banco. Princípio 1: todo m² sai com selo e área.
 */
import {
  AVALIACAO_ARREDONDAMENTO, AVALIACAO_CONFIANCA_MIN_VENDAS, AVALIACAO_DISPERSAO_ALTA, AVALIACAO_DISPERSAO_MEDIA, AVALIACAO_MIN_VENDAS_BAIRRO,
  AVALIACAO_MIN_VENDAS_PLANTA, AVALIACAO_MIN_VENDAS_PREDIO, HISTORIA_MIN_VENDAS_PERIODO, LIQUIDEZ_BAIRRO_MESES, LIQUIDEZ_MESES, MCP_COMPARAVEIS_FAIXA_AREA, MEDIANA_SELOS,
} from "@m2-real/ingestao/regras";
import { monthsBefore } from "@/lib/estatistica";
import { ROTULO_SELO, type Selo } from "@/lib/selos";
import type { VendaMcp } from "./calculos";

/** Um mês da série do IPCA (m2_ipca): mês (AAAA-MM-01) e índice encadeado. */
export type Indice = { mes: string; indice: number };

/** Venda com o valor corrigido pelo IPCA e a planta (para os níveis da 11.25). */
export interface VendaAval extends VendaMcp {
  planta_id: string | null;
  valor_corrigido: number;
  m2_privativo_corrigido: number | null;
}

/** Os dois últimos são da calculadora sem prédio informado (11.34). */
export type Nivel = "mesma_planta" | "mesmo_predio" | "comparaveis_bairro" | "mesma_rua" | "mesmo_bairro";

const ordenar = (indices: readonly Indice[]) => [...indices].sort((a, b) => a.mes.localeCompare(b.mes));

/**
 * Fator de correção pela inflação (11.25): índice do último mês publicado ÷ índice do mês da venda.
 * Recebe: a série e a data da venda. Devolve: o fator (1 sem série, sem o mês da venda ou depois do último mês).
 */
export function inflationFactor(indices: readonly Indice[], data: string): number {
  if (!indices.length) return 1;
  const ultimo = ordenar(indices).at(-1)!;
  const doMes = indices.find((i) => i.mes.slice(0, 7) === data.slice(0, 7));
  if (!doMes || doMes.mes >= ultimo.mes) return 1;
  return Number(ultimo.indice) / Number(doMes.indice);
}

/** Mês de referência da correção (AAAA-MM), ou nulo sem série. */
export function ipcaReference(indices: readonly Indice[]): string | null {
  return indices.length ? ordenar(indices).at(-1)!.mes.slice(0, 7) : null;
}

/**
 * Acrescenta valor_corrigido e m2_privativo_corrigido (11.25) sem mexer nos valores declarados no ITBI.
 * Recebe: vendas e a série. Devolve: as mesmas vendas com os dois campos.
 */
export function withInflation<T extends Pick<VendaMcp, "data" | "valor_total" | "m2_privativo">>(vendas: readonly T[], indices: readonly Indice[]) {
  return vendas.map((v) => {
    const f = inflationFactor(indices, v.data);
    return { ...v, valor_corrigido: Math.round(v.valor_total * f), m2_privativo_corrigido: v.m2_privativo === null ? null : Math.round(v.m2_privativo * f * 100) / 100 };
  });
}

/** Regra 11.17: a venda entra nas medianas (m² calculado, não fora da curva, selo ≥ estimada). */
export function entersMedian(v: Pick<VendaMcp, "m2_privativo" | "fora_da_curva" | "selo_area">): boolean {
  return v.m2_privativo !== null && !v.fora_da_curva && (MEDIANA_SELOS as readonly string[]).includes(v.selo_area);
}

/** Planta como a avaliação precisa dela. */
export interface PlantaAval {
  id: string;
  area_privativa: number | null;
  selo: string;
  qtd_unidades: number | null;
  especial: boolean;
  quartos?: number | null;
}

/**
 * Planta da avaliação sem unidade informada (11.25): com área, a planta não especial de área privativa mais
 * próxima, a até ±20%; sem área, a planta não especial com área e mais unidades (como em comparaveis).
 * Recebe: plantas do prédio e a área informada. Devolve: a planta ou nulo.
 */
export function pickPlant<P extends PlantaAval>(plantas: readonly P[], area: number | null): P | null {
  const comArea = plantas.filter((p) => !p.especial && p.area_privativa !== null);
  if (area === null) return [...comArea].sort((a, b) => (b.qtd_unidades ?? 0) - (a.qtd_unidades ?? 0))[0] ?? null;
  const perto = comArea.filter((p) => Math.abs(p.area_privativa! - area) <= area * MCP_COMPARAVEIS_FAIXA_AREA);
  return perto.sort((a, b) => Math.abs(a.area_privativa! - area) - Math.abs(b.area_privativa! - area))[0] ?? null;
}

/** Primeiro número de um texto ("AP 52 E DEP 9" → 52). */
const primeiroNumero = (t: string | null) => {
  const m = /\d+/.exec(t ?? "");
  return m ? Number(m[0]) : null;
};

/**
 * Planta de uma unidade (11.25): casa o número informado ("52", "apto 52") com o primeiro número do
 * complemento do IPTU. Recebe: unidades do prédio e o texto. Devolve: o planta_id ou nulo.
 */
export function findUnitPlant(unidades: readonly { complemento: string | null; planta_id: string | null }[], unidade: string): string | null {
  const n = primeiroNumero(unidade);
  if (n === null) return null;
  return unidades.find((u) => u.planta_id && primeiroNumero(u.complemento) === n)?.planta_id ?? null;
}

/**
 * Nível da avaliação (11.25): mesma planta (≥ 3 vendas) → mesmo prédio com área a ±20% (≥ 3) →
 * comparáveis do bairro (≥ 5) → nada. Só entram as vendas da mediana (11.17).
 * Recebe: vendas do prédio na janela, comparáveis do bairro, planta e área. Devolve: nível e vendas, ou nulo.
 */
export function chooseLevel(vendasPredio: readonly VendaAval[], comparaveis: readonly VendaAval[], plantaId: string | null, area: number): { nivel: Nivel; vendas: VendaAval[] } | null {
  const validas = vendasPredio.filter(entersMedian);
  const daPlanta = plantaId ? validas.filter((v) => v.planta_id === plantaId) : [];
  if (daPlanta.length >= AVALIACAO_MIN_VENDAS_PLANTA) return { nivel: "mesma_planta", vendas: daPlanta };
  const doPredio = validas.filter((v) => v.area_privativa !== null && Math.abs(v.area_privativa - area) <= area * MCP_COMPARAVEIS_FAIXA_AREA);
  if (doPredio.length >= AVALIACAO_MIN_VENDAS_PREDIO) return { nivel: "mesmo_predio", vendas: doPredio };
  const doBairro = comparaveis.filter(entersMedian);
  if (doBairro.length >= AVALIACAO_MIN_VENDAS_BAIRRO) return { nivel: "comparaveis_bairro", vendas: doBairro };
  return null;
}

/** Percentil por interpolação linear (o mesmo de calculos.ts e do percentile_cont do Postgres). */
function percentil(ordenados: readonly number[], p: number): number {
  const pos = (ordenados.length - 1) * p;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return ordenados[lo]! + (ordenados[hi]! - ordenados[lo]!) * (pos - lo);
}

const arredonda = (v: number) => Math.round(v / AVALIACAO_ARREDONDAMENTO) * AVALIACAO_ARREDONDAMENTO;
const umaCasa = (v: number) => Math.round(v * 10) / 10;

const DESCRICAO_NIVEL: Record<Nivel, string> = {
  mesma_planta: "da mesma planta",
  mesmo_predio: "do mesmo prédio, com área parecida",
  comparaveis_bairro: "de prédios parecidos do bairro",
  mesma_rua: "da mesma rua e de área parecida",
  mesmo_bairro: "do mesmo bairro e de área parecida",
};

/**
 * Preço provável, faixa e confiança (11.25). Recebe: as vendas do nível (corrigidas), o nível, a área
 * privativa e o selo da planta, o preço pedido (opcional) e a margem observada (opcional, fração).
 * Devolve: o bloco `avaliacao` da resposta.
 */
export function appraise(e: { vendas: readonly VendaAval[]; nivel: Nivel; area: number; seloPlanta: string; precoPedido: number | null; margem: number | null }) {
  const m2 = e.vendas.map((v) => Number(v.m2_privativo_corrigido ?? v.m2_privativo)).sort((a, b) => a - b);
  const mediana = percentil(m2, 0.5);
  const p25 = percentil(m2, 0.25);
  const p75 = percentil(m2, 0.75);
  const dispersao = mediana > 0 ? (p75 - p25) / mediana : 1;
  const distribuicao_selos = contaSelos(e.vendas);

  const areaForte = e.seloPlanta === "calibrada" || e.seloPlanta === "confirmada";
  const confianca =
    e.nivel === "mesma_planta" && m2.length >= AVALIACAO_CONFIANCA_MIN_VENDAS && areaForte && dispersao <= AVALIACAO_DISPERSAO_ALTA ? "alta"
      : (m2.length >= AVALIACAO_CONFIANCA_MIN_VENDAS && dispersao <= AVALIACAO_DISPERSAO_MEDIA) || e.nivel === "mesma_planta" ? "media"
        : "baixa";
  const selo = ROTULO_SELO[e.seloPlanta as Selo];
  const sobreArea = selo ? `selo da área privativa: ${selo}` : `área privativa ${e.seloPlanta}`;
  const motivo_confianca = `${m2.length} vendas ${DESCRICAO_NIVEL[e.nivel]}, com variação de ${Math.round(dispersao * 100)}% entre o 1º e o 3º quartil; ${sobreArea}.`;

  const preco_provavel = arredonda(mediana * e.area);
  const faixa_min = arredonda(p25 * e.area);
  const faixa_max = arredonda(p75 * e.area);
  const pedido = e.precoPedido === null ? {} : {
    preco_pedido: e.precoPedido,
    diferenca_pedido_pct: umaCasa((e.precoPedido / preco_provavel - 1) * 100),
    posicao_pedido: e.precoPedido > faixa_max ? "acima_da_faixa" : e.precoPedido < faixa_min ? "abaixo_da_faixa" : "dentro_da_faixa",
  };
  return {
    nivel: e.nivel, preco_provavel, faixa_min, faixa_max,
    area_privativa: e.area, selo_area: e.seloPlanta, m2_privativo: Math.round(mediana), p25: Math.round(p25), p75: Math.round(p75),
    n_vendas: m2.length, distribuicao_selos, corrigido_pelo_ipca: true,
    confianca, motivo_confianca,
    margem_negociacao_pct: e.margem === null ? null : umaCasa(e.margem * 100),
    preco_anuncio_sugerido: e.margem === null ? null : arredonda(preco_provavel * (1 + e.margem)),
    ...pedido,
  };
}

export type Avaliacao = ReturnType<typeof appraise>;

/**
 * Margem entre o pedido e o fechado (11.25; antecipa 28.6): mediana de (m² pedido no anúncio ÷ m² fechado
 * da planta − 1). Recebe: os pares e a amostra mínima. Devolve: a fração (0,1 = 10%) ou nulo.
 */
export function askingMargin(pares: readonly { pedido_m2: number; fechado_m2: number }[], minimo: number): number | null {
  const r = pares.filter((p) => p.fechado_m2 > 0).map((p) => p.pedido_m2 / p.fechado_m2 - 1).sort((a, b) => a - b);
  if (!r.length || r.length < minimo) return null;
  return percentil(r, 0.5);
}

/**
 * Liquidez (11.25): vendas do prédio nos últimos 12 meses, giro sobre as unidades, vendas por mês do bairro
 * (das vendas de 24 meses da cobertura) e a posição do bairro entre os cobertos.
 */
export function liquidity(e: { vendas12m: number; unidades: number | null; cobertura: readonly { bairro_nome: string; vendas_24m: number }[]; bairro: string | null }) {
  const ordem = [...e.cobertura].sort((a, b) => b.vendas_24m - a.vendas_24m);
  const i = ordem.findIndex((c) => c.bairro_nome === e.bairro);
  return {
    vendas_12m_predio: e.vendas12m,
    giro_anual_pct: e.unidades ? umaCasa((e.vendas12m / e.unidades) * 100) : null,
    vendas_mes_bairro: i < 0 ? null : umaCasa(ordem[i]!.vendas_24m / LIQUIDEZ_BAIRRO_MESES),
    posicao_bairro: i < 0 ? null : `${i + 1}º de ${ordem.length} bairros`,
  };
}

// ---------------------------------------------------------------------------
// Textos: história do prédio e resumo para WhatsApp. Descrevem fatos, sem ordens ao modelo (diretório).
// ---------------------------------------------------------------------------

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const PEQUENAS = new Set(["da", "de", "do", "das", "dos", "e"]);
const milhar = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

/** "RUA CAMBURIU, 651" → "Rua Camburiu, 651". */
export function titleCase(t: string): string {
  return t.toLowerCase().split(" ").map((p, i) => (i > 0 && PEQUENAS.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1))).join(" ");
}

/** R$ por extenso curto: "R$ 850 mil", "R$ 1,2 milhão", "R$ 5,75 milhões". */
export function shortMoney(v: number): string {
  if (v < 1_000_000) return `R$ ${milhar.format(Math.round(v / 1000))} mil`;
  const mi = Math.round(v / 10_000) / 100;
  return `R$ ${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(mi)} ${mi < 2 ? "milhão" : "milhões"}`;
}

/** R$ com todos os dígitos: "R$ 1.200.000" (espaço comum, que o WhatsApp mostra igual em todo lugar). */
export const money = (v: number) => `R$ ${milhar.format(v)}`;

const mesAno = (data: string) => `${MESES[Number(data.slice(5, 7)) - 1]} de ${data.slice(0, 4)}`;
const pct = (v: number) => `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(Math.abs(v))}%`;

/** Contagem de vendas por selo (distribuicao_selos, princípio 1). */
function contaSelos(vendas: readonly Pick<VendaMcp, "selo_area">[]): Record<string, number> {
  const d: Record<string, number> = {};
  for (const v of vendas) d[v.selo_area] = (d[v.selo_area] ?? 0) + 1;
  return d;
}

/** Preposição de cada bairro coberto (tabela 11.2), para o texto da história; os demais usam "em". */
const PREPOSICAO_BAIRRO: Record<string, string> = {
  Pompeia: "na", "Vila Madalena": "na", "Vila Nova Conceição": "na", "República": "na",
  "Alto de Pinheiros": "no", "Alto da Lapa": "no", "Itaim Bibi": "no", Brooklin: "no", "Campo Belo": "no",
  Jardins: "nos",
};

/** "Perdizes" → "em Perdizes"; "Pompeia" → "na Pompeia"; "Jardins" → "nos Jardins". */
export const noBairro = (bairro: string) => `${PREPOSICAO_BAIRRO[bairro] ?? "em"} ${bairro}`;

/** Mediana simples de uma lista (nula se vazia). */
const medianaDe = (xs: readonly number[]) => (xs.length ? percentil([...xs].sort((a, b) => a - b), 0.5) : null);

/**
 * História do prédio (pedido do usuário, 11/12/2026: "contar a história dos prédios"). Fatos que o
 * assistente pode narrar e um texto corrido com eles. Recebe: o prédio (nome vindo dos anúncios, quando
 * houver, e o registro conferido da 11.32, que vale antes do nome dos anúncios e do ano do IPTU), todas as
 * vendas registradas (corrigidas) e o instante. Devolve: os fatos (com a autoria, se conferida) e o texto.
 */
export function buildingStory(
  predio: {
    nome: string | null; endereco: string; bairro: string | null; ano_construcao: number | null; qtd_pavimentos: number | null; total_unidades: number | null;
    conferido?: { nome: string; autoria: string; ano_inicio: number; ano_fim: number | null; fonte: string } | null;
  },
  vendas: readonly VendaAval[],
  agora: Date,
) {
  // 11.32: o conferido vale no lugar do nome dos anúncios e do ano do IPTU; a idade conta do fim da obra.
  const c = predio.conferido ?? null;
  const p = c ? { ...predio, nome: c.nome, ano_construcao: c.ano_fim ?? c.ano_inicio } : predio;
  const ordem = [...vendas].sort((a, b) => a.data.localeCompare(b.data));
  const idade = p.ano_construcao ? agora.getUTCFullYear() - p.ano_construcao : null;
  const naMediana = ordem.filter(entersMedian);
  const maior = ordem.filter((v) => !v.fora_da_curva).sort((a, b) => b.valor_total - a.valor_total)[0] ?? null;

  // Valorização (11.25): m² mediano do 1º ano com 3+ vendas (antes da janela recente) contra o dos últimos
  // 12 meses (3+ vendas), nominal e acima da inflação, com a distribuição por selo das vendas usadas (princípio 1).
  let valorizacao: { de: number; m2_inicio: number; m2_recente: number; nominal_pct: number; acima_da_inflacao_pct: number; distribuicao_selos: Record<string, number> } | null = null;
  const corte = monthsBefore(agora, LIQUIDEZ_MESES);
  const recentes = naMediana.filter((v) => v.data >= corte);
  const porAno = new Map<number, VendaAval[]>();
  for (const v of naMediana) if (v.data < corte) porAno.set(Number(v.data.slice(0, 4)), [...(porAno.get(Number(v.data.slice(0, 4))) ?? []), v]);
  const primeiroAno = [...porAno.entries()].sort((a, b) => a[0] - b[0]).find(([, vs]) => vs.length >= HISTORIA_MIN_VENDAS_PERIODO);
  if (primeiroAno && recentes.length >= HISTORIA_MIN_VENDAS_PERIODO) {
    const [ano, inicio] = primeiroAno;
    {
      const m2Inicio = medianaDe(inicio.map((v) => Number(v.m2_privativo)))!;
      const m2Recente = medianaDe(recentes.map((v) => Number(v.m2_privativo)))!;
      const realInicio = medianaDe(inicio.map((v) => Number(v.m2_privativo_corrigido ?? v.m2_privativo)))!;
      const realRecente = medianaDe(recentes.map((v) => Number(v.m2_privativo_corrigido ?? v.m2_privativo)))!;
      valorizacao = {
        de: ano, m2_inicio: Math.round(m2Inicio), m2_recente: Math.round(m2Recente),
        nominal_pct: umaCasa((m2Recente / m2Inicio - 1) * 100), acima_da_inflacao_pct: umaCasa((realRecente / realInicio - 1) * 100),
        distribuicao_selos: contaSelos([...inicio, ...recentes]),
      };
    }
  }

  const fatos = {
    nome: p.nome,
    autoria: c?.autoria ?? null,
    idade_anos: idade,
    vendas_registradas: ordem.length,
    primeira_venda: ordem[0]?.data ?? null,
    ultima_venda: ordem.at(-1)?.data ?? null,
    maior_venda: maior ? { data: maior.data, valor_total: maior.valor_total, unidade: maior.unidade } : null,
    valorizacao,
  };

  // Texto corrido: só os fatos conhecidos, em frases curtas.
  const endereco = titleCase(p.endereco);
  const frases: string[] = [];
  const onde = p.bairro ? `${endereco}, ${noBairro(p.bairro)}` : endereco;
  frases.push(p.nome ? `O ${p.nome} fica na ${onde}.` : `O prédio da ${onde}.`.replace("O prédio da", "Este prédio fica na"));
  const corpo: string[] = [];
  if (p.qtd_pavimentos) corpo.push(`${p.qtd_pavimentos} andares`);
  if (p.total_unidades) corpo.push(`${p.total_unidades} apartamentos`);
  if (c) {
    // 11.32: "projeto de", nunca "arquiteto" (nem todo autor era arquiteto formado).
    if (corpo.length) frases.push(`Tem ${corpo.join(" e ")}.`);
    const obra = c.ano_fim && c.ano_fim !== c.ano_inicio ? `de ${c.ano_inicio} a ${c.ano_fim}` : `em ${c.ano_inicio}`;
    frases.push(`É um projeto de ${c.autoria}, construído ${obra}, há ${idade} anos (fonte: ${c.fonte}).`);
  } else if (corpo.length || p.ano_construcao) {
    const tem = corpo.length ? `Tem ${corpo.join(" e ")}` : "Foi construído";
    frases.push(p.ano_construcao ? `${tem}${corpo.length ? " e foi construído" : ""} em ${p.ano_construcao}, há ${idade} anos.` : `${tem}.`);
  }
  if (ordem.length) {
    const desde = ordem[0]!.data.slice(0, 4);
    frases.push(`Desde ${desde}, a Prefeitura registrou ${ordem.length} ${ordem.length === 1 ? "venda" : "vendas"} de apartamentos dele; a mais recente foi em ${mesAno(ordem.at(-1)!.data)}.`);
  }
  if (maior) frases.push(`A maior delas foi de ${shortMoney(maior.valor_total)}, em ${mesAno(maior.data)}.`);
  if (valorizacao) {
    const sobe = valorizacao.nominal_pct >= 0;
    const real = valorizacao.acima_da_inflacao_pct;
    frases.push(
      `O metro quadrado privativo ${sobe ? "subiu" : "caiu"} de ${money(valorizacao.m2_inicio)} em ${valorizacao.de} para ${money(valorizacao.m2_recente)} nos últimos 12 meses, ` +
      `${pct(valorizacao.nominal_pct)} ${sobe ? "a mais" : "a menos"} (${pct(real)} ${real >= 0 ? "acima" : "abaixo"} da inflação).`,
    );
  }
  return { ...fatos, texto: frases.join(" ") };
}

/**
 * Resumo para WhatsApp (11.25): linhas curtas em texto simples, com o negrito e o itálico do WhatsApp.
 * Recebe: o prédio, a avaliação e o nível. Devolve: o texto.
 */
export function whatsappSummary(e: { nome: string | null; endereco: string; bairro: string | null; avaliacao: Avaliacao; nivel: Nivel }): string {
  const a = e.avaliacao;
  const lugar = [titleCase(e.endereco), e.bairro].filter(Boolean).join(" · ");
  const linhas = [
    e.nome ? `*${e.nome}* · ${lugar}` : `*${lugar}*`,
    // Selo (princípio 1) como rótulo próprio, com o nome do selo; a área informada pelo usuário fica como frase.
    `Apartamento de ${milhar.format(a.area_privativa)} m² privativos (${ROTULO_SELO[a.selo_area as Selo] ? `selo da área: ${ROTULO_SELO[a.selo_area as Selo]}` : `área ${a.selo_area}`})`,
    `Preço provável: *${money(a.preco_provavel)}* (de ${money(a.faixa_min)} a ${money(a.faixa_max)})`,
    `${money(a.m2_privativo)}/m², com ${a.n_vendas} vendas ${DESCRICAO_NIVEL[e.nivel]} registradas na Prefeitura, corrigidas pelo IPCA`,
  ];
  if ("preco_pedido" in a && a.preco_pedido !== undefined) {
    const d = a.diferenca_pedido_pct!;
    linhas.push(`Pedido de ${money(a.preco_pedido)}: ${d === 0 ? "igual ao preço provável" : `${pct(d)} ${d > 0 ? "acima" : "abaixo"} do preço provável`}`);
  }
  linhas.push("_Estimativa de mercado com dados do ITBI. Não é laudo._", "fechouporquanto.com.br");
  return linhas.join("\n");
}
