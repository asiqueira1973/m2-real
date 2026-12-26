/**
 * Leitura do relatório do imóvel para a página /r/<código> (regra 11.29; épico 8.26). Funções puras: recebem a linha
 * gravada (a foto dos dados de quando o corretor gerou) e devolvem os textos da página. Nada é recalculado: o
 * relatório mostra os números do dia em que foi gerado.
 */
import { MCP_VENDAS_MESES_PADRAO, RELATORIO_LUGARES_POR_GRUPO, RELATORIO_OCORRENCIAS_FAIXA_MEDIANA } from "@m2-real/ingestao/regras";
import { metros } from "@/server/mcp/vizinhanca";
import { area, data, numero, percentual, reais, reaisPorM2 } from "@/lib/formato";

type Venda = { data: string; unidade: string | null; valor_total: number; valor_corrigido?: number | null; area_privativa: number | null; selo_area: string; m2_privativo: number | null; mesma_planta?: boolean };
type Avaliacao = {
  nivel: string; preco_provavel: number; faixa_min: number; faixa_max: number; area_privativa: number; selo_area: string; m2_privativo: number;
  n_vendas: number; confianca: string; motivo_confianca: string; margem_negociacao_pct: number | null; preco_anuncio_sugerido: number | null;
  preco_pedido?: number; diferenca_pedido_pct?: number; posicao_pedido?: string;
};
type Texto = { texto?: string; fonte?: string; aviso?: string };
type Entorno = Texto & { raio_m?: number; moradores?: number; domicilios?: number; pct_apartamentos?: number; pct_ate_14_anos?: number; pct_60_anos_ou_mais?: number; cidade?: { pct_apartamentos?: number; pct_ate_14_anos?: number; pct_60_anos_ou_mais?: number } };
type Contagens = { roubos?: number; furtos?: number; roubos_veiculo?: number; furtos_veiculo?: number; roubos_celular?: number; furtos_celular?: number };
/** Ocorrências como avaliar_apartamento devolve (11.28), com a mediana dos prédios do bairro. */
type Ocorrencias = Texto & Contagens & { raio_m?: number; mediana_bairro?: Contagens & { bairro?: string; predios?: number } };
type Lugar = { nome: string; distancia_m: number };
/** Escolas e comércio como avaliar_apartamento devolve (11.27); os relatórios guardam o objeto inteiro. */
type Vizinhanca = Texto & {
  escolas?: Texto & { raio_m?: number; total?: number; publicas?: number; particulares?: number; mais_proximas?: (Lugar & { rede: string; etapas: string[] })[] };
  comercio?: Texto & { raio_m?: number; raio_mercados_m?: number; nomes?: string; mais_proximos?: Record<string, Lugar[]> } & Record<string, unknown>;
};

/** O JSON de m2_relatorios.dados (versão 1). */
export type DadosRelatorio = {
  gerado_em: string;
  imovel: { endereco: string; bairro: string | null; nome: string | null; ano_construcao: number | null; pavimentos: number | null; unidades: number | null; autoria?: string; anos?: string; ano_iptu?: number | null };
  avaliacao: {
    planta?: { area_privativa: number; selo: string; quartos: number | null; origem: string };
    avaliacao: Avaliacao;
    ipca_referencia?: string | null;
    historia?: { texto: string; vendas_registradas?: number };
    liquidez?: { vendas_12m_predio: number; giro_anual_pct: number | null; vendas_mes_bairro: number | null; posicao_bairro: string | null };
    entorno?: Entorno; vizinhanca?: Vizinhanca; ocorrencias?: Ocorrencias;
  };
  /** Nulo quando quem gerou tirou o capítulo das vendas (regra 11.29). */
  vendas_predio: { meses: number; total: number; lista: Venda[]; area_de?: number; area_ate?: number; outros_tamanhos?: number } | null;
  aviso: string;
};

export type LinhaRelatorio = {
  codigo: string; publico: "comprador" | "proprietario"; unidade: string | null; preco_pedido: number | null; preparado_para: string | null;
  /** Quem assina (8.26; opcional desde 19/12/2026): vazio quando a pessoa gera o relatório para ela mesma. */
  corretor: QuemAssina; dados: DadosRelatorio; criado_em: string;
};

/** Dados de quem assina, como gravados em m2_relatorios.corretor. Todos opcionais: o relatório é do imóvel, não do corretor. */
export type QuemAssina = { nome?: string | null; creci?: string | null; creci_uf?: string | null; telefone?: string | null };

