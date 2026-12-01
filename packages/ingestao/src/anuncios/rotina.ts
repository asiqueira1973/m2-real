/**
 * Rotina coleta-anuncios (seção 4.4; épico 8.5).
 * Fluxo: prioridade (11.13) → até COLETA_MAX_PREDIOS prédios (ou os prédios da fila de calibração, 11.24) → busca restrita à allowlist → até 5 páginas por
 * prédio lidas só em markdown (1 crédito; épico 8.15) → campos da 13.3 extraídos pelo Claude →
 * allowlist de campos → casamento (11.8) → gravação → ultima_coleta_em. Para de ler páginas no
 * teto ANUNCIO_MAX_PAGINAS_EXECUCAO (seção 17). Para no teto de créditos e conclui (seção 17); prédio com erro de API é pulado
 * sem atualizar ultima_coleta_em (seção 12). Execução registrada com fonte "anuncio" (runRoutine).
 */
import Anthropic, { AnthropicError } from "@anthropic-ai/sdk";
import type { M2Client } from "@m2-real/db/server";
import { ANUNCIO_MAX_PAGINAS_PADRAO, CASAMENTO_SIMILARIDADE_MINIMA, COLETA_MAX_BUSCAS_NOME, COLETA_MAX_PREDIOS, COLETA_RECOLETA_DIAS, COLETA_RESULTADOS_POR_PREDIO, FIRECRAWL_MAX_CREDITOS_PADRAO, LOTE_IN_IDS, PRIORIDADE_JANELA_MESES } from "../config/regras.js";
import { fetchAllPages } from "../calibracao/dados.js";
import { decadeOf, groupFor, type FatorReferencia } from "../calibracao/fatores.js";
import { loadReferenceFactors } from "../calibracao/plantas.js";
import { runRoutine, supabaseExecutionStore } from "../shared/execucao.js";
import { withRetry, type RetryOptions } from "../shared/retry.js";
import { casarAnuncio, type Casamento, type PlantaDoPredio } from "./casamento.js";
import { allowedDomain, scrapeFilter, siteFilter, urlKey } from "./dominios.js";
import { CAMPOS_EXTRAIDOS, checkTotalArea, type AnuncioExtraido } from "./extracao.js";
import { createFirecrawl, ErroFirecrawl, TetoDeCreditos, type Firecrawl } from "./firecrawl.js";
import { isDiscardableReadError, lerAnuncio, type LeitorClaude } from "./leitor.js";
import { collectionPriority, pickBuildings, type SeloPlanta } from "./prioridade.js";

/** Colunas de m2_anuncios que a coleta grava (7.2). O teste confere que a linha não tem outras. */
export const COLUNAS_ANUNCIO = [
  "url", "dominio", "execucao_id", ...CAMPOS_EXTRAIDOS,
  "predio_id", "planta_id", "status_casamento", "confianca_casamento", "coletado_em",
] as const;

export interface ColetaOptions {
  apiKey: string;
  /** ANTHROPIC_API_KEY (épico 8.15: a extração da 13.3 é do Claude). */
  anthropicApiKey?: string;
  maxCreditos?: number;
  /** ANUNCIO_MAX_PAGINAS_EXECUCAO (seção 17): páginas lidas pelo Claude por execução. */
  maxDocumentos?: number;
  /** chave_predio de um prédio específico (testes e evidência do critério). */
  predio?: string;
  /** Épico 8.20 (regra 11.24): ids dos prédios da fila de calibração; substitui a escolha pela prioridade. */
  predioIds?: readonly string[];
  /** Épico 8.20: nome da rotina gravado na execução ("coleta-fila" quando vem da fila). */
  rotina?: "coleta-anuncios" | "coleta-fila";
  firecrawl?: Firecrawl;
  claude?: LeitorClaude;
  agora?: () => Date;
}

