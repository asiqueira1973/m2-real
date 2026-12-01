/**
 * Leitura dos dados da calibração (épico 8.4). Toda leitura é paginada por id em páginas de até
 * 1.000 linhas: o PostgREST corta respostas maiores em silêncio (max_rows; pegadinha do CLAUDE.md).
 */
import type { M2Client } from "@m2-real/db/server";
import { LIGACAO_LOTE_UNIDADES, LIGACAO_MARGEM_HORAS } from "../config/regras.js";
import { withRetry, type RetryOptions } from "../shared/retry.js";
import type { GuiaCompraVenda, Selo } from "./consolidar.js";

const PAGINA = 1000;

/**
 * Lê todas as linhas de uma consulta, página a página, em ordem de id.
 * Recebe: função que monta a consulta para o intervalo [de, ate] e um rótulo para erros.
 * Devolve: todas as linhas. Para quando uma página vem com menos de PAGINA linhas.
 */
export async function fetchAllPages<T>(
  pagina: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: { message: string; code?: string } | null }>,
  rotulo: string,
  retry: RetryOptions = {},
): Promise<T[]> {
  const todas: T[] = [];
  for (let de = 0; ; de += PAGINA) {
    const linhas = await withRetry(() => pagina(de, de + PAGINA - 1), rotulo, retry);
    todas.push(...linhas);
    if (linhas.length < PAGINA) return todas;
  }
}

/**
 * Lê todas as linhas por chave (id > último lido, em ordem de id), em páginas de PAGINA. Ao contrário
 * do OFFSET (range), o custo de cada página não cresce com a posição: com ~90 mil guias, as páginas
 * finais por OFFSET passavam dos 8 s do PostgREST (calibração na nuvem, 8.14).
 * Recebe: a consulta de uma página a partir do último id (nulo na primeira), rótulo e retry.
 * Devolve: todas as linhas. Só para leitura idempotente.
 */
export async function fetchAllByKey<T extends { id: string }>(
  pagina: (depoisDe: string | null, limite: number) => PromiseLike<{ data: T[] | null; error: { message: string; code?: string } | null }>,
  rotulo: string,
  retry: RetryOptions = {},
): Promise<T[]> {
  const todas: T[] = [];
  for (let ultimo: string | null = null; ; ) {
    const linhas = await withRetry(() => pagina(ultimo, PAGINA), rotulo, retry);
    todas.push(...linhas);
    if (linhas.length < PAGINA) return todas;
    ultimo = linhas[linhas.length - 1]!.id;
  }
}

interface LinhaGuia {
  id: string;
  predio_id: string;
  unidade_id: string;
  data_transacao: string;
  valor_declarado: number;
  valor_venal_referencia: number | null;
  matricula: string | null;
  unidade_sem_cadastro_proprio: boolean;
  unidade: {
    tipo_unidade: "apartamento" | "vaga" | "outro";
    area_construida: number;
    planta_id: string | null;
    planta: { area_privativa: number | null; selo: Selo; vagas_inclusas: number | null } | null;
  } | null;
  predio: { bairro_id: number } | null;
}

/**
 * Guias de compra e venda já ligadas a uma unidade do IPTU, com a planta e o bairro do prédio
 * (entrada da regra 11.15). Recebe: cliente service role. Devolve: guias no formato de consolidar.ts.
 */
export async function loadPurchaseSlips(db: M2Client, retry: RetryOptions = {}): Promise<GuiaCompraVenda[]> {
  const linhas = await fetchAllByKey<LinhaGuia>(
    (depoisDe, limite) => {
      const q = db
        .from("m2_transacoes")
        .select(
          "id, predio_id, unidade_id, data_transacao, valor_declarado, valor_venal_referencia, matricula, unidade_sem_cadastro_proprio, " +
            "unidade:m2_unidades(tipo_unidade, area_construida, planta_id, planta:m2_plantas(area_privativa, selo, vagas_inclusas)), " +
            "predio:m2_predios(bairro_id)",
        )
        .eq("eh_compra_venda", true)
        .not("unidade_id", "is", null);
      return (depoisDe ? q.gt("id", depoisDe) : q).order("id").limit(limite) as unknown as PromiseLike<{ data: LinhaGuia[] | null; error: { message: string } | null }>;
    },
    "Falha ao ler as guias de compra e venda",
    retry,
  );
  return linhas
    .filter((l) => l.unidade && l.predio)
    .map((l) => ({
      id: l.id,
      predioId: l.predio_id,
      unidadeId: l.unidade_id,
      bairroId: l.predio!.bairro_id,
      tipoUnidade: l.unidade!.tipo_unidade,
      dataTransacao: l.data_transacao,
      valorDeclarado: Number(l.valor_declarado),
      valorVenalReferencia: l.valor_venal_referencia === null ? null : Number(l.valor_venal_referencia),
      matricula: l.matricula,
      unidadeSemCadastroProprio: l.unidade_sem_cadastro_proprio,
      areaConstruida: Number(l.unidade!.area_construida),
      plantaId: l.unidade!.planta_id,
      plantaAreaPrivativa: l.unidade!.planta?.area_privativa == null ? null : Number(l.unidade!.planta.area_privativa),
      plantaSelo: l.unidade!.planta?.selo ?? "sem_dado",
      plantaVagasInclusas: l.unidade!.planta?.vagas_inclusas ?? null,
    }));
}

