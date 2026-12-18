/**
 * Dados do site público (épico 8.11): as vendas de 24 meses de cada bairro, a venda mais recente da
 * base e a última conferência do ITBI. Lidos com a credencial de serviço, SÓ NO SERVIDOR (seção 20), e
 * só agregados (nada por pessoa). Falha de leitura não derruba o site: os bairros cobertos aparecem sem números.
 */
import { createServiceClient } from "@m2-real/db/server";
import { IPCA_INICIO } from "@m2-real/ingestao/regras";
import { currentCoverage, latestSaleDate } from "@/server/mcp/dados";
import { BAIRROS_COBERTOS } from "@/server/mcp/sobre";

export type CoberturaSite = { bairro: string; vendas24m: number | null };

/** Data (AAAA-MM-DD) de um instante no fuso de São Paulo. */
export function dataSaoPaulo(instante: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(instante));
}

/** Contagens do quadro "De onde vêm os dados"; `null` quando a leitura falhou (a linha sai sem número). */
export type ContagensFontes = Record<"vendas" | "ipca" | "comercios" | "editais" | "anuncios" | "apartamentos" | "predios" | "escolas" | "setores" | "ocorrencias", number | null>;

export type DadosSite = { cobertura: CoberturaSite[]; vendaMaisRecente: string | null; ultimaConferenciaItbi: string | null; fontes: ContagensFontes };

type Db = ReturnType<typeof createServiceClient>;

/**
 * Recebe: o cliente de serviço. Devolve: quantos registros cada fonte tem hoje (seção 10, quadro de
 * fontes). Só contagens (`head: true`), nada por pessoa. As vendas contam desde IPCA_INICIO (2021,
 * início da série corrigida da regra 11.25). Cada contagem falha sozinha: vira `null` e o resto segue.
 * A de apartamentos leva uns 4 s; a página é relida uma vez por dia (SITE_REVALIDAR_S). As ocorrências
 * (8.24, regra 11.28) não são uma tabela de boletins: o número é o que a carga ativa gravou em `registros`.
 */
export async function loadSourceCounts(db: Db): Promise<ContagensFontes> {
  const conta = async (q: PromiseLike<{ count: number | null; error: { message: string } | null }>) => {
    try {
      const { count, error } = await q;
      if (error) throw new Error(error.message);
      return count;
    } catch (e) {
      console.error("site_contagem_falhou", (e as Error).message);
      return null;
    }
  };
  const head = { count: "exact", head: true } as const;
  // Boletins da janela da carga ativa de ocorrências (11.28): lidos da carga, não contados.
  const boletins = async () => {
    const { data, error } = await db.from("m2_cargas_vizinhanca").select("registros").eq("fonte", "ocorrencias").maybeSingle();
    return { count: data?.registros ?? null, error };
  };
  const [vendas, ipca, comercios, editais, anuncios, apartamentos, predios, escolas, setores, ocorrencias] = await Promise.all([
    conta(db.from("m2_vendas_consolidadas").select("id", head).gte("data_transacao", IPCA_INICIO)),
    conta(db.from("m2_ipca").select("*", head)),
    conta(db.from("m2_comercios").select("*", head)),
    conta(db.from("m2_editais_leilao").select("*", head)),
    conta(db.from("m2_anuncios").select("*", head)),
    conta(db.from("m2_unidades").select("id", head).eq("tipo_unidade", "apartamento")),
    conta(db.from("m2_predios").select("id", head)),
    conta(db.from("m2_escolas").select("*", head)),
    conta(db.from("m2_censo_setores").select("*", head)),
    conta(boletins()),
  ]);
  return { vendas, ipca, comercios, editais, anuncios, apartamentos, predios, escolas, setores, ocorrencias };
}

const SEM_CONTAGENS: ContagensFontes = { vendas: null, ipca: null, comercios: null, editais: null, anuncios: null, apartamentos: null, predios: null, escolas: null, setores: null, ocorrencias: null };

/**
 * Recebe: nada. Devolve: as vendas de 24 meses por bairro (ordem alfabética), a data da venda mais
 * recente, as contagens do quadro de fontes e a data (AAAA-MM-DD) da última conferência concluída do ITBI. A Prefeitura publica as
 * vendas com cerca de um mês de defasagem, por isso as duas datas aparecem juntas no site.
 */
export async function loadSiteData(): Promise<DadosSite> {
  try {
    const db = createServiceClient();
    const [cob, data, itbi, fontes] = await Promise.all([
      currentCoverage(db),
      latestSaleDate(db),
      db.from("m2_execucoes_ingestao").select("concluida_em").eq("rotina", "ingestao-itbi").eq("status", "concluida").order("concluida_em", { ascending: false }).limit(1).maybeSingle(),
      loadSourceCounts(db),
    ]);
    if (itbi.error) throw new Error(itbi.error.message);
    const cobertura = cob
      .map((c) => ({ bairro: c.bairro_nome, vendas24m: c.vendas_24m }))
      .sort((a, b) => a.bairro.localeCompare(b.bairro, "pt-BR"));
    return { cobertura, vendaMaisRecente: data, ultimaConferenciaItbi: itbi.data?.concluida_em ? dataSaoPaulo(itbi.data.concluida_em) : null, fontes };
  } catch (e) {
    console.error("site_dados_falhou", (e as Error).message);
    return { cobertura: BAIRROS_COBERTOS.map((bairro) => ({ bairro, vendas24m: null })), vendaMaisRecente: null, ultimaConferenciaItbi: null, fontes: SEM_CONTAGENS };
  }
}
