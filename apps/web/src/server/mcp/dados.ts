/**
 * Consultas do servidor MCP (seção 13.2), com a credencial de serviço — SÓ SERVIDOR (seções 6.3 e 20).
 * Leituras paginadas em 1.000 (max_rows do PostgREST corta em silêncio) e sempre por índice.
 */
import type { M2Client } from "@m2-real/db";
import { CENSO_RAIO_ENTORNO_M, LOTE_IN_IDS, NOME_PREDIO_MIN_ANUNCIOS, VIZINHANCA_COMERCIOS_LISTADOS, VIZINHANCA_ESCOLAS_LISTADAS, VIZINHANCA_RAIO_COMERCIO_M, VIZINHANCA_RAIO_ESCOLAS_M, VIZINHANCA_RAIO_MERCADOS_M } from "@m2-real/ingestao/regras";
import { monthsBefore } from "@/lib/estatistica";
import { titleCase, type Indice } from "./avaliacao";
import type { Candidata, VendaMcp } from "./calculos";
import type { SomaCenso } from "./entorno";
import type { OcorrenciasRpc } from "./ocorrencias";
import type { TombamentoBairroLinha, TombamentoLinha } from "./tombamento";
import type { VizinhancaRpc } from "./vizinhanca";

const PAGINA = 1000;
const falha = (o: string, e: { message: string }) => new Error(`Falha ao ler ${o}: ${e.message}`);

/** Lê todas as páginas de uma consulta. Recebe: função da página e rótulo. Devolve: as linhas. */
async function todas<T>(pagina: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>, rotulo: string): Promise<T[]> {
  const linhas: T[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await pagina(de, de + PAGINA - 1);
    if (error) throw falha(rotulo, error);
    linhas.push(...(data ?? []));
    if ((data ?? []).length < PAGINA) return linhas;
  }
}

type LinhaVenda = {
  id: string; data_transacao: string; valor_total: number; valor_apartamento: number; valor_vagas: number; area_privativa: number | null;
  selo_area: string; m2_privativo: number | null; m2_iptu: number; vagas_inclusas_area: number | null; fora_da_curva: boolean;
  unidade: { complemento: string | null } | null; planta_id: string | null;
};
const CAMPOS_VENDA = "id, planta_id, data_transacao, valor_total, valor_apartamento, valor_vagas, area_privativa, selo_area, m2_privativo, m2_iptu, vagas_inclusas_area, fora_da_curva, unidade:m2_unidades(complemento)";
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

/** Linha do banco → venda da 13.2 (com a planta, que a avaliação da 11.25 usa). */
function toVenda(v: LinhaVenda): VendaMcp & { planta_id: string | null } {
  return {
    planta_id: v.planta_id ?? null,
    data: v.data_transacao, unidade: v.unidade?.complemento ?? null, valor_total: Number(v.valor_total), valor_apartamento: Number(v.valor_apartamento),
    valor_vagas: Number(v.valor_vagas), area_privativa: num(v.area_privativa), selo_area: v.selo_area, m2_privativo: num(v.m2_privativo),
    m2_iptu: Number(v.m2_iptu), vagas_inclusas_area: num(v.vagas_inclusas_area), fora_da_curva: v.fora_da_curva,
  };
}

/**
 * buscar_predio (13.2; regra 11.5). Recebe: cliente e endereço. Devolve: até 5 prédios; quem foi achado pelo
 * endereço das vendas do ITBI (diferente do IPTU) leva endereco_vendas (correção de 19/12/2026).
 */
export async function searchBuilding(db: M2Client, endereco: string) {
  const { data, error } = await db.rpc("m2_buscar_predio_por_endereco", { texto: endereco });
  if (error) throw falha("prédios", error);
  return (data ?? []).map((p) => ({
    predio_id: p.predio_id, endereco: p.endereco, bairro: p.bairro, ano_construcao: p.ano_construcao, total_unidades: p.total_unidades,
    similaridade: Math.round(Number(p.similaridade) * 1000) / 1000,
    ...(p.endereco_vendas ? { endereco_vendas: p.endereco_vendas } : {}),
  }));
}