interface PredioAlvo {
  id: string;
  logradouro: string;
  numero: number | null;
  /** Números do prédio no IPTU (numero e numeros_imovel), para o filtro de vizinhos (8.16). */
  numeros: number[];
  bairro: string;
  /** Épico 8.16: preenchido na busca dirigida pelo nome do condomínio (prédio com planta indicativa). */
  nomeCondominio?: string;
}

/**
 * Monta a linha de m2_anuncios só com as colunas permitidas (princípio 4; critério do 8.5).
 * Recebe: URL, domínio, execução, campos extraídos e o casamento. Devolve: o objeto do upsert.
 */
export function buildAnuncioRow(url: string, dominio: string, execucaoId: string, a: AnuncioExtraido, c: Casamento, agora: Date) {
  const linha: Record<(typeof COLUNAS_ANUNCIO)[number], unknown> = {
    url,
    dominio,
    execucao_id: execucaoId,
    fonte: a.fonte,
    logradouro_extraido: a.logradouro_extraido,
    numero_extraido: a.numero_extraido,
    nome_condominio: a.nome_condominio,
    finalidade: a.finalidade,
    area_privativa: a.area_privativa,
    area_privativa_min: a.area_privativa_min,
    area_privativa_max: a.area_privativa_max,
    quartos: a.quartos,
    vagas: a.vagas,
    andar: a.andar,
    preco_pedido: a.preco_pedido,
    predio_id: c.predioId,
    planta_id: c.plantaId,
    status_casamento: c.status,
    confianca_casamento: c.confianca,
    coletado_em: agora.toISOString(),
  };
  return linha;
}

/**
 * Texto da busca (8.5): "<logradouro sem o tipo>, <número>" <bairro> São Paulo + filtro de sites.
 * Sem o tipo ("RUA"), a frase exata pega "R Joaquim Antunes, 577" e "Rua Joaquim Antunes, 577".
 */
export function searchQuery(p: PredioAlvo): string {
  const semTipo = p.logradouro.replace(/^(RUA|AVENIDA|ALAMEDA|PRACA|TRAVESSA|LARGO|ESTRADA|VIELA)\s+/, "");
  const nome = semTipo.toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase());
  return `"${nome}${p.numero ? `, ${p.numero}` : ""}" ${p.bairro} São Paulo ${siteFilter()}`;
}

/**
 * Texto da busca dirigida (épico 8.16; regra 11.13): "<nome do condomínio>" <bairro> São Paulo + filtro
 * de sites. Usada uma vez por prédio com planta indicativa, para achar a 2ª evidência da planta.
 */
export function nameQuery(p: { nomeCondominio: string; bairro: string }): string {
  return `"${p.nomeCondominio.replace(/"/g, "")}" ${p.bairro} São Paulo ${siteFilter()}`;
}

/**
 * Executa a coleta. Recebe: cliente service role e opções. Devolve: id da execução e contagens.
 */
