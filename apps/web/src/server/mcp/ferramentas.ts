/**
 * As 5 ferramentas do MCP (seção 13.2), a `sobre` (acréscimo de 23/11/2026) e a `avaliar_apartamento` (épico 8.21,
 * regra 11.25), somente leitura. Toda resposta leva fonte, atualizado_em e,
 * pela observabilidade O5 (divergência aprovada: só acrescenta campos), dados_desatualizados e
 * motivo_desatualizacao. Princípio 1: todo m² sai com selo e área.
 */
import type { M2Client } from "@m2-real/db";
import { AVALIACAO_MESES, AVALIACAO_VENDAS_RESPOSTA, CENSO_RAIO_ENTORNO_M, FILA_PRAZO_HORAS, LIQUIDEZ_MESES, MARGEM_ANUNCIOS_DIAS, MARGEM_MIN_PARES_BAIRRO, MARGEM_MIN_PARES_PREDIO, MARGEM_MIN_VENDAS_PLANTA, MCP_BAIRRO_MESES_MAX, MCP_BAIRRO_MESES_PADRAO, MCP_COMPARAVEIS_FAIXA_AREA, MCP_COMPARAVEIS_LIMITE_MAX, MCP_COMPARAVEIS_LIMITE_PADRAO, MCP_COMPARAVEIS_MESES_PADRAO, MCP_ENDERECO_MAX, MCP_ENDERECO_MIN, MCP_SAUDE_CACHE_MS, MCP_VENDAS_MESES_MAX, MCP_VENDAS_MESES_PADRAO, OCORRENCIAS_JANELA_MESES, OCORRENCIAS_RAIO_M, VIZINHANCA_RAIO_COMERCIO_M, VIZINHANCA_RAIO_ESCOLAS_M, VIZINHANCA_RAIO_MERCADOS_M } from "@m2-real/ingestao/regras";
import { monthsBefore } from "@/lib/estatistica";
import {
  appraise, askingMargin, buildingStory, chooseLevel, entersMedian, findUnitPlant, ipcaReference, liquidity, pickPlant, whatsappSummary, withInflation,
  type Indice, type VendaAval,
} from "./avaliacao";
import { calibrationFor } from "./calibracao";
import type { ContextoMcp } from "./contexto";
import { listaPorExtenso, NOMES_BAIRROS, SLUGS_BAIRROS } from "@m2-real/ingestao/bairros";
import { loadHealth } from "@m2-real/ingestao/saude";
import { z } from "zod";
import { decade, medianSummary, pickComparables } from "./calculos";
import {
  appraisalBuilding, buildingFile, buildingListings, buildingName, buildingSales, buildingNeighborhood, buildingSurroundings, buildingUnits, comparableCandidates, currentCoverage, ipcaSeries,
  buildingOccurrences, lastCalibration, latestSaleDate, neighborhoodListings, neighborhoodStats, plantSales, searchBuilding,
  buildingHeritage, neighborhoodHeritage, verifiedBuilding, verifiedBuildings, yearsLabel, type Conferido,
} from "./dados";
import { heritage, heritageByBuilding, type TombadosBairro, type Tombamento } from "./tombamento";
import { surroundings, type Entorno } from "./entorno";
import { neighborhood, type Vizinhanca } from "./vizinhanca";
import { occurrences, type Ocorrencias } from "./ocorrencias";
import { aboutPayload } from "./sobre";

/**
 * Mensagem de prédio não achado (seção 15; regra 11.5). Recebe: o texto digitado. Devolve: "falta o número"
 * quando o texto não tem dígito, senão "fora da cobertura".
 */
export function notFoundMessage(endereco: string): string {
  return /\d/.test(endereco) ? MENSAGENS_MCP.foraDaCobertura : MENSAGENS_MCP.semNumero;
}

/** 13.2: fonte de toda resposta. */
export const FONTE = "ITBI Prefeitura de SP + IPTU GeoSampa + calibração Fechou por Quanto";

