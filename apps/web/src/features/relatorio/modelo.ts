/**
 * Leitura do relatório do imóvel para a página /r/<código> (regra 11.29; épico 8.26). Funções puras: recebem a linha
 * gravada (a foto dos dados de quando o corretor gerou) e devolvem os textos da página. Nada é recalculado: o
 * relatório mostra os números do dia em que foi gerado.
 */
import { MCP_VENDAS_MESES_PADRAO } from "@m2-real/ingestao/regras";
import { area, data, numero, percentual, reais, reaisPorM2 } from "@/lib/formato";

type Venda = { data: string; unidade: string | null; valor_total: number; valor_corrigido?: number | null; area_privativa: number | null; selo_area: string; m2_privativo: number | null; mesma_planta?: boolean };
type Avaliacao = {
  nivel: string; preco_provavel: number; faixa_min: number; faixa_max: number; area_privativa: number; selo_area: string; m2_privativo: number;
  n_vendas: number; confianca: string; motivo_confianca: string; margem_negociacao_pct: number | null; preco_anuncio_sugerido: number | null;
  preco_pedido?: number; diferenca_pedido_pct?: number; posicao_pedido?: string;
};
type Texto = { texto?: string; fonte?: string; aviso?: string };

/** O JSON de m2_relatorios.dados (versão 1). */
export type DadosRelatorio = {
  gerado_em: string;
  imovel: { endereco: string; bairro: string | null; nome: string | null; ano_construcao: number | null; pavimentos: number | null; unidades: number | null };
  avaliacao: {
    planta?: { area_privativa: number; selo: string; quartos: number | null; origem: string };
    avaliacao: Avaliacao;
    ipca_referencia?: string | null;
    historia?: { texto: string; vendas_registradas?: number };
    liquidez?: { vendas_12m_predio: number; giro_anual_pct: number | null; vendas_mes_bairro: number | null; posicao_bairro: string | null };
    entorno?: Texto; vizinhanca?: Texto & { escolas?: Texto; comercio?: Texto }; ocorrencias?: Texto;
  };
  /** Nulo quando o corretor tirou o capítulo das vendas (regra 11.29). */
  vendas_predio: { meses: number; total: number; lista: Venda[]; area_de?: number; area_ate?: number; outros_tamanhos?: number } | null;
  aviso: string;
};

export type LinhaRelatorio = {
  codigo: string; publico: "comprador" | "proprietario"; unidade: string | null; preco_pedido: number | null; preparado_para: string | null;
  corretor: { nome: string; creci: string; creci_uf: string; telefone: string }; dados: DadosRelatorio; criado_em: string;
};

const NIVEL: Record<string, string> = {
  mesma_planta: "vendas da mesma planta, neste prédio",
  mesmo_predio: "vendas de outras plantas deste prédio",
  bairro: "vendas de prédios parecidos do bairro",
};
const CONFIANCA: Record<string, string> = { alta: "Confiança alta", media: "Confiança média", baixa: "Confiança baixa" };
const POSICAO: Record<string, string> = { acima_da_faixa: "acima da faixa", abaixo_da_faixa: "abaixo da faixa", dentro_da_faixa: "dentro da faixa" };
const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/**
 * Nota da tabela de vendas (regra 11.29): de onde vêm os valores, a faixa de tamanho listada (relatórios gerados depois
 * do filtro por tamanho) e quantas aparecem de quantas. Recebe: vendas_predio gravado. Devolve: a frase.
 */
function notaVendas(v: DadosRelatorio["vendas_predio"]): string {
  const partes = ["Valores declarados na transferência (ITBI da Prefeitura de São Paulo), sem correção."];
  if (!v) return partes[0]!;
  if (v.area_de !== undefined && v.area_ate !== undefined) {
    const outras = v.outros_tamanhos ?? 0;
    partes.push(`Só as de tamanho parecido, de ${numero(v.area_de)} a ${numero(v.area_ate)} m² privativos${outras ? `; ${outras === 1 ? "outra venda do prédio é" : `outras ${outras} vendas do prédio são`} de outro tamanho` : ""}.`);
  }
  if (v.total > v.lista.length) partes.push(`As ${v.lista.length} primeiras de ${v.total}.`);
  return partes.join(" ");
}

/** (11) 98765-4321. Recebe: 10 ou 11 dígitos. Devolve: o telefone formatado. */
export function telefone(t: string): string {
  const m = /^(\d{2})(\d{4,5})(\d{4})$/.exec(t);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : t;
}

/** Link do WhatsApp do corretor (wa.me com o 55 do Brasil). */
export const whatsapp = (t: string) => `https://wa.me/55${t}`;

/** "2026-12-19T14:00:00Z" → "19 de dezembro de 2026" (São Paulo). */
export function dataExtenso(iso: string): string {
  return new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Sao_Paulo" }).format(new Date(iso));
}

/** "2026-10" → "out/2026". */
const mesAno = (ym: string | null | undefined) => (ym ? `${MES[Number(ym.slice(5, 7)) - 1]}/${ym.slice(0, 4)}` : null);

/**
 * Monta a página. Recebe: a linha gravada. Devolve: cabeçalho, imóvel, preço, comparação com o pedido, vendas,
 * história, entorno e fontes, já em texto.
 */