/** ficha_predio (13.2). Recebe: cliente e id. Devolve: prédio e plantas, ou nulo. */
export async function buildingFile(db: M2Client, predioId: string) {
  const [predio, plantas] = await Promise.all([
    db.from("m2_predios").select("id, logradouro, numero, numeros_imovel, ano_construcao, qtd_pavimentos, padrao_iptu, total_unidades_residenciais, vagas_cadastro_proprio, fator_predio, bairro:m2_bairros(nome, slug)").eq("id", predioId).maybeSingle(),
    db.from("m2_plantas").select("area_iptu_referencia, area_privativa, fator, selo, fonte_area, faixa_erro_pct, vagas_inclusas, quartos, qtd_unidades, especial").eq("predio_id", predioId).order("area_iptu_referencia"),
  ]);
  if (predio.error) throw falha("prédio", predio.error);
  if (plantas.error) throw falha("plantas", plantas.error);
  if (!predio.data) return null;
  const p = predio.data;
  const bairro = p.bairro as unknown as { nome: string; slug: string } | null;
  return {
    predio_id: p.id, endereco: `${p.logradouro}${p.numero ? `, ${p.numero}` : ""}`, numeros_imovel: p.numeros_imovel, bairro: bairro?.nome ?? null,
    ano_construcao: p.ano_construcao, qtd_pavimentos: p.qtd_pavimentos, padrao_iptu: p.padrao_iptu, total_unidades: p.total_unidades_residenciais,
    vagas_cadastro_proprio: p.vagas_cadastro_proprio, fator_predio: num(p.fator_predio),
    plantas: plantas.data.map((pl) => ({
      area_iptu: Number(pl.area_iptu_referencia), area_privativa: num(pl.area_privativa), fator: num(pl.fator), selo: pl.selo, fonte_area: pl.fonte_area,
      faixa_erro_pct: num(pl.faixa_erro_pct), vagas_inclusas: pl.vagas_inclusas, quartos: pl.quartos, qtd_unidades: pl.qtd_unidades, especial: pl.especial,
    })),
  };
}

/**
 * Somas do Censo 2022 no raio do prédio e na cidade (regra 11.26; épico 8.22). Recebe: cliente e prédio.
 * Devolve: as linhas de m2_entorno_predio (vazio se o prédio não tem setor).
 */
export async function buildingSurroundings(db: M2Client, predioId: string): Promise<SomaCenso[]> {
  const { data, error } = await db.rpc("m2_entorno_predio", { p_predio_id: predioId, p_raio_m: CENSO_RAIO_ENTORNO_M });
  if (error) throw falha("entorno do prédio", error);
  return (data ?? []) as SomaCenso[];
}

/**
 * Grupos do comércio com raio próprio (regra 11.27): os mercados (decisão do usuário, 21/12/2026). Os outros
 * grupos ficam no raio do comércio. (Hospital teve raio próprio no 8.31 e saiu no mesmo dia.)
 */
const RAIOS_PROPRIOS = { mercado: VIZINHANCA_RAIO_MERCADOS_M } as const;

/**
 * Escolas e comércio perto do prédio (regra 11.27; épicos 8.23, 8.25 e 8.31). Recebe: cliente e prédio. Devolve: a
 * resposta de m2_vizinhanca_predio nos raios da regra, com os estabelecimentos mais próximos com nome (8.25)
 * (nula se o prédio não tem coordenadas). Cada grupo com raio próprio (RAIOS_PROPRIOS) vem de mais uma chamada da
 * mesma função, sem mudar o banco: dela só se aproveitam a contagem e os mais próximos daquele grupo; o resto
 * segue no raio do comércio.
 */
