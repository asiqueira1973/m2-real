/**
 * Leitura das planilhas de boletins de ocorrência da SSP-SP (regra 11.28; épico 8.24).
 *
 * Duas planilhas por ano, publicadas em "Consultas" do portal da SSP:
 * - `SPDadosCriminais_<ano>.xlsx`: um boletim por linha e natureza, em abas de semestre (JAN-JUN, JUL-DEZ),
 *   com o mês estatístico (ANO_ESTATISTICA, MES_ESTATISTICA) e a posição (LATITUDE, LONGITUDE);
 * - `CelularesSubtraidos_<ano>.xlsx`: um celular por linha (o mesmo boletim pode ter vários), com a
 *   rubrica e o mês de registro (ANO_REGISTRO_BO, MES_REGISTRO_BO).
 * As colunas são lidas pelo nome do cabeçalho, nunca pela posição; abas sem esse cabeçalho (dicionário,
 * metodologia) são ignoradas. Só sai daqui o grupo, o mês e a posição de cada ocorrência: nenhum dado do
 * boletim fica guardado (princípio 4). A chave do boletim serve só para não contar duas vezes.
 */
import { OCORRENCIAS_NATUREZAS, OCORRENCIAS_RUBRICAS_CELULAR } from "../config/regras.js";
import { readRows, type CellValue } from "../shared/xlsx.js";

/** As seis contagens da regra 11.28. */
export type GrupoOcorrencia = keyof typeof OCORRENCIAS_NATUREZAS | keyof typeof OCORRENCIAS_RUBRICAS_CELULAR;

export const GRUPOS_OCORRENCIA: readonly GrupoOcorrencia[] = ["roubos", "furtos", "roubos_veiculo", "furtos_veiculo", "roubos_celular", "furtos_celular"];

/** Uma ocorrência: grupo, mês (AAAA-MM) e posição. */
export interface Ocorrencia {
  grupo: GrupoOcorrencia;
  mes: string;
  latitude: number;
  longitude: number;
}

/** Caixa de latitude e longitude: só as ocorrências dentro dela interessam (perto dos prédios). */
export interface Caixa {
  latMin: number;
  latMax: number;
  lonMin: number;
  lonMax: number;
}

/** O que a leitura de uma planilha encontrou. */
export interface LeituraSsp {
  linhas: number;            // linhas de dados lidas
  nos_grupos: number;        // linhas das naturezas ou rubricas da regra
  repetidas: number;         // mesmo boletim e grupo já contado (outro celular, outra versão)
  sem_posicao: number;       // sem coordenada (zero, vazia ou endereço vedado)
  fora_da_caixa: number;     // longe de todos os prédios
  ocorrencias: number;       // devolvidas
}

export const leituraVazia = (): LeituraSsp => ({ linhas: 0, nos_grupos: 0, repetidas: 0, sem_posicao: 0, fora_da_caixa: 0, ocorrencias: 0 });

/** Número de uma célula (aceita "−23,55" com vírgula); nulo se não for número. */
export function toNumber(v: CellValue): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string" || !v.trim()) return null;
  const n = Number(v.trim().replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/** Tipo da planilha, pelo nome do arquivo. */
export type TipoPlanilha = "criminais" | "celulares";

/** Colunas exigidas de cada tipo. */
const COLUNAS: Record<TipoPlanilha, readonly string[]> = {
  criminais: ["NOME_DELEGACIA", "NUM_BO", "ANO_BO", "NATUREZA_APURADA", "LATITUDE", "LONGITUDE", "ANO_ESTATISTICA", "MES_ESTATISTICA"],
  celulares: ["NOME_DELEGACIA", "NUM_BO", "ANO_BO", "RUBRICA", "LATITUDE", "LONGITUDE", "ANO_REGISTRO_BO", "MES_REGISTRO_BO"],
};

/** Grupo da linha pela natureza (criminais) ou rubrica (celulares); nulo fora da regra 11.28. */
export function groupOf(tipo: TipoPlanilha, texto: string): GrupoOcorrencia | null {
  if (tipo === "criminais") {
    for (const [g, natureza] of Object.entries(OCORRENCIAS_NATUREZAS)) if (texto.trim() === natureza) return g as GrupoOcorrencia;
    return null;
  }
  for (const [g, re] of Object.entries(OCORRENCIAS_RUBRICAS_CELULAR)) if (re.test(texto.trim())) return g as GrupoOcorrencia;
  return null;
}

/**
 * Lê uma planilha da SSP. Recebe: o .xlsx, o tipo, a caixa dos prédios e o conjunto de boletins já
 * contados (compartilhado entre os arquivos, porque o mesmo boletim pode voltar noutra versão ou noutra
 * planilha). Devolve: as ocorrências dos grupos, de todos os meses da planilha (a janela de 12 meses é
 * aplicada por quem chama, que só sabe o último mês depois de ler a planilha mais recente), e a contagem
 * da leitura. Lança erro se nenhuma aba tiver as colunas do tipo (a SSP mudou o layout).
 */
export async function readSsp(buffer: Buffer, tipo: TipoPlanilha, caixa: Caixa, vistos: Set<string>): Promise<{ ocorrencias: Ocorrencia[]; leitura: LeituraSsp }> {
  const ocorrencias: Ocorrencia[] = [];
  const leitura = leituraVazia();
  const colunas = new Map<string, Record<string, number> | null>();
  const [cTexto, cAno, cMes] = tipo === "criminais" ? ["NATUREZA_APURADA", "ANO_ESTATISTICA", "MES_ESTATISTICA"] : ["RUBRICA", "ANO_REGISTRO_BO", "MES_REGISTRO_BO"];

  await readRows(buffer, () => true, (aba, linha, v) => {
    if (linha === 1) {
      const idx: Record<string, number> = {};
      v.forEach((c, i) => { if (typeof c === "string") idx[c.trim()] = i; });
      colunas.set(aba, COLUNAS[tipo].every((c) => c in idx) ? idx : null);
      return;
    }
    const idx = colunas.get(aba);
    if (!idx) return;
    leitura.linhas++;
    const grupo = groupOf(tipo, String(v[idx[cTexto]!] ?? ""));
    if (!grupo) return;
    const ano = toNumber(v[idx[cAno]!] ?? null), mesN = toNumber(v[idx[cMes]!] ?? null);
    if (!ano || !mesN) return;
    const mes = `${ano}-${String(mesN).padStart(2, "0")}`;
    leitura.nos_grupos++;
    const lat = toNumber(v[idx.LATITUDE!] ?? null), lon = toNumber(v[idx.LONGITUDE!] ?? null);
    if (lat === null || lon === null || lat === 0 || lon === 0) { leitura.sem_posicao++; return; }
    if (lat < caixa.latMin || lat > caixa.latMax || lon < caixa.lonMin || lon > caixa.lonMax) { leitura.fora_da_caixa++; return; }
    // Um boletim conta uma vez por grupo (vários celulares, várias versões do mesmo boletim).
    const chave = `${tipo}|${v[idx.NOME_DELEGACIA!] ?? ""}|${v[idx.ANO_BO!] ?? ""}|${v[idx.NUM_BO!] ?? ""}|${grupo}`;
    if (vistos.has(chave)) { leitura.repetidas++; return; }
    vistos.add(chave);
    ocorrencias.push({ grupo, mes, latitude: lat, longitude: lon });
  });

  if (![...colunas.values()].some(Boolean)) throw new Error(`Planilha de ${tipo} da SSP sem as colunas ${COLUNAS[tipo].join(", ")}: o layout mudou.`);
  leitura.ocorrencias = ocorrencias.length;
  return { ocorrencias, leitura };
}