/** Seção 15: mensagens fixas do MCP. */
export const MENSAGENS_MCP = {
  foraDaCobertura: `Este endereço não está na base do Fechou por Quanto, que hoje cobre ${listaPorExtenso(NOMES_BAIRROS)}.`,
  // Regra 11.5 (24/12/2026): sem número no texto e sem achar pelo nome, o que falta é o número, não a cobertura.
  semNumero: "Não achamos o prédio. Digite a rua e o número, por exemplo: Rua João Ramalho, 586.",
  semVendas: "Nenhuma venda registrada neste prédio no período. A ferramenta comparaveis mostra vendas parecidas no bairro.",
  predioNaoEncontrado: "Prédio não encontrado.",
  semAreaPrivativa: "O prédio ainda não tem área privativa em nenhuma planta. A ferramenta comparaveis aceita uma área privativa de referência (area_privativa).",
  // Regra 11.24 (épico 8.20): calibração sob demanda.
  calibracaoNaFila: `A área privativa deste prédio ainda é estimada. Ele entrou na fila de calibração; a metragem pode estar atualizada em cerca de ${FILA_PRAZO_HORAS} horas.`,
  calibracaoEstimada: "A área privativa deste prédio ainda é estimada.",
  // Regra 11.25 (épico 8.21): avaliação do apartamento.
  semVendasParaAvaliar: "Ainda não há vendas suficientes da mesma planta, do mesmo prédio ou de prédios parecidos do bairro para estimar o preço deste apartamento. A ferramenta vendas_predio mostra as vendas registradas.",
  semAreaParaAvaliar: "O prédio ainda não tem área privativa em nenhuma planta. A ferramenta avaliar_apartamento aceita a área privativa do apartamento (area_privativa).",
  avisoAvaliacao: "Estimativa de mercado feita com vendas reais registradas no ITBI, corrigidas pelo IPCA. Não é laudo nem avaliação técnica (NBR 14653).",
} as const;

/** Os slugs da tabela 11.2 (enum de m2_bairro), da fonte única em @m2-real/ingestao/bairros. */
export { SLUGS_BAIRROS };

/** Schemas de entrada (zod) da 13.2. */
export const ESQUEMAS = {
  sobre: z.object({}),
  buscar_predio: z.object({ endereco: z.string().min(MCP_ENDERECO_MIN).max(MCP_ENDERECO_MAX).describe("Endereço livre, ex.: 'Rua Oscar Freire, 1375'") }),
  ficha_predio: z.object({ predio_id: z.uuid().describe("id devolvido por buscar_predio") }),
  vendas_predio: z.object({
    predio_id: z.uuid().describe("id devolvido por buscar_predio"),
    meses: z.number().int().min(1).max(MCP_VENDAS_MESES_MAX).default(MCP_VENDAS_MESES_PADRAO).describe("Janela em meses (padrão 36)"),
  }),
  m2_bairro: z.object({
    // 8.33: texto livre conferido aqui, e não enum: com o enum, todo bairro novo mudava o schema guardado pelo
    // assistente e obrigava a reconectar. O JSON Schema não leva o refine; a resposta de erro lista os slugs atuais.
    bairro: z.string().refine((s) => (SLUGS_BAIRROS as readonly string[]).includes(s), {
      error: () => `Bairro fora da cobertura. Os aceitos hoje são: ${SLUGS_BAIRROS.join(", ")}.`,
    }).describe("Bairro coberto, em slug (ex.: pinheiros, vila-madalena); a lista atual está na ferramenta sobre"),
    meses: z.number().int().min(1).max(MCP_BAIRRO_MESES_MAX).default(MCP_BAIRRO_MESES_PADRAO).describe("Janela em meses (padrão 24)"),
    quartos: z.number().int().min(0).optional().describe("Só plantas com este número de quartos (quando conhecido)"),
  }),
  comparaveis: z.object({
    predio_id: z.uuid().describe("id devolvido por buscar_predio"),
    area_privativa: z.number().positive().optional().describe("Área privativa de referência em m²; sem ela, a planta mais comum do prédio"),
    meses: z.number().int().min(1).max(MCP_VENDAS_MESES_MAX).default(MCP_COMPARAVEIS_MESES_PADRAO).describe("Janela em meses (padrão 24)"),
    limite: z.number().int().min(1).max(MCP_COMPARAVEIS_LIMITE_MAX).default(MCP_COMPARAVEIS_LIMITE_PADRAO).describe("Máximo de vendas devolvidas (padrão 10)"),
  }),
  avaliar_apartamento: z.object({
    predio_id: z.uuid().describe("id devolvido por buscar_predio"),
    unidade: z.string().min(1).max(30).optional().describe("Número do apartamento, ex.: '94' ou 'apto 94' (acha a planta)"),
    area_privativa: z.number().positive().optional().describe("Área privativa do apartamento em m², quando a unidade não é conhecida"),
    preco_pedido: z.number().positive().optional().describe("Preço pedido no anúncio, em reais, para comparar com o preço provável"),
  }),
} as const;

/**
 * Títulos legíveis das ferramentas: o diretório de conectores do Claude mostra o `title` na ficha
 * (exigência do envio, 30/11/2026). O nome técnico continua o da 13.2.
 */
export const TITULOS: Record<keyof typeof ESQUEMAS, string> = {
  sobre: "Sobre o Fechou por Quanto",
  buscar_predio: "Buscar prédio",
  ficha_predio: "Ficha do prédio",
  vendas_predio: "Vendas do prédio",
  m2_bairro: "m² do bairro",
  comparaveis: "Vendas comparáveis",
  avaliar_apartamento: "Avaliar apartamento",
};