export async function buildingNeighborhood(db: M2Client, predioId: string): Promise<VizinhancaRpc | null> {
  const proprios = Object.entries(RAIOS_PROPRIOS) as [keyof typeof RAIOS_PROPRIOS, number][];
  const [geral, ...extras] = await Promise.all([
    db.rpc("m2_vizinhanca_predio", {
      p_predio_id: predioId, p_raio_escolas_m: VIZINHANCA_RAIO_ESCOLAS_M, p_raio_comercio_m: VIZINHANCA_RAIO_COMERCIO_M, p_escolas_listadas: VIZINHANCA_ESCOLAS_LISTADAS, p_comercios_listados: VIZINHANCA_COMERCIOS_LISTADOS,
    }),
    // Escolas com raio 0 e nenhuma listada: estas chamadas só servem para o grupo do raio próprio.
    ...proprios.map(([, raio]) => db.rpc("m2_vizinhanca_predio", {
      p_predio_id: predioId, p_raio_escolas_m: 0, p_raio_comercio_m: raio, p_escolas_listadas: 0, p_comercios_listados: VIZINHANCA_COMERCIOS_LISTADOS,
    })),
  ]);
  if (geral.error) throw falha("vizinhança do prédio", geral.error);
  const v = (geral.data ?? null) as VizinhancaRpc | null;
  if (!v || !v.comercio_referencia) return v;
  const comercio = { ...(v.comercio ?? {}) };
  const proximos = { ...(v.comercio_proximos ?? {}) };
  for (const [i, [grupo]] of proprios.entries()) {
    const r = extras[i]!;
    if (r.error) throw falha(`${grupo} perto do prédio`, r.error);
    const m = (r.data ?? null) as VizinhancaRpc | null;
    delete comercio[grupo];
    delete proximos[grupo];
    if (m?.comercio?.[grupo]) comercio[grupo] = m.comercio[grupo];
    if (m?.comercio_proximos?.[grupo]?.length) proximos[grupo] = m.comercio_proximos[grupo];
  }
  return { ...v, comercio, comercio_proximos: proximos, raio_mercados_m: VIZINHANCA_RAIO_MERCADOS_M };
}

/**
 * Ocorrências registradas perto do prédio (regra 11.28; épico 8.24). Recebe: cliente e prédio. Devolve: a
 * resposta de m2_ocorrencias_predio (nula sem carga ou com o prédio fora dela).
 */
export async function buildingOccurrences(db: M2Client, predioId: string): Promise<OcorrenciasRpc | null> {
  const { data, error } = await db.rpc("m2_ocorrencias_predio", { p_predio_id: predioId });
  if (error) throw falha("ocorrências do prédio", error);
  return (data ?? null) as OcorrenciasRpc | null;
}

/** vendas_predio (13.2). Recebe: cliente, prédio e meses. Devolve: as vendas da janela, da mais recente. */
export async function buildingSales(db: M2Client, predioId: string, meses: number | null, agora = new Date()) {
  // meses nulo: todas as vendas registradas do prédio (história do prédio, 8.21), sem filtro de data.
  const desde = meses === null ? null : monthsBefore(agora, meses);
  const linhas = await todas<LinhaVenda>(
    (de, ate) => (desde ? db.from("m2_vendas_consolidadas").select(CAMPOS_VENDA).eq("predio_id", predioId).gte("data_transacao", desde) : db.from("m2_vendas_consolidadas").select(CAMPOS_VENDA).eq("predio_id", predioId))
      .order("data_transacao", { ascending: false }).order("id").range(de, ate) as never,
    "vendas do prédio",
  );
  return linhas.map(toVenda);
}

/**
 * m2_bairro (13.2; 11.17): estatística calculada no banco (m2_mediana_bairro; antes, trazer as vendas
 * da janela levava até 6 s). Recebe: cliente, slug, meses e quartos (opcional: quartos da planta).
 * Devolve: o resumo da 11.17 e o pct_cobertura da última foto — ou nulo se o slug não existe.
 */