export async function runAdsCollection(db: M2Client, opts: ColetaOptions) {
  const agora = opts.agora ?? (() => new Date());
  const maxCreditos = opts.maxCreditos ?? FIRECRAWL_MAX_CREDITOS_PADRAO;
  const maxDocumentos = opts.maxDocumentos ?? ANUNCIO_MAX_PAGINAS_PADRAO;
  const fc = opts.firecrawl ?? createFirecrawl({ apiKey: opts.apiKey, maxCreditos });
  let claude = opts.claude;
  const leitor = (): LeitorClaude => (claude ??= new Anthropic({ apiKey: opts.anthropicApiKey }));

  return runRoutine(supabaseExecutionStore(db), opts.rotina ?? "coleta-anuncios", "anuncio", null, async (exec) => {
    // 8.20: os créditos gastos ficam registrados mesmo se a rodada falhar (teto do dia da fila, 11.24).
    exec.creditosFirecrawl = () => fc.creditosUsados();
    // 11.10: fatores de referência lidos uma vez por execução (prioridade de partida e casamento).
    let lidos: Promise<FatorReferencia[]> | null = null;
    const fatores = () => (lidos ??= loadReferenceFactors(db));
    // 8.16: buscas pelo nome do condomínio primeiro (2ª evidência de plantas indicativas), depois os endereços.
    // 8.20: os prédios da fila (11.24) vêm prontos; sem eles, a escolha pela prioridade (11.13) vale para a rodada manual.
    const alvos = opts.predioIds ? await buildingsByIds(db, opts.predioIds)
      : opts.predio ? await buildingByKey(db, opts.predio) : await prioritizedBuildings(db, agora(), await fatores());
    // 8.16: páginas raspadas nos últimos COLETA_RECOLETA_DIAS não são raspadas de novo (nem nesta rodada).
    const conhecidas = await loadKnownUrls(db, agora());
    let paginas = 0;
    let gravados = 0;
    let descartados = 0;
    let filtradas = 0;
    let concluidos = 0;
    let pulados = 0;
    let buscasNome = 0;
    let parouNoTeto = false;
    let parouNoTetoClaude = false;

    for (const alvo of alvos) {
      try {
        if (paginas >= maxDocumentos) throw new TetoDeDocumentos(); // seção 17: nem a busca é paga
        const query = alvo.nomeCondominio ? nameQuery({ nomeCondominio: alvo.nomeCondominio, bairro: alvo.bairro }) : searchQuery(alvo);
        const resultados = await fc.buscar(query, COLETA_RESULTADOS_POR_PREDIO);
        for (const r of resultados) {
          const dominio = allowedDomain(r.url);
          if (!dominio) { descartados++; continue; } // fora da allowlist: nunca é raspado
          // 8.16: listagem, prédio vizinho ou página já raspada saem antes do scrape (sem crédito).
          if (scrapeFilter(r.url, alvo, conhecidas)) { descartados++; filtradas++; continue; }
          // Seção 17: no teto de páginas do Claude a rodada para como no teto de créditos (o prédio
          // fica sem ultima_coleta_em e volta na próxima).
          if (paginas >= maxDocumentos) throw new TetoDeDocumentos();
          const markdown = await fc.lerMarkdown(r.url); // 8.15: só o markdown, 1 crédito
          paginas++; // só conta depois do scrape: se o teto parar a rodada aqui, a página não foi raspada
          const chave = urlKey(r.url);
          if (chave) conhecidas.add(chave);
          let extraido: AnuncioExtraido | null;
          try {
            extraido = await lerAnuncio(leitor(), markdown);
          } catch (erro) {
            // Erro permanente da API (4xx que não seja 408/409/429) ou saída inválida: descarta só a
            // página. Erro transitório sobe e pula o prédio, que volta na próxima rodada (seção 12).
            if (!isDiscardableReadError(erro)) throw erro;
            console.warn(`Página ignorada pela Claude API (${r.url}): ${(erro as Error).message}`);
            descartados++;
            continue;
          }
          const anuncio = checkTotalArea(extraido, markdown); // 13.3: área total nunca vira área privativa
          if (!anuncio) { descartados++; continue; } // "outro" ou sem área (13.3; seção 12)
          const casamento = await matchAd(db, anuncio, fatores);
          if ((await saveAd(db, buildAnuncioRow(r.url, dominio, exec.id, anuncio, casamento, agora()))) === "gravado") gravados++;
          else descartados++; // regra 11.11: anúncio casado à mão fica como o admin deixou
        }
        // 11.13: a busca por endereço marca ultima_coleta_em; a busca pelo nome (8.16) marca busca_nome_em,
        // para rodar uma vez só por prédio.
        const coluna = alvo.nomeCondominio ? { busca_nome_em: agora().toISOString() } : { ultima_coleta_em: agora().toISOString() };
        await withRetry(() => db.from("m2_predios").update(coluna).eq("id", alvo.id), "Falha ao marcar a coleta do prédio");
        if (alvo.nomeCondominio) buscasNome++;
        else concluidos++;
      } catch (erro) {
        if (erro instanceof TetoDeCreditos) { parouNoTeto = true; break; }
        if (erro instanceof TetoDeDocumentos) { parouNoTetoClaude = true; break; }
        if (erro instanceof ErroFirecrawl || erro instanceof AnthropicError) {
          pulados++;
          console.warn(`Prédio ${alvo.id} pulado: ${(erro as Error).message}`);
          continue;
        }
        throw erro;
      }
    }

    const porNome = alvos.filter((a) => a.nomeCondominio).length;
    console.log(
      `Coleta de anúncios: ${concluidos} de ${alvos.length - porNome} prédios coletados pelo endereço e ${buscasNome} de ${porNome} buscas pelo nome do condomínio; ` +
        `${pulados} pulados por erro da API; ${filtradas} páginas filtradas antes do scrape; ` +
        `${paginas} páginas raspadas e lidas pelo Claude (teto ${maxDocumentos}${parouNoTetoClaude ? ", parou no teto" : ""}), ` +
        `${gravados} gravadas, ${descartados} descartadas; ` +
        `créditos do Firecrawl: ${fc.creditosUsados()} de ${maxCreditos}${parouNoTeto ? " (parou no teto)" : ""}.`,
    );
    return { linhasLidas: paginas, linhasGravadas: gravados, linhasDescartadas: descartados, creditosFirecrawl: fc.creditosUsados() };
  });
}