/** Descrições (em português) que o agente lê. Descrevem o que a ferramenta faz, sem dar ordens ao modelo (exigência do diretório). */
export const DESCRICOES: Record<keyof typeof ESQUEMAS, string> = {
  sobre: "O que é o Fechou por Quanto: frequência de atualização (ITBI mensal) e a venda mais recente da base, bairros cobertos, fontes de dados, como o m² é calculado, o que significam os selos e a cobertura atual de cada bairro. Serve para perguntas sobre o próprio serviço.",
  buscar_predio: "Acha até 5 prédios dos bairros cobertos pelo endereço (similaridade de texto + número), também pelo endereço com que as vendas foram declaradas quando o prédio tem mais de uma entrada (endereco_vendas).",
  ficha_predio: `Ficha do prédio: plantas com área IPTU, área privativa, fator e selo de confiança, se as vagas têm cadastro próprio, a história do prédio, o entorno pelo Censo 2022 (moradores, apartamentos e idades num raio de ${CENSO_RAIO_ENTORNO_M} m, com a cidade para comparar) e a vizinhança: escolas a até ${VIZINHANCA_RAIO_ESCOLAS_M} m (públicas e particulares, as mais próximas com nome) e comércio e serviços com empresa ativa na Receita, com os mais próximos pelo nome fantasia: mercados a até ${VIZINHANCA_RAIO_MERCADOS_M} m e, a até ${VIZINHANCA_RAIO_COMERCIO_M} m, padarias, farmácias, restaurantes e bares, academias, papelarias, bancas de jornal, açougues, pet shops, veterinários, lavanderias, salões de beleza, chaveiros, clínicas, laboratórios, postos de combustível e agências bancárias, além das ocorrências registradas pela SSP-SP a até ${OCORRENCIAS_RAIO_M} m (roubos, furtos, veículos e celulares nos últimos ${OCORRENCIAS_JANELA_MESES} meses publicados, com a mediana do bairro para comparar).`,
  vendas_predio: "Vendas reais (ITBI) do prédio na janela, com m² privativo e selo de cada uma, e a mediana do m² (regra 11.17).",
  m2_bairro: "Mediana, p25 e p75 do m² privativo das vendas do bairro, com o número de vendas, a distribuição por selo e a cobertura.",
  comparaveis: "Vendas parecidas no mesmo bairro: área privativa ±20% e década de construção ±1, primeiro na mesma rua, depois as mais recentes.",
  avaliar_apartamento: "Preço provável de um apartamento, com faixa (p25 a p75), confiança e o nível usado (mesma planta, mesmo prédio ou prédios parecidos do bairro), a partir das vendas reais dos últimos 36 meses corrigidas pelo IPCA. Traz também a comparação com o preço pedido, a margem entre pedido e fechado, a liquidez, a história, o entorno (Censo 2022) a vizinhança do prédio (escolas e comércio por perto) e as ocorrências registradas pela SSP-SP por perto, e um resumo pronto para WhatsApp. Estimativa de mercado, não laudo.",
};

/** O5: avaliação de saúde guardada por instância. */
let saude: { em: number; valor: { dados_desatualizados: boolean; motivo_desatualizacao: string | null } } | null = null;

/**
 * Campos comuns de toda resposta (13.2 + O5). Recebe: cliente e o instante. Devolve: fonte,
 * atualizado_em, dados_desatualizados e motivo_desatualizacao.
 */
export async function envelope(db: M2Client, agora = Date.now()) {
  if (!saude || agora - saude.em > MCP_SAUDE_CACHE_MS) {
    const relatorio = await loadHealth(db as never);
    saude = { em: agora, valor: { dados_desatualizados: !relatorio.ok, motivo_desatualizacao: relatorio.ok ? null : relatorio.motivos.join("; ") } };
  }
  return { fonte: FONTE, atualizado_em: await lastCalibration(db), ...saude.valor };
}

/** Só para os testes: zera o cache da saúde. */
export function resetHealthCache() {
  saude = null;
}

type Entrada<K extends keyof typeof ESQUEMAS> = z.output<(typeof ESQUEMAS)[K]>;

/**
 * Executa uma ferramenta. Recebe: cliente, nome, entrada já validada e o contexto da requisição (token de
 * quem consultou, para a fila de calibração da 11.24). Devolve: o objeto da resposta.
 */