export async function neighborhoodStats(db: M2Client, slug: string, meses: number, quartos: number | null) {
  const { data, error } = await db.rpc("m2_mediana_bairro", { bairro_slug: slug, janela_meses: meses, quartos: quartos as never });
  if (error) throw falha("mediana do bairro", error);
  const r = data?.[0];
  if (!r) return null;
  const b = await db.from("m2_bairros").select("id").eq("slug", slug).single();
  if (b.error) throw falha("bairro", b.error);
  const { data: cobertura, error: erroCobertura } = await db.from("m2_cobertura_bairros").select("pct_cobertura").eq("bairro_id", b.data.id).order("calculado_em", { ascending: false }).limit(1).maybeSingle();
  if (erroCobertura) throw falha("cobertura", erroCobertura);
  return {
    bairro: r.bairro, mediana_m2_privativo: num(r.mediana_m2_privativo), p25: num(r.p25), p75: num(r.p75), n_vendas: r.n_vendas,
    distribuicao_selos: (r.distribuicao_selos ?? {}) as Record<string, number>, com_vagas_inclusas: r.com_vagas_inclusas,
    pct_cobertura: cobertura ? Number(cobertura.pct_cobertura) : null,
  };
}

/**
 * Dados para comparaveis (13.2). Recebe: cliente, prédio, área informada (opcional), meses.
 * Devolve: o prédio de referência, a área usada (informada ou da planta com mais unidades) e as
 * candidatas do mesmo bairro na janela e na faixa de área — ou nulo se o prédio não existe.
 */
export async function comparableCandidates(db: M2Client, predioId: string, area: number | null, meses: number, faixa: number, agora = new Date()) {
  const { data: p, error } = await db.from("m2_predios").select("id, logradouro, bairro_id, ano_construcao").eq("id", predioId).maybeSingle();
  if (error) throw falha("prédio", error);
  if (!p) return null;
  let areaRef = area;
  let origemArea: "informada" | "planta_mais_comum" = "informada";
  if (areaRef === null) {
    const { data: pl, error: erroPlanta } = await db.from("m2_plantas").select("area_privativa, selo").eq("predio_id", predioId).not("area_privativa", "is", null)
      .order("qtd_unidades", { ascending: false }).limit(1).maybeSingle();
    if (erroPlanta) throw falha("a planta de referência", erroPlanta);
    areaRef = pl ? Number(pl.area_privativa) : null;
    origemArea = "planta_mais_comum";
  }
  if (areaRef === null) return { predio: p, areaRef: null, origemArea, candidatas: [] as Candidata[] };
  const desde = monthsBefore(agora, meses);
  const linhas = await todas<LinhaVenda & { predio_id: string; predio: { logradouro: string; numero: number | null; ano_construcao: number | null } }>(
    (de, ate) => db.from("m2_vendas_consolidadas")
      .select(`${CAMPOS_VENDA}, predio_id, predio:m2_predios!inner(logradouro, numero, ano_construcao, bairro_id)`)
      .eq("predio.bairro_id", p.bairro_id).gte("data_transacao", desde)
      .gte("area_privativa", areaRef! * (1 - faixa)).lte("area_privativa", areaRef! * (1 + faixa))
      .order("id").range(de, ate) as never,
    "comparáveis",
  );
  const candidatas: Candidata[] = linhas.map((v) => ({ ...toVenda(v), predio_id: v.predio_id, logradouro: v.predio.logradouro, numero: v.predio.numero, ano_construcao: v.predio.ano_construcao }));
  return { predio: p, areaRef, origemArea, candidatas };
}

/** atualizado_em (13.2): fim da última calibração concluída, ou nulo. */
export async function lastCalibration(db: M2Client): Promise<string | null> {
  const { data, error } = await db.from("m2_execucoes_ingestao").select("concluida_em").eq("rotina", "calibracao").eq("status", "concluida")
    .order("concluida_em", { ascending: false }).limit(1).maybeSingle();
  if (error) throw falha("a última calibração", error);
  return data?.concluida_em ?? null;
}

/**
 * Cobertura atual dos bairros (ferramenta sobre): última foto de cada bairro, pela m2_cobertura_atual.
 * Recebe: cliente service role. Devolve: uma linha por bairro (10 no máximo).
 */
export async function currentCoverage(db: M2Client) {
  const { data, error } = await db.rpc("m2_cobertura_atual");
  if (error) throw falha("cobertura", error);
  return data ?? [];
}

/**
 * Data da venda mais recente da base (ferramenta sobre: mostra quão atual é o ITBI carregado).
 * Usa o índice de data_transacao. Recebe: cliente service role. Devolve: a data (AAAA-MM-DD) ou nulo.
 */