/** Teto ANUNCIO_MAX_PAGINAS_EXECUCAO atingido (seção 17): a rodada para e conclui. */
class TetoDeDocumentos extends Error {}

/** Números do prédio no IPTU, sem repetição (numero e numeros_imovel). */
function buildingNumbers(numero: number | null, numerosImovel: number[] | null): number[] {
  return [...new Set([...(numero !== null ? [numero] : []), ...(numerosImovel ?? [])])];
}

/** Prédio pela chave (opção --predio). */
async function buildingByKey(db: M2Client, chave: string): Promise<PredioAlvo[]> {
  const { data, error } = await db.from("m2_predios").select("id, logradouro, numero, numeros_imovel, bairro:m2_bairros(nome)").eq("chave_predio", chave).maybeSingle();
  if (error || !data) throw new Error(`Prédio ${chave} não encontrado.`);
  return [{
    id: data.id, logradouro: data.logradouro, numero: data.numero, numeros: buildingNumbers(data.numero, data.numeros_imovel),
    bairro: (data.bairro as unknown as { nome: string }).nome,
  }];
}

/**
 * Épico 8.20 (regra 11.24): prédios da fila de calibração, na ordem dada. Em lotes de LOTE_IN_IDS
 * (o filtro .in vai na URL do PostgREST). Recebe: cliente e ids. Devolve: os alvos da coleta.
 */
async function buildingsByIds(db: M2Client, ids: readonly string[]): Promise<PredioAlvo[]> {
  const lidos = new Map<string, PredioAlvo>();
  for (let i = 0; i < ids.length; i += LOTE_IN_IDS) {
    const lote = ids.slice(i, i + LOTE_IN_IDS);
    const data = await withRetry(
      () => db.from("m2_predios").select("id, logradouro, numero, numeros_imovel, bairro:m2_bairros(nome)").in("id", lote),
      "Falha ao ler os prédios da fila",
    );
    for (const p of data ?? []) {
      lidos.set(p.id, {
        id: p.id, logradouro: p.logradouro, numero: p.numero, numeros: buildingNumbers(p.numero, p.numeros_imovel),
        bairro: (p.bairro as unknown as { nome: string }).nome,
      });
    }
  }
  return ids.map((id) => lidos.get(id)).filter((p): p is PredioAlvo => p !== undefined);
}

/**
 * Épico 8.16: URLs já raspadas nos últimos COLETA_RECOLETA_DIAS (chaves de urlKey), para o filtro
 * antes do scrape. Leitura paginada (o max_rows do PostgREST corta em silêncio).
 * Recebe: cliente e o instante. Devolve: o conjunto de chaves (a rotina acrescenta as desta rodada).
 */