export async function runTool<K extends keyof typeof ESQUEMAS>(db: M2Client, nome: K, e: Entrada<K>, ctx: ContextoMcp = { tokenId: null }): Promise<Record<string, unknown>> {
  const base = await envelope(db);
  switch (nome) {
    case "sobre":
      const [cobertura, vendaMaisRecente, conferidos] = await Promise.all([currentCoverage(db), latestSaleDate(db), verifiedListFor(db)]);
      return { ...aboutPayload(cobertura, vendaMaisRecente, ctx.semVenda, conferidos), ...base };
    case "buscar_predio": {
      const predios = await searchBuilding(db, (e as Entrada<"buscar_predio">).endereco);
      return predios.length ? { predios, ...base } : { predios, mensagem: notFoundMessage((e as Entrada<"buscar_predio">).endereco), ...base };
    }
    case "ficha_predio": {
      const predioId = (e as Entrada<"ficha_predio">).predio_id;
      const [ficha, conferido] = await Promise.all([buildingFile(db, predioId), verifiedFor(db, predioId)]);
      if (!ficha) return { mensagem: MENSAGENS_MCP.predioNaoEncontrado, ...base };
      const extras = await storyFields(db, { id: predioId, endereco: ficha.endereco, bairro: ficha.bairro, ano_construcao: ficha.ano_construcao, qtd_pavimentos: ficha.qtd_pavimentos, total_unidades: ficha.total_unidades }, conferido);
      const nome = (extras.historia as { nome?: string | null } | undefined)?.nome ?? conferido?.nome ?? null;
      return { ...ficha, nome, ...verifiedFields(conferido, ficha.ano_construcao), ...extras, ...(await calibrationField(db, predioId, ctx)), ...base };
    }
    case "vendas_predio": {
      const x = e as Entrada<"vendas_predio">;
      const [declaradas, ipca] = await Promise.all([buildingSales(db, x.predio_id, x.meses), ipcaSeries(db)]);
      const vendas = withInflation(declaradas, ipca);
      return {
        predio_id: x.predio_id, meses: x.meses, vendas, mediana: correctedMedian(vendas), ipca_referencia: ipcaReference(ipca),
        ...(vendas.length ? {} : { mensagem: MENSAGENS_MCP.semVendas }),
        ...(await calibrationField(db, x.predio_id, ctx)), ...base,
      };
    }
    case "m2_bairro": {
      const x = e as Entrada<"m2_bairro">;
      const r = await neighborhoodStats(db, x.bairro, x.meses, x.quartos ?? null);
      if (!r) return { mensagem: MENSAGENS_MCP.foraDaCobertura, ...base };
      const { vendas_mes_bairro, posicao_bairro } = liquidity({ vendas12m: 0, unidades: null, cobertura: await currentCoverage(db), bairro: r.bairro });
      const tombados = await neighborhoodHeritageFor(db, x.bairro, x.meses);
      return { ...r, meses: x.meses, quartos: x.quartos ?? null, liquidez: { vendas_mes_bairro, posicao_bairro }, ...(tombados ? { tombados } : {}), ...base };
    }
    case "comparaveis": {
      const x = e as Entrada<"comparaveis">;
      const r = await comparableCandidates(db, x.predio_id, x.area_privativa ?? null, x.meses, MCP_COMPARAVEIS_FAIXA_AREA);
      if (!r) return { mensagem: MENSAGENS_MCP.predioNaoEncontrado, ...base };
      if (r.areaRef === null) {
        return { predio_id: x.predio_id, vendas: [], mensagem: MENSAGENS_MCP.semAreaPrivativa, ...(await calibrationField(db, x.predio_id, ctx)), ...base };
      }
      const ipca = await ipcaSeries(db);
      const vendas = withInflation(pickComparables(r.candidatas, r.areaRef, decade(r.predio.ano_construcao), r.predio.logradouro, x.predio_id, x.limite), ipca);
      return {
        ...(await calibrationField(db, x.predio_id, ctx)),
        predio_id: x.predio_id, area_referencia: r.areaRef, origem_area_referencia: r.origemArea, meses: x.meses,
        vendas: vendas.map(({ predio_id, logradouro, numero, ano_construcao, ...v }) => ({ ...v, predio_id, endereco: `${logradouro}${numero ? `, ${numero}` : ""}`, ano_construcao })),
        mediana: correctedMedian(vendas), ipca_referencia: ipcaReference(ipca), ...base,
      };
    }
    case "avaliar_apartamento":
      return { ...(await appraisalResponse(db, e as Entrada<"avaliar_apartamento">, ctx)), ...base };
  }
  throw new Error(`Ferramenta desconhecida: ${String(nome)}`);
}

/**
 * Campo `calibracao` da resposta (regra 11.24): põe o prédio na fila, se precisar, e devolve o aviso.
 * Recebe: cliente, prédio e contexto. Devolve: { calibracao } ou {} quando não há o que avisar ou a fila falhou.
 */