export function paginaRelatorio(r: LinhaRelatorio) {
  const d = r.dados;
  const a = d.avaliacao.avaliacao;
  const planta = d.avaliacao.planta;
  const imovel = d.imovel;
  const fichas = [
    imovel.ano_construcao ? `Construído em ${imovel.ano_construcao}` : null,
    imovel.pavimentos ? `${imovel.pavimentos} andares` : null,
    imovel.unidades ? `${numero(imovel.unidades)} apartamentos` : null,
  ].filter((x): x is string => !!x);
  const apto = [
    r.unidade ? `Apartamento ${r.unidade.replace(/^ap(to)?\.?\s*/i, "")}` : null,
    `${area(a.area_privativa)} privativos`,
    planta?.quartos ? `${planta.quartos} quartos` : null,
  ].filter((x): x is string => !!x);

  const pedido = a.preco_pedido !== undefined && a.diferenca_pedido_pct !== undefined
    ? {
      valor: reais(a.preco_pedido),
      texto: `${percentual(Math.abs(a.diferenca_pedido_pct))} ${a.diferenca_pedido_pct >= 0 ? "acima" : "abaixo"} do preço provável, ${POSICAO[a.posicao_pedido ?? ""] ?? ""} das vendas registradas.`,
    }
    : null;
  const anuncio = r.publico === "proprietario" && a.preco_anuncio_sugerido !== null && a.margem_negociacao_pct !== null
    ? { valor: reais(a.preco_anuncio_sugerido), texto: `Os anúncios por perto pedem, em média, ${percentual(a.margem_negociacao_pct)} acima do valor que fecha. Este é o preço de anúncio que deixa essa margem para a negociação.` }
    : null;

  // A história do MCP já termina com os parágrafos do entorno, da vizinhança e das ocorrências; aqui eles têm seção própria.
  let historia = d.avaliacao.historia?.texto ?? "";
  for (const trecho of [d.avaliacao.entorno?.texto, d.avaliacao.vizinhanca?.texto, d.avaliacao.ocorrencias?.texto]) if (trecho) historia = historia.replace(trecho, "");
  historia = historia.trim();
  const liq = d.avaliacao.liquidez;
  const lista = d.vendas_predio?.lista ?? [];
  const misturada = lista.some((x) => x.mesma_planta) && lista.some((x) => !x.mesma_planta);
  return {
    titulo: imovel.nome ?? imovel.endereco,
    endereco: [imovel.endereco, imovel.bairro].filter(Boolean).join(" · "),
    publico: r.publico === "comprador" ? "Para quem vai comprar" : "Para quem vai vender",
    preparadoPara: r.preparado_para,
    data: dataExtenso(r.criado_em),
    corretor: { nome: r.corretor.nome, creci: `CRECI ${r.corretor.creci}/${r.corretor.creci_uf}`, telefone: telefone(r.corretor.telefone), whatsapp: whatsapp(r.corretor.telefone) },
    fichas, apto,
    seloArea: a.selo_area,
    preco: {
      provavel: reais(a.preco_provavel), faixa: `de ${reais(a.faixa_min)} a ${reais(a.faixa_max)}`, m2: reaisPorM2(a.m2_privativo),
      base: `${a.n_vendas} ${NIVEL[a.nivel] ?? "vendas registradas"}, dos últimos ${MCP_VENDAS_MESES_PADRAO} meses, corrigidas pelo IPCA${mesAno(d.avaliacao.ipca_referencia) ? ` até ${mesAno(d.avaliacao.ipca_referencia)}` : ""}.`,
      confianca: CONFIANCA[a.confianca] ?? a.confianca, motivo: a.motivo_confianca,
    },
    pedido, anuncio,
    vendas: {
      titulo: `Vendas registradas no prédio (${d.vendas_predio?.meses ?? MCP_VENDAS_MESES_PADRAO} meses)`,
      total: d.vendas_predio?.total ?? 0,
      nota: notaVendas(d.vendas_predio),
      linhas: (d.vendas_predio?.lista ?? []).map((x) => ({
        data: data(x.data), unidade: x.unidade ?? "—", valor: reais(x.valor_total), area: area(x.area_privativa), m2: reaisPorM2(x.m2_privativo), selo: x.selo_area, mesmaPlanta: !!x.mesma_planta,
        // Negrito só separa a mesma planta quando a tabela mistura plantas; com todas iguais, tudo fica em peso normal.
        destaque: !!x.mesma_planta && misturada,
      })),
    },
    liquidez: liq ? [
      `${liq.vendas_12m_predio} ${liq.vendas_12m_predio === 1 ? "venda" : "vendas"} no prédio nos últimos 12 meses${liq.giro_anual_pct !== null ? ` (${percentual(liq.giro_anual_pct)} dos apartamentos)` : ""}.`,
      liq.vendas_mes_bairro !== null && liq.posicao_bairro ? `${imovel.bairro ?? "O bairro"} registra cerca de ${numero(Math.round(liq.vendas_mes_bairro))} vendas por mês (${liq.posicao_bairro} cobertos).` : null,
    ].filter((x): x is string => !!x) : [],
    historia: historia || null,
    emVolta: [
      d.avaliacao.entorno?.texto ? { titulo: "Quem mora perto", texto: d.avaliacao.entorno.texto, fonte: d.avaliacao.entorno.fonte } : null,
      d.avaliacao.vizinhanca?.texto ? { titulo: "Escolas e comércio", texto: d.avaliacao.vizinhanca.texto, fonte: [d.avaliacao.vizinhanca.escolas?.fonte, d.avaliacao.vizinhanca.comercio?.fonte].filter(Boolean).join("; ") } : null,
      d.avaliacao.ocorrencias?.texto ? { titulo: "Ocorrências registradas", texto: d.avaliacao.ocorrencias.texto, fonte: d.avaliacao.ocorrencias.fonte } : null,
    ].filter((x): x is { titulo: string; texto: string; fonte: string | undefined } => !!x),
    aviso: d.aviso,
  };
}
