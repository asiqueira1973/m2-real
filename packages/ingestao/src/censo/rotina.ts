/**
 * Carga do Censo 2022 (regra 11.26; épico 8.22): `npm run ingestao -- censo <pasta>`.
 * Lê da pasta os agregados por setor (básico, domicílio 1 e demografia) e o CNEFE de São Paulo, grava
 * os setores da cidade com o centro e os agregados em m2_censo_setores e liga cada prédio ao setor
 * (m2_ligar_predios_censo). Idempotente: rodar de novo regrava tudo. Como o IPCA, não é rotina da seção
 * 4.4 (carga avulsa, de um censo por década); o resumo vai para o log.
 */
import { createReadStream, readdirSync } from "node:fs";
import { join } from "node:path";
import type { Readable } from "node:stream";
import type { M2Client } from "@m2-real/db";
import { fetchAllPages } from "../calibracao/dados.js";
import { openZippedCsv } from "../iptu/leitor.js";
import { withRetry } from "../shared/retry.js";
import { readAggregates, readCnefe } from "./leitor.js";
import { linkBuilding, newCnefeIndex, SetorCenters, type LigacaoCenso, type MetodoCenso, type PredioCenso } from "./ligacao.js";

/** Linhas por chamada ao banco: abaixo do max_rows de 1.000 do PostgREST e do limite de 8 s (limite técnico). */
const LOTE = 500;

/** Como achar cada arquivo na pasta (nomes publicados pelo IBGE em 2025 e 2026). */
export const ARQUIVOS_CENSO = {
  basico: /agregados_por_setores_basico_BR.*\.(csv|zip)$/i,
  domicilio1: /agregados_por_setores_caracteristicas_domicilio1_BR.*\.(csv|zip)$/i,
  demografia: /agregados_por_setores_demografia_BR.*\.(csv|zip)$/i,
  cnefe: /3550308_SAO_PAULO.*\.(csv|zip)$/i,
} as const;

/**
 * Acha os quatro arquivos na pasta, preferindo o .csv ao .zip do mesmo nome.
 * Recebe: a lista de arquivos da pasta. Devolve: nome de cada um. Lança erro com o que faltou.
 */
export function findCensusFiles(nomes: readonly string[]): Record<keyof typeof ARQUIVOS_CENSO, string> {
  const achados = {} as Record<keyof typeof ARQUIVOS_CENSO, string>;
  const faltam: string[] = [];
  for (const [chave, padrao] of Object.entries(ARQUIVOS_CENSO) as [keyof typeof ARQUIVOS_CENSO, RegExp][]) {
    const candidatos = nomes.filter((n) => padrao.test(n)).sort((a, b) => Number(a.toLowerCase().endsWith(".zip")) - Number(b.toLowerCase().endsWith(".zip")));
    if (candidatos[0]) achados[chave] = candidatos[0];
    else faltam.push(chave);
  }
  if (faltam.length) throw new Error(`Faltam arquivos do Censo na pasta: ${faltam.join(", ")}. Veja DOCUMENTACAO-TECNICA.md (comando censo).`);
  return achados;
}

/** Abre um arquivo .csv ou o primeiro .csv de um .zip, como fluxo. */
async function open(caminho: string): Promise<Readable> {
  return caminho.toLowerCase().endsWith(".zip") ? openZippedCsv(caminho) : createReadStream(caminho);
}

export type ResumoCenso = { setores: number; setores_sem_centro: number; enderecos_lidos: number; predios: number; por_metodo: Record<MetodoCenso | "sem_setor", number> };

/** Conta os prédios por método de ligação (para o log e a conferência da 11.26). */
export function countByMethod(ligacoes: readonly LigacaoCenso[]): ResumoCenso["por_metodo"] {
  const r: ResumoCenso["por_metodo"] = { endereco: 0, numero_vizinho: 0, logradouro: 0, cep: 0, sem_setor: 0 };
  for (const l of ligacoes) r[l.censo_metodo ?? "sem_setor"]++;
  return r;
}

/**
 * Executa a carga. Recebe: cliente service role e a pasta com os arquivos. Devolve: o resumo.
 * Lança erro se faltar arquivo ou coluna, ou se o banco recusar a gravação.
 */
export async function runCensus(db: M2Client, pasta: string): Promise<ResumoCenso> {
  const arquivos = findCensusFiles(readdirSync(pasta));
  const caminho = (k: keyof typeof arquivos) => join(pasta, arquivos[k]);

  const predios = await fetchAllPages<PredioCenso>(
    (de, ate) => db.from("m2_predios").select("id, cep, numero, numeros_imovel, logradouro").order("id").range(de, ate),
    "Falha ao ler prédios (11.26)",
  );

  // Uma passada no CNEFE: centro de todos os setores e o índice só com os CEPs e logradouros dos prédios.
  const centros = new SetorCenters();
  const { indice, adicionar } = newCnefeIndex(predios);
  const enderecos_lidos = await readCnefe(await open(caminho("cnefe")), (e) => {
    centros.add(e.setor, e.latitude, e.longitude);
    adicionar(e);
  });

  const agregados = await readAggregates({ basico: await open(caminho("basico")), domicilio1: await open(caminho("domicilio1")), demografia: await open(caminho("demografia")) });
  const centro = centros.centers();
  // Todos os setores da cidade entram (o total da cidade é a base de comparação, 11.26); o setor sem
  // endereço com coordenada no CNEFE fica sem centro e não entra em nenhum raio.
  const semAgregado = { moradores: null, domicilios: null, domicilios_ocupados: null, apartamentos: null, moradores_ate_14: null, moradores_60_mais: null };
  const codigos = [...new Set([...agregados.keys(), ...centro.keys()])].sort();
  const setores = codigos.map((cd_setor) => ({
    cd_setor, latitude: centro.get(cd_setor)?.latitude ?? null, longitude: centro.get(cd_setor)?.longitude ?? null,
    ...(agregados.get(cd_setor) ?? semAgregado),
  }));
  for (let i = 0; i < setores.length; i += LOTE) {
    await withRetry(() => db.from("m2_censo_setores").upsert(setores.slice(i, i + LOTE), { onConflict: "cd_setor" }), "Falha ao gravar setores do Censo (11.26)");
  }

  const ligacoes = predios.map((p) => linkBuilding(p, indice));
  for (let i = 0; i < ligacoes.length; i += LOTE) {
    const lote = ligacoes.slice(i, i + LOTE);
    await withRetry(() => db.rpc("m2_ligar_predios_censo", { linhas: lote as never }), "Falha ao ligar prédios ao Censo (11.26)");
  }

  return {
    setores: setores.length,
    setores_sem_centro: setores.filter((s) => s.latitude === null).length,
    enderecos_lidos, predios: predios.length, por_metodo: countByMethod(ligacoes),
  };
}