async function calibrationField(db: M2Client, predioId: string, ctx: ContextoMcp): Promise<Record<string, unknown>> {
  try {
    const aviso = await calibrationFor(db, predioId, ctx.tokenId);
    return aviso ? { calibracao: aviso } : {};
  } catch (erro) {
    // A fila é um acréscimo: uma falha nela (ex.: banco sem a migration da 8.20) não derruba a resposta.
    console.error(`Fila de calibração indisponível para o prédio ${predioId}: ${(erro as Error).message}`);
    return {};
  }
}

/**
 * Mediana da 11.17 com a mediana do m² corrigido pelo IPCA ao lado (11.25). Recebe: vendas já corrigidas.
 * Devolve: o resumo de medianSummary mais mediana_m2_corrigido.
 */
function correctedMedian(vendas: readonly (Parameters<typeof medianSummary>[0][number] & { m2_privativo_corrigido: number | null })[]) {
  const corrigida = medianSummary(vendas.map((v) => ({ ...v, m2_privativo: v.m2_privativo_corrigido })));
  return { ...medianSummary(vendas), mediana_m2_corrigido: corrigida.mediana_m2_privativo };
}

type PredioHistoria = { id: string; endereco: string; bairro: string | null; ano_construcao: number | null; qtd_pavimentos: number | null; total_unidades: number | null };

/**
 * História e liquidez do prédio (8.21; pedido do usuário de contar a história dos prédios), com o tombamento
 * (11.33). Recebe: cliente, o prédio e o registro conferido (11.32), se houver. Devolve: { historia, liquidez, … }
 * ou {} se a leitura falhar (são acréscimos: não derrubam a ficha).
 */
async function storyFields(db: M2Client, p: PredioHistoria, conferido: Conferido | null = null, agora = new Date()): Promise<Record<string, unknown>> {
  try {
    const [vendas, ipca, anuncios, cobertura, entorno, vizinhanca, ocorrencias, tombamento] = await Promise.all([
      buildingSales(db, p.id, null, agora), ipcaSeries(db), buildingListings(db, p.id), currentCoverage(db), surroundingsFor(db, p.id), neighborhoodFor(db, p.id), occurrencesFor(db, p.id),
      heritageFor(db, p.id),
    ]);
    return storyFrom(p, withInflation(vendas, ipca), conferido?.nome ?? buildingName(anuncios), cobertura, agora, entorno, vizinhanca, ocorrencias, { conferido, tombamento });
  } catch (erro) {
    console.error(`História do prédio ${p.id} indisponível: ${(erro as Error).message}`);
    return {};
  }
}

/**
 * Entorno do prédio pelo Censo 2022 (regra 11.26; épico 8.22). Recebe: cliente e prédio. Devolve: o entorno,
 * ou nulo sem setor, abaixo do mínimo de moradores ou se a leitura falhar (é acréscimo: não derruba a resposta).
 */
async function surroundingsFor(db: M2Client, predioId: string): Promise<Entorno | null> {
  try {
    return surroundings(await buildingSurroundings(db, predioId));
  } catch (erro) {
    console.error(`Entorno do prédio ${predioId} indisponível: ${(erro as Error).message}`);
    return null;
  }
}

/**
 * Escolas e comércio perto do prédio (regra 11.27; épico 8.23). Recebe: cliente e prédio. Devolve: a
 * vizinhança, ou nulo sem coordenadas, sem carga ou se a leitura falhar (é acréscimo: não derruba a resposta).
 */
async function neighborhoodFor(db: M2Client, predioId: string): Promise<Vizinhanca | null> {
  try {
    return neighborhood(await buildingNeighborhood(db, predioId));
  } catch (erro) {
    console.error(`Vizinhança do prédio ${predioId} indisponível: ${(erro as Error).message}`);
    return null;
  }
}

/**
 * Ocorrências registradas perto do prédio (regra 11.28; épico 8.24). Recebe: cliente e prédio. Devolve: as
 * ocorrências, ou nulo sem carga ou se a leitura falhar (é acréscimo: não derruba a resposta).
 */
async function occurrencesFor(db: M2Client, predioId: string): Promise<Ocorrencias | null> {
  try {
    return occurrences(await buildingOccurrences(db, predioId));
  } catch (erro) {
    console.error(`Ocorrências do prédio ${predioId} indisponíveis: ${(erro as Error).message}`);
    return null;
  }
}

/**
 * Registro conferido do prédio (regra 11.32; épico 8.35). Recebe: cliente e prédio. Devolve: o registro, ou nulo
 * sem registro ou se a leitura falhar (é acréscimo: sem ele valem o nome dos anúncios e o ano do IPTU).
 */