/**
 * Cartão de quem assina (regra 11.29; decisão do usuário, 19/12/2026: o CRECI é opcional e o relatório também serve a
 * quem compra ou investe). Recebe: os dados gravados. Devolve: o cartão do topo (nulo sem nome nem telefone), com
 * "Seu corretor" quando há CRECI e "Preparado por" quando não há, e se vai o cartão de contato do fim (só corretor com telefone).
 */
export function cartaoQuemAssina(c: QuemAssina | null | undefined) {
  const nome = c?.nome?.trim() || null;
  const fone = c?.telefone?.trim() || null;
  const creci = c?.creci?.trim() ? `CRECI ${c.creci.trim()}${c.creci_uf ? `/${c.creci_uf}` : ""}` : null;
  if (!nome && !fone) return null;
  return {
    rotulo: creci ? "Seu corretor" : "Preparado por",
    nome: nome ?? telefone(fone!),
    meta: [creci, nome && fone ? telefone(fone) : null].filter((x): x is string => !!x).join(" · "),
    whatsapp: fone ? whatsapp(fone) : null,
    contatoNoFim: !!creci && !!fone,
  };
}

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
  const partes = ["Valores registrados na Prefeitura na hora da venda, sem atualizar pela inflação."];
  if (!v) return partes[0]!;
  if (v.area_de !== undefined && v.area_ate !== undefined) {
    const outras = v.outros_tamanhos ?? 0;
    partes.push(`Só as de tamanho parecido, de ${numero(v.area_de)} a ${numero(v.area_ate)} m² privativos${outras ? `; ${outras === 1 ? "outra venda do prédio é" : `outras ${outras} vendas do prédio são`} de outro tamanho` : ""}.`);
  }
  if (v.total > v.lista.length) partes.push(`As ${v.lista.length} primeiras de ${v.total}.`);
  return partes.join(" ");
}

/** Grupos do comércio no relatório, na ordem da página; "Outros" junta o que não tem título próprio (11.29). */
const GRUPOS_COMERCIO: readonly { titulo: string; campos: readonly { campo: string; um: string; varios: string }[] }[] = [
  { titulo: "Supermercados", campos: [{ campo: "mercados", um: "supermercado", varios: "supermercados" }] },
  { titulo: "Farmácias", campos: [{ campo: "farmacias", um: "farmácia", varios: "farmácias" }] },
  { titulo: "Academias", campos: [{ campo: "academias", um: "academia", varios: "academias" }] },
  { titulo: "Restaurantes e bares", campos: [{ campo: "restaurantes_e_bares", um: "restaurante ou bar", varios: "restaurantes e bares" }] },
  { titulo: "Outros", campos: [{ campo: "padarias", um: "padaria", varios: "padarias" }] },
  // 8.31: os grupos novos, em dois títulos (proposta aprovada pelo usuário, 25/12/2026; hospital saiu no mesmo dia).
  { titulo: "Saúde", campos: [
    { campo: "clinicas", um: "clínica", varios: "clínicas" },
    { campo: "laboratorios", um: "laboratório", varios: "laboratórios" },
  ] },
  { titulo: "Serviços", campos: [
    { campo: "papelarias", um: "papelaria", varios: "papelarias" },
    { campo: "bancas_de_jornal", um: "banca de jornal", varios: "bancas de jornal" },
    { campo: "acougues", um: "açougue", varios: "açougues" },
    { campo: "pet_shops", um: "pet shop", varios: "pet shops" },
    { campo: "veterinarios", um: "veterinário", varios: "veterinários" },
    { campo: "lavanderias", um: "lavanderia", varios: "lavanderias" },
    { campo: "saloes_de_beleza", um: "salão de beleza", varios: "salões de beleza" },
    { campo: "chaveiros", um: "chaveiro", varios: "chaveiros" },
    { campo: "postos_de_combustivel", um: "posto de combustível", varios: "postos de combustível" },
    { campo: "agencias_bancarias", um: "agência bancária", varios: "agências bancárias" },
  ] },
];

export type GrupoLugares = { titulo: string; resumo: string; itens: string[] };
/** Um bloco de "Em volta": texto corrido ou, para escolas e comércio, grupos com itens. */
export type EmVolta = { titulo: string; texto: string; fonte?: string; grupos?: GrupoLugares[] | null; nota?: string; quadro?: QuadroOcorrencias | null };