/**
 * Vendas em que o admin marcou ou desmarcou "fora da curva" (regra 11.11).
 * Recebe: cliente. Devolve: id da guia do apartamento → fora_da_curva definido pelo admin.
 */
export async function loadManualOutliers(db: M2Client, retry: RetryOptions = {}): Promise<Map<string, boolean>> {
  const linhas = await fetchAllPages<{ id: string; transacao_apartamento_id: string; fora_da_curva: boolean }>(
    (de, ate) =>
      db
        .from("m2_vendas_consolidadas")
        .select("id, transacao_apartamento_id, fora_da_curva")
        .eq("marcado_manual", true)
        .order("id")
        .range(de, ate),
    "Falha ao ler as vendas marcadas pelo admin",
    retry,
  );
  return new Map(linhas.map((l) => [l.transacao_apartamento_id, l.fora_da_curva]));
}

/**
 * Início da ligação tardia incremental (seção 9.2; épico 8.17).
 * Recebe: cliente do banco. Devolve: ISO do início da última calibração concluída menos
 * LIGACAO_MARGEM_HORAS, ou nulo se nunca houve calibração concluída (varredura completa).
 * Só conta a concluída: uma calibração que falhou não avança o marco.
 */
export async function linkSince(db: M2Client): Promise<string | null> {
  const data = await withRetry<{ iniciada_em: string } | null>(
    () => db.from("m2_execucoes_ingestao").select("iniciada_em").eq("rotina", "calibracao").eq("status", "concluida")
      .order("iniciada_em", { ascending: false }).limit(1).maybeSingle(),
    "Falha ao ler a última calibração concluída",
  );
  if (!data) return null;
  return new Date(Date.parse(data.iniciada_em) - LIGACAO_MARGEM_HORAS * 3_600_000).toISOString();
}

/** Uma chamada da ligação em lotes: unidades olhadas, guias ligadas e a última unidade do lote. */
interface LoteLigacao {
  processadas: number;
  ligadas: number;
  cursor_criado_em: string | null;
  cursor_id: string | null;
}

/**
 * Ligação tardia das guias às unidades (seção 9.2), incremental desde linkSince (8.17) e em lotes de
 * LIGACAO_LOTE_UNIDADES unidades (8.17.1): uma carga do IPTU com dezenas de milhares de unidades novas
 * numa chamada só passava dos 8 s do PostgREST.
 * Recebe: cliente do banco e opções de retry. Devolve: quantas guias foram ligadas, somando os lotes.
 */
export async function linkUnits(db: M2Client, { retry = {} }: { retry?: RetryOptions } = {}): Promise<number> {
  const desde = await linkSince(db);
  let ligadas = 0;
  let cursor: { criadoEm: string; id: string } | null = null;
  for (;;) {
    // Sem calibração concluída, omite p_desde: o padrão nulo da função varre todas as unidades.
    // O cursor volta ao banco como o texto que veio dele (microssegundos): Date cortaria para ms.
    const args: { p_limite: number; p_desde?: string; p_cursor_criado_em?: string; p_cursor_id?: string } = { p_limite: LIGACAO_LOTE_UNIDADES };
    if (desde) args.p_desde = desde;
    if (cursor) Object.assign(args, { p_cursor_criado_em: cursor.criadoEm, p_cursor_id: cursor.id });
    // Cada lote é idempotente: repetir com o mesmo cursor não religa nada.
    const linhas = await withRetry<LoteLigacao[]>(
      () => db.rpc("m2_ligar_transacoes_unidades_lote", args),
      "Falha ao ligar guias às unidades (9.2)",
      retry,
    );
    const lote = linhas[0];
    if (!lote) return ligadas;
    ligadas += lote.ligadas;
    if (lote.processadas < LIGACAO_LOTE_UNIDADES || !lote.cursor_criado_em || !lote.cursor_id) return ligadas;
    cursor = { criadoEm: lote.cursor_criado_em, id: lote.cursor_id };
  }
}