async function verifiedFor(db: M2Client, predioId: string): Promise<Conferido | null> {
  try {
    return await verifiedBuilding(db, predioId);
  } catch (erro) {
    console.error(`Prédio conferido ${predioId} indisponível: ${(erro as Error).message}`);
    return null;
  }
}

/** Lista dos prédios conferidos para a `sobre` (11.32), ou vazia se a leitura falhar (é acréscimo). */
async function verifiedListFor(db: M2Client) {
  try {
    return await verifiedBuildings(db);
  } catch (erro) {
    console.error(`Prédios conferidos indisponíveis: ${(erro as Error).message}`);
    return [];
  }
}

/**
 * Campos do conferido na ficha e na avaliação (11.32): o ano da obra no lugar do ano do IPTU, o do IPTU ao
 * lado (`ano_iptu`) e o campo `conferido` com nome, autoria, anos e fonte. Recebe: o registro e o ano do IPTU.
 * Devolve: os campos, ou {} sem registro.
 */
function verifiedFields(c: Conferido | null, anoIptu: number | null) {
  if (!c) return {};
  return { ano_construcao: c.ano_fim ?? c.ano_inicio, ano_iptu: anoIptu, conferido: { nome: c.nome, autoria: c.autoria, anos: yearsLabel(c), fonte: c.fonte } };
}

/**
 * Tombamento do prédio (regra 11.33; épico 8.35). Recebe: cliente e prédio. Devolve: o campo, ou nulo sem carga,
 * sem registro do prédio ou se a leitura falhar (é acréscimo; sem registro, a resposta não diz nada).
 */
async function heritageFor(db: M2Client, predioId: string): Promise<Tombamento | null> {
  try {
    const r = await buildingHeritage(db, predioId);
    return r ? heritage(r.linhas, r.referencia) : null;
  } catch (erro) {
    console.error(`Tombamento do prédio ${predioId} indisponível: ${(erro as Error).message}`);
    return null;
  }
}

/**
 * Tombados do bairro para a m2_bairro (regra 11.33; épico 8.36). Recebe: cliente, slug e meses. Devolve: o campo,
 * ou nulo sem carga, sem registro no bairro ou se a leitura falhar (é acréscimo: a mediana vem do mesmo jeito).
 */
async function neighborhoodHeritageFor(db: M2Client, slug: string, meses: number): Promise<TombadosBairro | null> {
  try {
    const r = await neighborhoodHeritage(db, slug, meses);
    return r ? heritageByBuilding(r.linhas, r.referencia, r) : null;
  } catch (erro) {
    console.error(`Tombados do bairro ${slug} indisponíveis: ${(erro as Error).message}`);
    return null;
  }
}

/**
 * Monta historia, liquidez, entorno, vizinhança e ocorrências a partir das leituras já feitas. Os parágrafos do entorno
 * (11.26), da vizinhança (11.27) e das ocorrências (11.28) fecham o texto da história; os campos `entorno`,
 * `vizinhanca` e `ocorrencias` trazem os números e as fontes.
 */
function storyFrom(
  p: PredioHistoria, vendas: readonly VendaAval[], nome: string | null, cobertura: readonly { bairro_nome: string; vendas_24m: number }[], agora: Date,
  entorno: Entorno | null, vizinhanca: Vizinhanca | null, ocorrencias: Ocorrencias | null = null,
  { conferido = null, tombamento = null }: { conferido?: Conferido | null; tombamento?: Tombamento | null } = {},
) {
  const desde12 = monthsBefore(agora, LIQUIDEZ_MESES);
  const historia = buildingStory({ nome, endereco: p.endereco, bairro: p.bairro, ano_construcao: p.ano_construcao, qtd_pavimentos: p.qtd_pavimentos, total_unidades: p.total_unidades, conferido }, vendas, agora);
  // 11.33: a frase do tombamento fica junto da história do prédio, antes do entorno.
  const texto = [historia.texto, tombamento?.texto, entorno?.texto, vizinhanca?.texto, ocorrencias?.texto].filter(Boolean).join(" ");
  return {
    historia: { ...historia, texto },
    ...(tombamento ? { tombamento } : {}),
    liquidez: liquidity({ vendas12m: vendas.filter((v) => v.data >= desde12).length, unidades: p.total_unidades, cobertura, bairro: p.bairro }),
    ...(entorno ? { entorno } : {}),
    ...(vizinhanca ? { vizinhanca } : {}),
    ...(ocorrencias ? { ocorrencias } : {}),
  };
}

/** Um dia em milissegundos (conversão de unidade, não limiar). */
const DIA_MS = 24 * 60 * 60 * 1000;