async function loadKnownUrls(db: M2Client, agora: Date): Promise<Set<string>> {
  const desde = new Date(agora.getTime() - COLETA_RECOLETA_DIAS * 86_400_000).toISOString();
  const linhas = await fetchAllPages<{ id: string; url: string }>(
    (de, ate) => db.from("m2_anuncios").select("id, url").gte("coletado_em", desde).order("id").range(de, ate),
    "Falha ao ler páginas já raspadas",
  );
  return new Set(linhas.map((l) => urlKey(l.url)).filter((k): k is string => k !== null));
}

/**
 * Regra 11.13: recalcula prioridade_coleta de todos os prédios e devolve os alvos da rodada.
 * Épico 8.16: (a) partida — prédio com até PARTIDA_MAX_PLANTAS plantas não especiais cujo grupo não tem
 * fator de referência ganha o bônus; (b) prédios com planta indicativa e busca_nome_em nula entram
 * primeiro, uma vez, com a busca pelo nome do condomínio (até COLETA_MAX_BUSCAS_NOME).
 * Recebe: cliente, o instante e os fatores de referência. Devolve: buscas pelo nome e depois os
 * prédios escolhidos pelo endereço, do mais prioritário.
 */
async function prioritizedBuildings(db: M2Client, agora: Date, fatores: readonly FatorReferencia[]): Promise<PredioAlvo[]> {
  const desde = new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth() - PRIORIDADE_JANELA_MESES, agora.getUTCDate())).toISOString().slice(0, 10);
  const vendas = await fetchAllPages<{ id: string; predio_id: string }>(
    (de, ate) => db.from("m2_vendas_consolidadas").select("id, predio_id").gte("data_transacao", desde).order("id").range(de, ate),
    "Falha ao ler vendas para a prioridade",
  );
  const plantas = await fetchAllPages<{ id: string; predio_id: string; selo: SeloPlanta; especial: boolean }>(
    (de, ate) => db.from("m2_plantas").select("id, predio_id, selo, especial").order("id").range(de, ate),
    "Falha ao ler plantas para a prioridade",
  );
  type PredioLido = {
    id: string; logradouro: string; numero: number | null; numeros_imovel: number[] | null; ultima_coleta_em: string | null;
    busca_nome_em: string | null; bairro_id: number; ano_construcao: number | null; vagas_cadastro_proprio: boolean; bairro: { nome: string };
  };
  const predios = await fetchAllPages<PredioLido>(
    (de, ate) => db.from("m2_predios")
      .select("id, logradouro, numero, numeros_imovel, ultima_coleta_em, busca_nome_em, bairro_id, ano_construcao, vagas_cadastro_proprio, bairro:m2_bairros(nome)")
      .order("id").range(de, ate) as never,
    "Falha ao ler prédios",
  );
  const nVendas = new Map<string, number>();
  for (const v of vendas) nVendas.set(v.predio_id, (nVendas.get(v.predio_id) ?? 0) + 1);
  const selos = new Map<string, SeloPlanta[]>();
  const normais = new Map<string, number>();
  for (const p of plantas) {
    selos.set(p.predio_id, [...(selos.get(p.predio_id) ?? []), p.selo]);
    if (!p.especial) normais.set(p.predio_id, (normais.get(p.predio_id) ?? 0) + 1);
  }

  const prioridades = predios.map((p) => collectionPriority(nVendas.get(p.id) ?? 0, selos.get(p.id) ?? [], {
    qtdPlantas: normais.get(p.id) ?? 0,
    // 11.13 (8.16): partida = o grupo do prédio (11.10) ainda não tem fator de referência.
    emPartida: groupFor(fatores, p.bairro_id, decadeOf(p.ano_construcao), p.vagas_cadastro_proprio) === null,
  }));
  await withRetry(
    () => db.rpc("m2_atualizar_prioridades", { ids: predios.map((p) => p.id), prioridades }),
    "Falha ao gravar prioridade_coleta (11.13)",
  );
  const alvo = (p: PredioLido): PredioAlvo => ({
    id: p.id, logradouro: p.logradouro, numero: p.numero, numeros: buildingNumbers(p.numero, p.numeros_imovel), bairro: p.bairro.nome,
  });

  // (b) 8.16: busca pelo nome, uma vez por prédio com planta indicativa, dos de maior prioridade. O
  // filtro por nome conhecido vem antes do corte em COLETA_MAX_BUSCAS_NOME: prédio sem nome não ocupa vaga.
  const indice = new Map(predios.map((p, i) => [p.id, i]));
  const candidatosNome = predios
    .filter((p) => p.busca_nome_em === null && (selos.get(p.id) ?? []).includes("indicativa"))
    .sort((a, b) => prioridades[indice.get(b.id)!]! - prioridades[indice.get(a.id)!]! || a.id.localeCompare(b.id));
  const nomes = await condoNames(db, candidatosNome.map((p) => p.id));
  const porNome = candidatosNome
    .filter((p) => nomes.has(p.id))
    .slice(0, COLETA_MAX_BUSCAS_NOME)
    .map((p) => ({ ...alvo(p), nomeCondominio: nomes.get(p.id)! }));

  // A busca pelo nome não tira vaga da busca por endereço: escolhe a mais e completa os 150 da 11.13.
  const jaPorNome = new Set(porNome.map((p) => p.id));
  const escolhidos = pickBuildings(
    predios.map((p, i) => ({ id: p.id, prioridade: prioridades[i]!, ultimaColetaEm: p.ultima_coleta_em })), agora, COLETA_MAX_PREDIOS + porNome.length,
  );
  const porEndereco = escolhidos.filter((id) => !jaPorNome.has(id)).slice(0, COLETA_MAX_PREDIOS).map((id) => alvo(predios[indice.get(id)!]!));
  return [...porNome, ...porEndereco];
}