export async function latestSaleDate(db: M2Client): Promise<string | null> {
  const { data, error } = await db.from("m2_vendas_consolidadas").select("data_transacao").order("data_transacao", { ascending: false }).limit(1).maybeSingle();
  if (error) throw falha("última venda", error);
  return data?.data_transacao ?? null;
}

// ---------------------------------------------------------------------------
// Épico 8.21 (regra 11.25): avaliação do apartamento, IPCA, margem, liquidez e história do prédio.
// ---------------------------------------------------------------------------

/**
 * Série do IPCA (m2_ipca). Recebe: cliente. Devolve: os meses com o índice, do mais antigo; vazia se a
 * tabela ainda não existe ou falhou (a correção vira fator 1 e os valores saem como declarados).
 */
export async function ipcaSeries(db: M2Client): Promise<Indice[]> {
  try {
    const { data, error } = await db.from("m2_ipca").select("mes, indice").order("mes");
    if (error) throw error;
    return (data ?? []).map((i) => ({ mes: i.mes, indice: Number(i.indice) }));
  } catch (erro) {
    console.error(`IPCA indisponível: ${(erro as Error).message}`);
    return [];
  }
}

/** Prédio e plantas como a avaliação precisa deles. Recebe: cliente e id. Devolve: os dois, ou nulo. */
export async function appraisalBuilding(db: M2Client, predioId: string) {
  const [predio, plantas] = await Promise.all([
    db.from("m2_predios").select("id, logradouro, numero, bairro_id, ano_construcao, qtd_pavimentos, total_unidades_residenciais, bairro:m2_bairros(nome, slug)").eq("id", predioId).maybeSingle(),
    db.from("m2_plantas").select("id, area_privativa, selo, qtd_unidades, especial, quartos").eq("predio_id", predioId).order("area_iptu_referencia"),
  ]);
  if (predio.error) throw falha("prédio", predio.error);
  if (plantas.error) throw falha("plantas", plantas.error);
  if (!predio.data) return null;
  const p = predio.data;
  const bairro = p.bairro as unknown as { nome: string; slug: string } | null;
  return {
    predio: {
      id: p.id, endereco: `${p.logradouro}${p.numero ? `, ${p.numero}` : ""}`, logradouro: p.logradouro, bairro_id: p.bairro_id, bairro: bairro?.nome ?? null,
      ano_construcao: p.ano_construcao, qtd_pavimentos: p.qtd_pavimentos, total_unidades: p.total_unidades_residenciais,
    },
    plantas: (plantas.data ?? []).map((pl) => ({
      id: pl.id, area_privativa: num(pl.area_privativa), selo: pl.selo as string, qtd_unidades: pl.qtd_unidades, especial: pl.especial, quartos: pl.quartos,
    })),
  };
}

/** Unidades do prédio com a planta (para achar a planta de "apto 52"). Paginado. */
export async function buildingUnits(db: M2Client, predioId: string) {
  return todas<{ complemento: string | null; planta_id: string | null }>(
    (de, ate) => db.from("m2_unidades").select("complemento, planta_id").eq("predio_id", predioId).order("id").range(de, ate) as never,
    "unidades do prédio",
  );
}

type Anuncio = { nome_condominio: string | null; planta_id: string | null; preco_pedido: number | null; area_privativa: number | null; finalidade?: string | null; coletado_em?: string | null };

/** Anúncios casados com o prédio (nome do condomínio e preço pedido). Paginado. */
export async function buildingListings(db: M2Client, predioId: string): Promise<Anuncio[]> {
  return todas<Anuncio>(
    (de, ate) => db.from("m2_anuncios").select("nome_condominio, planta_id, preco_pedido, area_privativa, finalidade, coletado_em").eq("predio_id", predioId).order("id").range(de, ate) as never,
    "anúncios do prédio",
  );
}

/**
 * Nome do prédio pelos anúncios (história, 8.21; regra 11.32): o nome de condomínio mais frequente nos anúncios
 * casados com ele, se aparecer em pelo menos NOME_PREDIO_MIN_ANUNCIOS e nenhum outro nome empatar.
 * Recebe: os anúncios. Devolve: o nome ou nulo (na dúvida, sem nome). O nome conferido vale antes deste.
 */