/** Mediana do m² corrigido das vendas válidas (11.17) de uma planta, ou nulo abaixo do mínimo. */
function plantClosedM2(vendas: readonly VendaAval[], plantaId: string): number | null {
  const m2 = vendas.filter((v) => v.planta_id === plantaId && entersMedian(v)).map((v) => Number(v.m2_privativo_corrigido ?? v.m2_privativo)).sort((a, b) => a - b);
  if (m2.length < MARGEM_MIN_VENDAS_PLANTA) return null;
  const meio = (m2.length - 1) / 2;
  return (m2[Math.floor(meio)]! + m2[Math.ceil(meio)]!) / 2;
}

type AnuncioPreco = { planta_id: string | null; preco_pedido: number | null; area_privativa: number | null; finalidade?: string | null; coletado_em?: string | null };

/** Pares (m² pedido, m² fechado) dos anúncios de venda recentes cujas plantas têm vendas suficientes (11.25). */
function askingPairs(anuncios: readonly AnuncioPreco[], vendas: readonly VendaAval[], desde: string) {
  const pares: { pedido_m2: number; fechado_m2: number }[] = [];
  for (const a of anuncios) {
    if (a.finalidade !== "venda" || !a.planta_id || !a.preco_pedido || !a.area_privativa || (a.coletado_em ?? "") < desde) continue;
    const fechado = plantClosedM2(vendas, a.planta_id);
    if (fechado) pares.push({ pedido_m2: Number(a.preco_pedido) / Number(a.area_privativa), fechado_m2: fechado });
  }
  return pares;
}

/**
 * Margem entre pedido e fechado (11.25): do prédio com 3+ pares; senão do bairro com 20+; senão nula.
 * Recebe: cliente, bairro, anúncios e vendas do prédio (corrigidas), série do IPCA e instante. Devolve: { margem, origem }.
 */
async function askingMarginFor(db: M2Client, bairroId: number, anuncios: readonly AnuncioPreco[], vendasPredio: readonly VendaAval[], ipca: readonly Indice[], agora: Date) {
  const desdeAnuncio = new Date(agora.getTime() - MARGEM_ANUNCIOS_DIAS * DIA_MS).toISOString();
  const doPredio = askingMargin(askingPairs(anuncios, vendasPredio, desdeAnuncio), MARGEM_MIN_PARES_PREDIO);
  if (doPredio !== null) return { margem: doPredio, origem: "predio" as const };
  try {
    const doBairro = await neighborhoodListings(db, bairroId, desdeAnuncio);
    const plantas = [...new Set(doBairro.map((a) => a.planta_id).filter((x): x is string => !!x))];
    if (!plantas.length) return { margem: null, origem: null };
    const vendas = withInflation(await plantSales(db, plantas, monthsBefore(agora, AVALIACAO_MESES)), ipca);
    const margem = askingMargin(askingPairs(doBairro, vendas, desdeAnuncio), MARGEM_MIN_PARES_BAIRRO);
    return { margem, origem: margem === null ? null : ("bairro" as const) };
  } catch (erro) {
    console.error(`Margem do bairro ${bairroId} indisponível: ${(erro as Error).message}`);
    return { margem: null, origem: null };
  }
}

/**
 * avaliar_apartamento (regra 11.25; épico 8.21). Recebe: cliente, entrada e contexto. Devolve: planta usada,
 * avaliação (preço provável, faixa, confiança, comparação com o pedido), vendas da base, liquidez, história
 * do prédio, resumo para WhatsApp e aviso — ou a mensagem da seção 15 quando não dá para estimar.
 */