/**
 * Épico 8.16: nome do condomínio mais frequente entre as páginas já casadas com cada prédio.
 * Recebe: cliente e ids. O .in() vai na URL (LOTE_IN_IDS por chamada) e cada lote é lido paginado,
 * porque o max_rows do PostgREST corta em silêncio. Devolve: prédio → nome (sem nome conhecido fica de fora).
 */
async function condoNames(db: M2Client, ids: readonly string[]): Promise<Map<string, string>> {
  const contagem = new Map<string, Map<string, number>>();
  for (let i = 0; i < ids.length; i += LOTE_IN_IDS) {
    const lote = ids.slice(i, i + LOTE_IN_IDS);
    const linhas = await fetchAllPages<{ id: string; predio_id: string | null; nome_condominio: string | null }>(
      (de, ate) => db.from("m2_anuncios").select("id, predio_id, nome_condominio").in("predio_id", lote).not("nome_condominio", "is", null).order("id").range(de, ate),
      "Falha ao ler nomes de condomínio",
    );
    for (const l of linhas) {
      const nome = l.nome_condominio?.trim();
      if (!nome || !l.predio_id) continue;
      const porNome = contagem.get(l.predio_id) ?? new Map<string, number>();
      porNome.set(nome, (porNome.get(nome) ?? 0) + 1);
      contagem.set(l.predio_id, porNome);
    }
  }
  const nomes = new Map<string, string>();
  for (const [predio, porNome] of contagem) {
    const [nome] = [...porNome].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]!;
    nomes.set(predio, nome);
  }
  return nomes;
}

/**
 * Regra 11.8 com dados do banco: acha o prédio (endereço, depois nome do condomínio), as plantas e o fator.
 * Recebe: cliente, anúncio e o leitor (com memória) dos fatores de referência (11.10). Devolve: o casamento.
 */