export function buildingName(anuncios: readonly Pick<Anuncio, "nome_condominio">[]): string | null {
  const contagem = new Map<string, number>();
  for (const a of anuncios) {
    const nome = a.nome_condominio?.trim();
    if (nome) contagem.set(nome, (contagem.get(nome) ?? 0) + 1);
  }
  const [primeiro, segundo] = [...contagem.entries()].sort((a, b) => b[1] - a[1]);
  // 11.32: um anúncio só já trouxe o nome de outro prédio; empate não diz qual é o certo.
  if (!primeiro || primeiro[1] < NOME_PREDIO_MIN_ANUNCIOS || (segundo && segundo[1] === primeiro[1])) return null;
  return primeiro[0];
}

/** Prédio conferido (regra 11.32): nome, autoria e anos da obra, com a fonte. */
export type Conferido = { nome: string; autoria: string; ano_inicio: number; ano_fim: number | null; fonte: string };

/** Registro conferido do prédio (11.32). Recebe: cliente e prédio. Devolve: o registro ou nulo. */
export async function verifiedBuilding(db: M2Client, predioId: string): Promise<Conferido | null> {
  const { data, error } = await db.from("m2_predios_conferidos").select("nome, autoria, ano_inicio, ano_fim, fonte").eq("predio_id", predioId).maybeSingle();
  if (error) throw falha("prédio conferido", error);
  return data && data.nome && data.autoria ? (data as Conferido) : null;
}

/**
 * Prédios conferidos com endereço e bairro, para a `sobre` (11.32: buscar por autoria sem ferramenta nova).
 * Recebe: cliente. Devolve: a lista em ordem de nome (são poucos: bem abaixo do max_rows).
 */
export async function verifiedBuildings(db: M2Client) {
  const { data, error } = await db.from("m2_predios_conferidos")
    .select("predio_id, nome, autoria, ano_inicio, ano_fim, predio:m2_predios(logradouro, numero, bairro:m2_bairros(nome))").order("nome");
  if (error) throw falha("prédios conferidos", error);
  return ((data ?? []) as unknown as (Conferido & { predio_id: string; predio: { logradouro: string; numero: number | null; bairro: { nome: string } | null } | null })[])
    .filter((c) => c.predio_id && c.nome && c.autoria)
    .map((c) => ({
      predio_id: c.predio_id, nome: c.nome,
      endereco: c.predio ? titleCase(`${c.predio.logradouro}${c.predio.numero ? `, ${c.predio.numero}` : ""}`) : null,
      bairro: c.predio?.bairro?.nome ?? null, autoria: c.autoria, anos: yearsLabel(c),
    }));
}

/** Anos da obra por extenso curto: "1952 a 1959" ou "1957". */
export function yearsLabel(c: Pick<Conferido, "ano_inicio" | "ano_fim">): string {
  return c.ano_fim && c.ano_fim !== c.ano_inicio ? `${c.ano_inicio} a ${c.ano_fim}` : String(c.ano_inicio);
}

/**
 * Registros de tombamento do prédio na carga ativa (regra 11.33). Recebe: cliente e prédio.
 * Devolve: { referencia, linhas } ou nulo sem carga ativa.
 */
export async function buildingHeritage(db: M2Client, predioId: string): Promise<{ referencia: string | null; linhas: TombamentoLinha[] } | null> {
  const ativa = await db.from("m2_cargas_vizinhanca").select("carga, referencia").eq("fonte", "tombamento").maybeSingle();
  if (ativa.error) throw falha("carga do tombamento", ativa.error);
  if (!ativa.data?.carga) return null;
  const { data, error } = await db.from("m2_tombamentos_predio")
    .select("situacao, conpresp_resolucao, conpresp_ano, condephaat_resolucao, condephaat_ano, iphan_resolucao, iphan_ano, link")
    .eq("carga", ativa.data.carga).eq("predio_id", predioId).order("identificador");
  if (error) throw falha("tombamento do prédio", error);
  return { referencia: ativa.data.referencia ?? null, linhas: (data ?? []) as TombamentoLinha[] };
}