/** "1 km", "300 m". */
const raio = (m: number) => (m % 1000 === 0 ? `${m / 1000} km` : `${m} m`);
/** "a, b e c". */
const lista = (xs: readonly string[]) => (xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} e ${xs.at(-1)}`);

/**
 * Escolas e comércio em títulos com itens (regra 11.29; decisão do usuário, 19/12/2026: o parágrafo único era difícil
 * de ler). Grupos sem nenhum lugar não aparecem; cada um lista até RELATORIO_LUGARES_POR_GRUPO, do mais perto ao mais
 * longe. Recebe: a vizinhança gravada. Devolve: os grupos, ou null quando o relatório não guardou os dados por grupo
 * (aí a página mostra o texto corrido).
 */
export function lugaresPerto(v: Vizinhanca | undefined): GrupoLugares[] | null {
  if (!v || (!v.escolas?.mais_proximas && !v.comercio?.mais_proximos)) return null;
  const grupos: GrupoLugares[] = [];
  const e = v.escolas;
  if (e?.total && e.mais_proximas) {
    const redes = [e.publicas && `${e.publicas} ${e.publicas === 1 ? "pública" : "públicas"}`, e.particulares && `${e.particulares} ${e.particulares === 1 ? "particular" : "particulares"}`].filter((x): x is string => !!x);
    grupos.push({
      titulo: "Escolas",
      resumo: `${e.total} ${e.total === 1 ? "escola" : "escolas"} a até ${raio(e.raio_m ?? 1000)}${redes.length ? ` (${lista(redes)})` : ""}.`,
      // Curto para a lista: "estadual" em vez de "pública estadual", "infantil" em vez de "educação infantil".
      itens: e.mais_proximas.slice(0, RELATORIO_LUGARES_POR_GRUPO).map((x) => [x.nome, x.rede.replace(/^pública /, ""), x.etapas.length ? lista(x.etapas.map((t) => t.replace(/^(educação|ensino) /, ""))) : null, metros(x.distancia_m)].filter(Boolean).join(" · ")),
    });
  }
  const c = v.comercio;
  if (c?.mais_proximos) {
    for (const g of GRUPOS_COMERCIO) {
      const partes = g.campos.map((f) => ({ ...f, n: Number(c[f.campo] ?? 0) })).filter((f) => f.n > 0);
      if (!partes.length) continue;
      // Em "Outros", cada item diz o que é (padaria...); nos títulos próprios, o título já diz.
      const itens = g.campos
        .flatMap((f) => (c.mais_proximos?.[f.campo] ?? []).map((l) => ({ ...l, tipo: f.um })))
        .sort((a, b) => a.distancia_m - b.distancia_m)
        .slice(0, RELATORIO_LUGARES_POR_GRUPO)
        .map((l) => `${g.campos.length > 1 || g.titulo === "Outros" ? `${l.tipo.charAt(0).toUpperCase()}${l.tipo.slice(1)} ` : ""}${l.nome} · ${metros(l.distancia_m)}`);
      // Os mercados têm raio próprio (21/12/2026); relatórios antigos não gravaram e usam o do comércio.
      const raioDe = (campo: string) => raio(campo === "mercados" ? (c.raio_mercados_m ?? c.raio_m ?? 300) : (c.raio_m ?? 300));
      const porRaio = new Map<string, string[]>();
      for (const f of partes) porRaio.set(raioDe(f.campo), [...(porRaio.get(raioDe(f.campo)) ?? []), `${f.n} ${f.n === 1 ? f.um : f.varios}`]);
      const resumo = [...porRaio].map(([rg, xs]) => `${lista(xs)} a até ${rg}`).join("; ");
      grupos.push({ titulo: g.titulo, resumo: `${resumo.charAt(0).toUpperCase()}${resumo.slice(1)}.`, itens });
    }
  }
  return grupos.length ? grupos : null;
}

export type Comparacao = "abaixo" | "perto" | "acima";
export type QuadroOcorrencias = {
  geral: Comparacao; selo: string;
  linhas: { rotulo: string; predio: number; mediana: number; comparacao: Comparacao; selo: string; pctPredio: number; pctMediana: number }[];
  legenda: string;
};
const SELO: Record<Comparacao, string> = { abaixo: "Menos que o prédio típico do bairro", perto: "Parecido com o prédio típico do bairro", acima: "Mais que o prédio típico do bairro" };
const SELO_CURTO: Record<Comparacao, string> = { abaixo: "menos", perto: "parecido", acima: "mais" };

/** Compara um número com a mediana, com a faixa de RELATORIO_OCORRENCIAS_FAIXA_MEDIANA (11.29). */
function comparar(n: number, mediana: number): Comparacao {
  if (n <= mediana * (1 - RELATORIO_OCORRENCIAS_FAIXA_MEDIANA)) return "abaixo";
  if (n >= mediana * (1 + RELATORIO_OCORRENCIAS_FAIXA_MEDIANA)) return "acima";
  return "perto";
}

/**
 * Quadro das ocorrências (regra 11.29; decisão do usuário, 19/12/2026): barras do entorno do prédio contra a mediana
 * dos prédios do bairro, com um selo por linha e um geral. Geral: "abaixo" se alguma linha está abaixo e nenhuma acima;
 * "acima" se alguma está acima e nenhuma abaixo; senão "perto". Recebe: as ocorrências gravadas. Devolve: o quadro, ou
 * null quando o relatório não tem a mediana do bairro.
 */
export function quadroOcorrencias(o: Ocorrencias | undefined): QuadroOcorrencias | null {
  const m = o?.mediana_bairro;
  if (!o || !m) return null;
  const pares = ([["Roubos", "roubos"], ["Furtos", "furtos"], ["Roubos de celular", "roubos_celular"], ["Furtos de celular", "furtos_celular"]] as const)
    .filter(([, k]) => typeof o[k] === "number" && typeof m[k] === "number" && m[k]! > 0)
    .map(([rotulo, k]) => {
      const predio = o[k]!, mediana = m[k]!, maior = Math.max(predio, mediana);
      const comparacao = comparar(predio, mediana);
      return { rotulo, predio, mediana, comparacao, selo: SELO_CURTO[comparacao], pctPredio: (predio / maior) * 100, pctMediana: (mediana / maior) * 100 };
    });
  if (!pares.length) return null;
  const tem = (c: Comparacao) => pares.some((p) => p.comparacao === c);
  const geral: Comparacao = tem("abaixo") && !tem("acima") ? "abaixo" : tem("acima") && !tem("abaixo") ? "acima" : "perto";
  return {
    geral, selo: SELO[geral], linhas: pares,
    legenda: `Barra escura: este prédio. Barra clara: o prédio típico ${m.bairro ? `de ${m.bairro}` : "do bairro"} (a mediana de ${m.predios ? `${numero(m.predios)} prédios` : "todos os prédios"}), no mesmo raio de 500 m. "Parecido" é até ${percentual(RELATORIO_OCORRENCIAS_FAIXA_MEDIANA * 100)} de diferença.`,
  };
}

/**
 * História do prédio em parágrafos curtos (decisão do usuário, 19/12/2026: nada de texto corrido): o que é o prédio,
 * as vendas registradas e a valorização do m². Corta antes das frases que abrem cada assunto no texto de
 * buildingStory ("Desde 2025, a Prefeitura registrou..." e "O metro quadrado privativo..."). Recebe: o texto. Devolve: os parágrafos.
 */
export function paragrafosDaHistoria(texto: string): string[] {
  // Tom leve (decisão do usuário, 19/12/2026): sem "a Prefeitura registrou"; os fatos são os mesmos.
  const leve = texto.replace(/Desde (\d{4}), a Prefeitura registrou (\d+) vendas? de apartamentos dele; a mais recente foi em ([^.]+)\./, (_m, ano: string, n: string, quando: string) =>
    `Desde ${ano}, ${n === "1" ? "1 apartamento foi vendido" : `${n} apartamentos foram vendidos`}; o mais recente em ${quando}.`)
    .replace("A maior delas foi de", "A maior venda foi de");
  return leve.split(/\s+(?=Desde \d{4},|O metro quadrado)/).map((x) => x.trim()).filter(Boolean);
}

/**
 * Quem mora perto, em frases diretas (tom leve; a fonte fica na linha pequena). Recebe: o entorno gravado. Devolve: o
 * texto, ou o texto gravado quando faltam os números.
 */
export function textoEntorno(e: Entorno): string {
  if (e.moradores === undefined || e.domicilios === undefined || !e.raio_m) return e.texto ?? "";
  const c = e.cidade ?? {};
  const naCidade = (v: number | undefined) => (v !== undefined ? ` (na cidade, ${v}%)` : "");
  const frases = [`Num raio de ${raio(e.raio_m)} moram ${numero(e.moradores)} pessoas, em ${numero(e.domicilios)} domicílios.`];
  if (e.pct_apartamentos !== undefined) frases.push(`${e.pct_apartamentos}% das casas ocupadas são apartamentos${naCidade(c.pct_apartamentos)}.`);
  if (e.pct_60_anos_ou_mais !== undefined && e.pct_ate_14_anos !== undefined)
    frases.push(`${e.pct_60_anos_ou_mais}% têm 60 anos ou mais${naCidade(c.pct_60_anos_ou_mais)} e ${e.pct_ate_14_anos}% têm até 14 anos${naCidade(c.pct_ate_14_anos)}.`);
  return frases.join(" ");
}

/**
 * Ocorrências em frases diretas (tom leve): o período sai da fonte gravada ("de nov/2025 a out/2026"). Recebe: as
 * ocorrências gravadas. Devolve: o texto, ou o texto gravado quando faltam os números.
 */
export function textoOcorrencias(o: Ocorrencias): string {
  if (o.roubos === undefined || o.furtos === undefined) return o.texto ?? "";
  const periodo = /de (\w{3}\/\d{4}) a (\w{3}\/\d{4})/.exec(o.fonte ?? "");
  const frases = [`${periodo ? `De ${periodo[1]} a ${periodo[2]}, foram` : "Foram"} ${numero(o.roubos)} ${o.roubos === 1 ? "roubo" : "roubos"} e ${numero(o.furtos)} ${o.furtos === 1 ? "furto" : "furtos"} registrados em boletim a até 500 m do prédio.`];
  if (o.roubos_celular !== undefined && o.furtos_celular !== undefined) frases.push(`De celular, ${numero(o.roubos_celular)} roubos e ${numero(o.furtos_celular)} furtos (podem estar contados também acima).`);
  frases.push("Nem toda ocorrência vira boletim.");
  return frases.join(" ");
}

/**
 * Destaques do resumo (decisão do usuário, 19/12/2026: o relatório é material de apresentação do corretor). Frases
 * curtas com fatos já gravados; o que é desfavorável aparece também (mais ocorrências que o bairro, pedido acima da
 * faixa). Recebe: os dados, o quadro de ocorrências e a diferença do pedido. Devolve: até 5 frases.
 */
function destaques(d: DadosRelatorio, ocorr: QuadroOcorrencias | null, difPedido: number | null): string[] {
  const out: string[] = [];
  const liq = d.avaliacao.liquidez;
  if (difPedido !== null) out.push(`Preço pedido ${percentual(Math.abs(difPedido))} ${difPedido >= 0 ? "acima" : "abaixo"} do preço provável`);
  if (liq && liq.vendas_12m_predio > 0) out.push(`${liq.vendas_12m_predio === 1 ? "1 apartamento vendido" : `${liq.vendas_12m_predio} apartamentos vendidos`} no prédio em 12 meses`);
  const e = d.avaliacao.vizinhanca?.escolas;
  if (e?.total) out.push(`${e.total} ${e.total === 1 ? "escola" : "escolas"} a até ${raio(e.raio_m ?? 1000)}`);
  const c = d.avaliacao.vizinhanca?.comercio;
  if (c) {
    const conta = (k: "mercados" | "farmacias" | "academias", um: string, varios: string) => { const n = Number(c[k] ?? 0); return n > 0 ? `${n} ${n === 1 ? um : varios}` : null; };
    const rc = c.raio_m ?? 300, rm = c.raio_mercados_m ?? rc;
    const mercados = conta("mercados", "supermercado", "supermercados");
    const outros = [conta("farmacias", "farmácia", "farmácias"), conta("academias", "academia", "academias")].filter((x): x is string => !!x);
    // 21/12/2026: com raio próprio, os mercados vêm com o raio deles no mesmo destaque.
    if (rm === rc) { const itens = [mercados, ...outros].filter((x): x is string => !!x); if (itens.length) out.push(`${lista(itens)} a até ${raio(rc)}`); }
    else {
      const partes = [mercados && `${mercados} a até ${raio(rm)}`, outros.length ? `${lista(outros)} a até ${raio(rc)}` : null].filter((x): x is string => !!x);
      if (partes.length) out.push(partes.join("; "));
    }
  }
  if (ocorr) out.push({ abaixo: "Menos ocorrências por perto que o prédio típico do bairro", perto: "Ocorrências por perto parecidas com as do prédio típico do bairro", acima: "Mais ocorrências por perto que o prédio típico do bairro" }[ocorr.geral]);
  return out.slice(0, 5);
}

/** (11) 98765-4321. Recebe: 10 ou 11 dígitos. Devolve: o telefone formatado. */
export function telefone(t: string): string {
  const m = /^(\d{2})(\d{4,5})(\d{4})$/.exec(t);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : t;
}

/** Link do WhatsApp de quem assina (wa.me com o 55 do Brasil). */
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
  // 11.32: prédio conferido mostra a autoria ("projeto de", nunca "arquiteto"), os anos da obra e, ao lado,
  // o ano do IPTU (que registra reformas e regularizações), quando é outro.
  const noIptu = imovel.anos && imovel.ano_iptu && !imovel.anos.split(" a ").includes(String(imovel.ano_iptu)) ? ` (no IPTU, ${imovel.ano_iptu})` : "";
  const fichas = [
    imovel.autoria ? `Projeto de ${imovel.autoria}` : null,
    imovel.anos ? `Construído ${imovel.anos.includes(" a ") ? `de ${imovel.anos}` : `em ${imovel.anos}`}${noIptu}` : imovel.ano_construcao ? `Construído em ${imovel.ano_construcao}` : null,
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
    corretor: cartaoQuemAssina(r.corretor),
    fichas, apto,
    seloArea: a.selo_area,
    preco: {
      provavel: reais(a.preco_provavel), faixa: `de ${reais(a.faixa_min)} a ${reais(a.faixa_max)}`, m2: reaisPorM2(a.m2_privativo),
      base: `Com base em ${a.n_vendas} ${NIVEL[a.nivel] ?? "vendas registradas"}, dos últimos ${MCP_VENDAS_MESES_PADRAO} meses, com os valores atualizados pela inflação${mesAno(d.avaliacao.ipca_referencia) ? ` até ${mesAno(d.avaliacao.ipca_referencia)}` : ""}.`,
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
      `${liq.vendas_12m_predio === 1 ? "1 apartamento do prédio foi vendido" : `${liq.vendas_12m_predio} apartamentos do prédio foram vendidos`} nos últimos 12 meses${liq.giro_anual_pct !== null ? ` (${percentual(liq.giro_anual_pct)} do total)` : ""}.`,
      liq.vendas_mes_bairro !== null && liq.posicao_bairro ? `${imovel.bairro ? `Em ${imovel.bairro}, são` : "No bairro, são"} cerca de ${numero(Math.round(liq.vendas_mes_bairro))} vendas por mês (${liq.posicao_bairro} cobertos, em número de vendas).` : null,
    ].filter((x): x is string => !!x) : [],
    historia: paragrafosDaHistoria(historia),
    emVolta: ([
      d.avaliacao.entorno?.texto ? { titulo: "Quem mora perto", texto: textoEntorno(d.avaliacao.entorno), fonte: d.avaliacao.entorno.fonte } : null,
      d.avaliacao.vizinhanca?.texto ? {
        titulo: "Escolas e comércio", texto: d.avaliacao.vizinhanca.texto, grupos: lugaresPerto(d.avaliacao.vizinhanca),
        fonte: [d.avaliacao.vizinhanca.escolas?.fonte, d.avaliacao.vizinhanca.comercio?.fonte].filter(Boolean).join("; "),
        nota: [d.avaliacao.vizinhanca.comercio?.aviso, d.avaliacao.vizinhanca.comercio?.nomes].filter(Boolean).join(" ") || undefined,
      } : null,
      d.avaliacao.ocorrencias?.texto ? { titulo: "Ocorrências registradas", texto: textoOcorrencias(d.avaliacao.ocorrencias), fonte: d.avaliacao.ocorrencias.fonte, quadro: quadroOcorrencias(d.avaliacao.ocorrencias) } : null,
    ] as (EmVolta | null)[]).filter((x): x is EmVolta => !!x),
    // O aviso gravado cita a norma técnica; na página vai a frase simples e a norma fica em "Fontes e método".
    destaques: destaques(d, quadroOcorrencias(d.avaliacao.ocorrencias), pedido ? a.diferenca_pedido_pct ?? null : null),
    aviso: "É uma estimativa feita com vendas reais registradas na Prefeitura. Não é um laudo de avaliação.",
  };
}