async function matchAd(db: M2Client, a: AnuncioExtraido, fatores: () => Promise<FatorReferencia[]>): Promise<Casamento> {
  let predio: { id: string; similaridade: number } | null = null;
  if (a.logradouro_extraido && a.numero_extraido !== null) {
    const achados = await withRetry(
      () => db.rpc("m2_buscar_predio_por_endereco", { texto: `${a.logradouro_extraido}, ${a.numero_extraido}`, limiar_similaridade: CASAMENTO_SIMILARIDADE_MINIMA, limite: 1 }),
      "Falha ao buscar prédio do anúncio",
    );
    if (achados[0]) predio = { id: achados[0].predio_id, similaridade: achados[0].similaridade };
  }
  if (!predio && a.nome_condominio && a.numero_extraido !== null) {
    // 11.8: nome do condomínio igual ao de outra página já casada no mesmo número.
    const nome = a.nome_condominio.replace(/[\\%_]/g, (c) => `\\${c}`); // ilike: % e _ do nome são literais
    const numero = a.numero_extraido;
    const data = await withRetry<{ predio_id: string | null }[]>(
      () => db.from("m2_anuncios").select("predio_id").ilike("nome_condominio", nome).eq("numero_extraido", numero).not("predio_id", "is", null).limit(1),
      "Falha ao buscar condomínio já casado",
    );
    if (data[0]?.predio_id) predio = { id: data[0].predio_id, similaridade: 1 };
  }
  if (!predio) return casarAnuncio(a, null, [], null);

  const predioId = predio.id;
  const plantas = await withRetry<{ id: string; area_iptu_referencia: number }[]>(
    () => db.from("m2_plantas").select("id, area_iptu_referencia").eq("predio_id", predioId),
    "Falha ao ler plantas do prédio do anúncio",
  );
  const p = await withRetry<{ fator_predio: number | null; bairro_id: number; ano_construcao: number | null; vagas_cadastro_proprio: boolean }>(
    () => db.from("m2_predios").select("fator_predio, bairro_id, ano_construcao, vagas_cadastro_proprio").eq("id", predioId).single(),
    "Falha ao ler fator do prédio",
  );
  // 11.8: fator do prédio ou, sem ele, o fator de referência do grupo (11.10, gravado pela calibração do 8.6).
  const fator = p.fator_predio != null
    ? Number(p.fator_predio)
    : groupFor(await fatores(), p.bairro_id, decadeOf(p.ano_construcao), p.vagas_cadastro_proprio)?.fatorMediano ?? null;
  const lista: PlantaDoPredio[] = (plantas ?? []).map((x) => ({ id: x.id, areaIptuReferencia: Number(x.area_iptu_referencia) }));
  return casarAnuncio(a, predio, lista, fator);
}

/**
 * Grava a página (upsert por url). Regra 11.11: anúncio com casado_manual = true NÃO é alterado
 * pelo pipeline (nem vínculo nem campos extraídos). Se a leitura de casado_manual falhar, lança
 * erro em vez de gravar às cegas (o que sobrescreveria o vínculo do admin).
 * Recebe: cliente, linha montada por buildAnuncioRow e opções de repetição.
 * Devolve: "gravado" ou "mantido_manual".
 */
export async function saveAd(
  db: M2Client,
  linha: ReturnType<typeof buildAnuncioRow>,
  retry: RetryOptions = {},
): Promise<"gravado" | "mantido_manual"> {
  const atual = await withRetry<{ casado_manual: boolean } | null>(
    () => db.from("m2_anuncios").select("casado_manual").eq("url", linha.url as string).maybeSingle(),
    "Falha ao ler casado_manual do anúncio",
    retry,
  );
  if (atual?.casado_manual) return "mantido_manual";
  await withRetry(() => db.from("m2_anuncios").upsert(linha as never, { onConflict: "url" }), "Falha ao gravar m2_anuncios", retry);
  return "gravado";
}