async function appraisalResponse(db: M2Client, x: Entrada<"avaliar_apartamento"> & { planta_id?: string }, ctx: ContextoMcp, agora = new Date()): Promise<Record<string, unknown>> {
  const b = await appraisalBuilding(db, x.predio_id);
  if (!b) return { mensagem: MENSAGENS_MCP.predioNaoEncontrado };
  const [todas, ipca, anuncios, cobertura, unidades, entorno, vizinhanca, ocorrencias, conferido, tombamento] = await Promise.all([
    buildingSales(db, x.predio_id, null, agora), ipcaSeries(db), buildingListings(db, x.predio_id), currentCoverage(db),
    x.unidade ? buildingUnits(db, x.predio_id) : Promise.resolve([]), surroundingsFor(db, x.predio_id), neighborhoodFor(db, x.predio_id), occurrencesFor(db, x.predio_id),
    verifiedFor(db, x.predio_id), heritageFor(db, x.predio_id),
  ]);
  const vendas = withInflation(todas, ipca);
  const p = b.predio;
  // 11.32: o nome conferido vale antes do nome dos anúncios. O ano do IPTU (p.ano_construcao) segue nos comparáveis.
  const nome = conferido?.nome ?? buildingName(anuncios);
  const extras = storyFrom(p, vendas, nome, cobertura, agora, entorno, vizinhanca, ocorrencias, { conferido, tombamento });
  const calibracao = await calibrationField(db, x.predio_id, ctx);
  const cabecalho = { predio_id: p.id, endereco: p.endereco, bairro: p.bairro, nome, ...verifiedFields(conferido, p.ano_construcao) };

  // Planta: pela unidade informada; senão pela escolhida (só a calculadora, 8.38); senão pela área informada; senão a
  // planta com mais unidades.
  const daUnidade = x.unidade ? b.plantas.find((pl) => pl.id === findUnitPlant(unidades, x.unidade!)) ?? null : null;
  const conhecida = daUnidade ?? (x.planta_id ? b.plantas.find((pl) => pl.id === x.planta_id) ?? null : null);
  const planta = conhecida ?? pickPlant(b.plantas, x.area_privativa ?? null);
  const origem = conhecida?.area_privativa != null ? (daUnidade ? "unidade" : "planta_escolhida") : x.area_privativa !== undefined ? "area_informada" : "planta_mais_comum";
  // Com a unidade achada (ou a planta escolhida), valem a área e o selo da planta dela; a área informada só entra sem unidade
  // (ou com a planta da unidade ainda sem área), com o selo "informada" (princípio 1: selo da área usada).
  const areaConhecida = conhecida?.area_privativa ?? null;
  const area = areaConhecida ?? x.area_privativa ?? planta?.area_privativa ?? null;
  if (area === null) return { ...cabecalho, mensagem: MENSAGENS_MCP.semAreaParaAvaliar, ...extras, ...calibracao };
  const seloPlanta = areaConhecida !== null ? conhecida!.selo : x.area_privativa !== undefined ? "informada" : planta!.selo;

  const desde = monthsBefore(agora, AVALIACAO_MESES);
  const janela = vendas.filter((v) => v.data >= desde);
  let escolha = chooseLevel(janela, [], planta?.id ?? null, area);
  if (!escolha) {
    const r = await comparableCandidates(db, x.predio_id, area, AVALIACAO_MESES, MCP_COMPARAVEIS_FAIXA_AREA, agora);
    const comparaveis = r ? pickComparables(r.candidatas, area, decade(p.ano_construcao), p.logradouro, x.predio_id, Number.MAX_SAFE_INTEGER) : [];
    escolha = chooseLevel(janela, withInflation(comparaveis.map((c) => ({ ...c, planta_id: c.planta_id ?? null })), ipca), planta?.id ?? null, area);
  }
  const plantaSaida = { area_privativa: area, selo: seloPlanta, quartos: planta?.quartos ?? null, origem };
  if (!escolha) return { ...cabecalho, planta: plantaSaida, mensagem: MENSAGENS_MCP.semVendasParaAvaliar, ...extras, ...calibracao };

  const { margem, origem: origemMargem } = await askingMarginFor(db, p.bairro_id, anuncios, janela, ipca, agora);
  const avaliacao = { ...appraise({ vendas: escolha.vendas, nivel: escolha.nivel, area, seloPlanta, precoPedido: x.preco_pedido ?? null, margem }), origem_margem: origemMargem };
  const vendas_base = [...escolha.vendas].sort((a, b) => b.data.localeCompare(a.data)).slice(0, AVALIACAO_VENDAS_RESPOSTA).map((v) => ({
    data: v.data, unidade: v.unidade, valor_total: v.valor_total, valor_corrigido: v.valor_corrigido, area_privativa: v.area_privativa,
    selo_area: v.selo_area, m2_privativo: v.m2_privativo, m2_privativo_corrigido: v.m2_privativo_corrigido,
  }));
  return {
    ...cabecalho, planta: plantaSaida, avaliacao, vendas_base, ipca_referencia: ipcaReference(ipca), ...extras,
    resumo_whatsapp: whatsappSummary({ nome, endereco: p.endereco, bairro: p.bairro, avaliacao, nivel: escolha.nivel }),
    aviso: MENSAGENS_MCP.avisoAvaliacao, ...calibracao,
  };
}

/**
 * Avaliação da calculadora de venda (épico 8.38; regra 11.34): a mesma da avaliar_apartamento, aceitando também a
 * planta escolhida na tela (planta_id), para valerem a área e o selo dela. Recebe: cliente, entrada e contexto.
 * Devolve: a resposta da avaliação com o envelope da 13.2.
 */
export async function appraiseForCalculator(db: M2Client, x: Entrada<"avaliar_apartamento"> & { planta_id?: string }, ctx: ContextoMcp): Promise<Record<string, unknown>> {
  const [resposta, base] = await Promise.all([appraisalResponse(db, x, ctx), envelope(db)]);
  return { ...resposta, ...base };
}