/** Lotes de ids para filtros `.in(...)` (o filtro vai na URL: no máximo LOTE_IN_IDS por chamada). */
function lotes<T>(ids: readonly T[]): T[][] {
  const r: T[][] = [];
  for (let i = 0; i < ids.length; i += LOTE_IN_IDS) r.push(ids.slice(i, i + LOTE_IN_IDS));
  return r;
}

/**
 * Tombados do bairro na carga ativa (regra 11.33; épico 8.36), com o nome e as vendas da janela de cada prédio.
 * Recebe: cliente, slug do bairro, meses e a data de hoje. Devolve: { referencia, linhas, nomes, vendas }, ou nulo
 * sem carga ativa. O nome é o conferido (11.32) ou o de 2+ anúncios que concordam; sem nenhum dos dois, fica sem.
 */
export async function neighborhoodHeritage(db: M2Client, slug: string, meses: number, agora = new Date()) {
  const ativa = await db.from("m2_cargas_vizinhanca").select("carga, referencia").eq("fonte", "tombamento").maybeSingle();
  if (ativa.error) throw falha("carga do tombamento", ativa.error);
  if (!ativa.data?.carga) return null;
  const carga = ativa.data.carga;
  const brutas = await todas<TombamentoLinha & { predio_id: string; predio: { logradouro: string; numero: number | null } | null }>(
    (de, ate) => db.from("m2_tombamentos_predio")
      .select("predio_id, situacao, conpresp_resolucao, conpresp_ano, condephaat_resolucao, condephaat_ano, iphan_resolucao, iphan_ano, link, predio:m2_predios!inner(logradouro, numero, bairro:m2_bairros!inner(slug))")
      .eq("carga", carga).eq("predio.bairro.slug", slug).order("predio_id").order("identificador").range(de, ate) as never,
    "tombados do bairro",
  );
  const linhas: TombamentoBairroLinha[] = brutas.map(({ predio, ...l }) => ({ ...l, endereco: predio ? titleCase(`${predio.logradouro}${predio.numero ? `, ${predio.numero}` : ""}`) : "" }));
  const ids = [...new Set(linhas.map((l) => l.predio_id))];
  const nomes = new Map<string, string>();
  const vendas = new Map<string, { vendas: number; ultima_venda: string | null }>();
  const desde = monthsBefore(agora, meses);
  for (const lote of lotes(ids)) {
    const conferidos = await db.from("m2_predios_conferidos").select("predio_id, nome").in("predio_id", lote);
    if (conferidos.error) throw falha("prédios conferidos", conferidos.error);
    for (const c of conferidos.data ?? []) if (c.nome) nomes.set(c.predio_id, c.nome);
    const anuncios = await todas<{ predio_id: string; nome_condominio: string | null }>(
      (de, ate) => db.from("m2_anuncios").select("predio_id, nome_condominio").in("predio_id", lote).order("id").range(de, ate) as never, "anúncios dos tombados");
    for (const id of lote) {
      if (nomes.has(id)) continue;
      const nome = buildingName(anuncios.filter((a) => a.predio_id === id));
      if (nome) nomes.set(id, nome);
    }
    const linhasVenda = await todas<{ predio_id: string; data_transacao: string }>(
      (de, ate) => db.from("m2_vendas_consolidadas").select("predio_id, data_transacao").in("predio_id", lote).gte("data_transacao", desde).order("id").range(de, ate) as never,
      "vendas dos tombados");
    for (const v of linhasVenda) {
      const atual = vendas.get(v.predio_id) ?? { vendas: 0, ultima_venda: null };
      vendas.set(v.predio_id, { vendas: atual.vendas + 1, ultima_venda: !atual.ultima_venda || v.data_transacao > atual.ultima_venda ? v.data_transacao : atual.ultima_venda });
    }
  }
  return { referencia: ativa.data.referencia ?? null, linhas, nomes, vendas };
}

/**
 * Anúncios de venda com preço e planta do bairro, coletados desde `desde` (margem do bairro, 11.25). Paginado.
 * Recebe: cliente, bairro e data. Devolve: planta, preço pedido e área.
 */
export async function neighborhoodListings(db: M2Client, bairroId: number, desde: string) {
  return todas<Anuncio>(
    (de, ate) => db.from("m2_anuncios").select("planta_id, preco_pedido, area_privativa, finalidade, coletado_em, nome_condominio, predio:m2_predios!inner(bairro_id)")
      .eq("predio.bairro_id", bairroId).eq("finalidade", "venda").not("planta_id", "is", null).not("preco_pedido", "is", null)
      .gte("coletado_em", desde).order("id").range(de, ate) as never,
    "anúncios do bairro",
  );
}

/**
 * Vendas de várias plantas na janela (margem: m² fechado de cada planta anunciada). Lotes de LOTE_IN_IDS ids
 * (o filtro .in vai na URL). Recebe: cliente, plantas e data. Devolve: as vendas.
 */
export async function plantSales(db: M2Client, plantaIds: readonly string[], desde: string) {
  const vendas: (VendaMcp & { planta_id: string | null })[] = [];
  for (let i = 0; i < plantaIds.length; i += LOTE_IN_IDS) {
    const lote = plantaIds.slice(i, i + LOTE_IN_IDS);
    const linhas = await todas<LinhaVenda>(
      (de, ate) => db.from("m2_vendas_consolidadas").select(CAMPOS_VENDA).in("planta_id", lote).gte("data_transacao", desde).order("id").range(de, ate) as never,
      "vendas das plantas",
    );
    vendas.push(...linhas.map(toVenda));
  }
  return vendas;
}

// ---------------------------------------------------------------------------
// Épico 8.38 (regra 11.34): calculadora de venda só com rua e bairro.
// ---------------------------------------------------------------------------

/** Ruas com prédios na base pelo nome digitado (m2_buscar_rua). Recebe: cliente, texto e bairro (opcional). Devolve: até 5 ruas. */
export async function searchStreet(db: M2Client, texto: string, bairroSlug: string | null) {
  const { data, error } = await db.rpc("m2_buscar_rua", { p_texto: texto, ...(bairroSlug ? { p_bairro_slug: bairroSlug } : {}) });
  if (error) throw falha("ruas", error);
  return data ?? [];
}

/** Prédios de uma rua num bairro, pelo número. Recebe: cliente, logradouro (como no banco) e slug. Devolve: id, número e ano. */
export async function streetBuildings(db: M2Client, logradouro: string, bairroSlug: string) {
  return todas<{ id: string; numero: number | null; ano_construcao: number | null }>(
    (de, ate) => db.from("m2_predios").select("id, numero, ano_construcao, bairro:m2_bairros!inner(slug)").eq("logradouro", logradouro).eq("bairro.slug", bairroSlug).order("numero").order("id").range(de, ate) as never,
    "prédios da rua",
  );
}

/**
 * Vendas de tamanho parecido na rua ou no bairro. Recebe: cliente, slug, logradouro (nulo: o bairro todo), área, meses e a
 * faixa da área (fração). Devolve: as vendas com a planta e o endereço do prédio.
 */
export async function areaSales(db: M2Client, bairroSlug: string, logradouro: string | null, area: number, meses: number, faixa: number, agora = new Date()) {
  const desde = monthsBefore(agora, meses);
  const linhas = await todas<LinhaVenda & { predio: { logradouro: string; numero: number | null } }>(
    (de, ate) => {
      const q = db.from("m2_vendas_consolidadas").select(`${CAMPOS_VENDA}, predio:m2_predios!inner(logradouro, numero, bairro:m2_bairros!inner(slug))`)
        .eq("predio.bairro.slug", bairroSlug).gte("data_transacao", desde).gte("area_privativa", area * (1 - faixa)).lte("area_privativa", area * (1 + faixa));
      return (logradouro ? q.eq("predio.logradouro", logradouro) : q).order("id").range(de, ate) as never;
    },
    "vendas da rua ou do bairro",
  );
  return linhas.map((v) => ({ ...toVenda(v), endereco: `${v.predio.logradouro}${v.predio.numero ? `, ${v.predio.numero}` : ""}` }));
}
