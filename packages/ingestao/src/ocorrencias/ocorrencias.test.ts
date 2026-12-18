// Épico 8.24 (regra 11.28): leitura das planilhas da SSP, janela de 12 meses e contagem a até 500 m do prédio.
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { OCORRENCIAS_RAIO_M } from "../config/regras.js";
import { groupOf, readSsp, toNumber, type Caixa, type Ocorrencia } from "./leitor.js";
import { boxAround, countNear, distanceM, findSspFiles, monthLabel, sspReference, windowEnding } from "./rotina.js";

const CAIXA: Caixa = { latMin: -23.7, latMax: -23.4, lonMin: -46.8, lonMax: -46.5 };

/** Planilha no layout da SSP: uma aba de explicação (sem as colunas) e uma de dados. */
async function xlsx(cabecalho: string[], linhas: unknown[][]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.addWorksheet("Campos da Tabela").addRow(["A PRESENTE TABELA TEM POR FINALIDADE ESCLARECER OS CAMPOS"]);
  const ws = wb.addWorksheet("JAN-JUN_2026");
  ws.addRow(cabecalho);
  for (const l of linhas) ws.addRow(l);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

const CRIMES = ["NOME_DELEGACIA", "NUM_BO", "ANO_BO", "BAIRRO", "LOGRADOURO", "LATITUDE", "LONGITUDE", "NATUREZA_APURADA", "MES_ESTATISTICA", "ANO_ESTATISTICA"];
const CELULARES = ["ID_DELEGACIA", "NOME_DELEGACIA", "ANO_BO", "NUM_BO", "RUBRICA", "LATITUDE", "LONGITUDE", "MARCA_OBJETO", "MES_REGISTRO_BO", "ANO_REGISTRO_BO"];

describe("grupos da regra 11.28", () => {
  it("naturezas dos crimes: roubo e furto 'outros' e de veículo; carga e o resto ficam fora", () => {
    expect(groupOf("criminais", "ROUBO - OUTROS")).toBe("roubos");
    expect(groupOf("criminais", "FURTO - OUTROS")).toBe("furtos");
    expect(groupOf("criminais", "ROUBO DE VEÍCULO")).toBe("roubos_veiculo");
    expect(groupOf("criminais", "FURTO DE VEÍCULO")).toBe("furtos_veiculo");
    expect(groupOf("criminais", "ROUBO DE CARGA")).toBeNull();
    expect(groupOf("criminais", "LESÃO CORPORAL DOLOSA")).toBeNull();
  });
  it("rubricas do celular: roubo e furto; perda, extravio e estelionato ficam fora", () => {
    expect(groupOf("celulares", "Roubo (art. 157)")).toBe("roubos_celular");
    expect(groupOf("celulares", "Furto (art. 155)")).toBe("furtos_celular");
    expect(groupOf("celulares", "Perda/Extravio")).toBeNull();
    expect(groupOf("celulares", "Estelionato (art. 171)")).toBeNull();
    expect(groupOf("celulares", "Furto de coisa comum (art. 156)")).toBeNull();
  });
  it("número com vírgula ou texto vira número; vazio e NULL viram nulo", () => {
    expect(toNumber("-23,55")).toBe(-23.55);
    expect(toNumber(-46.6)).toBe(-46.6);
    expect(toNumber("NULL")).toBeNull();
    expect(toNumber("")).toBeNull();
  });
});

describe("leitura das planilhas da SSP (11.28)", () => {
  it("crimes: lê pelo nome da coluna, descarta sem posição, fora da caixa e repetidos", async () => {
    const buf = await xlsx(CRIMES, [
      ["01º D.P. SE", "AA1", 2026, "SE", "RUA A", -23.55, -46.63, "ROUBO - OUTROS", 3, 2026],
      ["01º D.P. SE", "AA1", 2026, "SE", "RUA A", -23.55, -46.63, "ROUBO - OUTROS", 3, 2026], // mesma linha de novo
      ["01º D.P. SE", "AA1", 2026, "SE", "RUA A", -23.55, -46.63, "FURTO - OUTROS", 3, 2026], // mesmo boletim, outro grupo: conta
      ["01ª DDM", "AA2", 2026, "SE", "VEDAÇÃO DA DIVULGAÇÃO DOS DADOS RELATIVOS", 0, 0, "FURTO - OUTROS", 4, 2026],
      ["DP CAMPINAS", "AA3", 2026, "X", "RUA B", -22.9, -47.06, "FURTO DE VEÍCULO", 4, 2026],
      ["01º D.P. SE", "AA4", 2026, "SE", "RUA C", -23.56, -46.64, "LESÃO CORPORAL DOLOSA", 4, 2026],
    ]);
    const vistos = new Set<string>();
    const { ocorrencias, leitura } = await readSsp(buf, "criminais", CAIXA, vistos);
    expect(ocorrencias).toEqual([
      { grupo: "roubos", mes: "2026-03", latitude: -23.55, longitude: -46.63 },
      { grupo: "furtos", mes: "2026-03", latitude: -23.55, longitude: -46.63 },
    ]);
    expect(leitura).toMatchObject({ linhas: 6, nos_grupos: 5, repetidas: 1, sem_posicao: 1, fora_da_caixa: 1, ocorrencias: 2 });
    // O conjunto de vistos vale entre arquivos: o mesmo boletim noutra planilha não conta de novo.
    const outra = await readSsp(buf, "criminais", CAIXA, vistos);
    expect(outra.ocorrencias).toHaveLength(0);
  });
  it("celulares: vários aparelhos no mesmo boletim contam uma vez; perda fica fora", async () => {
    const buf = await xlsx(CELULARES, [
      [10101, "01º D.P. SE", 2026, "TB1", "Roubo (art. 157)", -23.55, -46.63, "Apple", 10, 2026],
      [10101, "01º D.P. SE", 2026, "TB1", "Roubo (art. 157)", -23.55, -46.63, "Samsung", 10, 2026],
      [10101, "01º D.P. SE", 2026, "TB2", "Furto (art. 155)", "-23,551", "-46,631", "Apple", 10, 2026],
      [10101, "01º D.P. SE", 2026, "TB3", "Perda/Extravio", -23.55, -46.63, "Apple", 10, 2026],
    ]);
    const { ocorrencias, leitura } = await readSsp(buf, "celulares", CAIXA, new Set());
    expect(ocorrencias.map((o) => o.grupo)).toEqual(["roubos_celular", "furtos_celular"]);
    expect(ocorrencias[1]).toMatchObject({ mes: "2026-10", latitude: -23.551, longitude: -46.631 });
    expect(leitura.repetidas).toBe(1);
  });
  it("planilha sem as colunas do tipo: erro em vez de carga vazia", async () => {
    const buf = await xlsx(["OUTRA", "COISA"], [[1, 2]]);
    await expect(readSsp(buf, "criminais", CAIXA, new Set())).rejects.toThrow(/layout mudou/);
  });
});

describe("janela, referência e arquivos (11.28)", () => {
  it("12 meses terminando no último publicado, atravessando o ano", () => {
    expect(windowEnding("2026-10")).toEqual(["2025-11", "2025-12", "2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10"]);
    expect(windowEnding("2026-12")[0]).toBe("2026-01");
  });
  it("referência cita a SSP e o período", () => {
    expect(monthLabel("2025-11")).toBe("nov/2025");
    expect(sspReference(windowEnding("2026-10"))).toBe("SSP-SP, boletins de ocorrência registrados de nov/2025 a out/2026");
  });
  it("acha as planilhas por tipo e ano", () => {
    const a = findSspFiles(["SPDadosCriminais_2026.xlsx", "SPDadosCriminais_2025.xlsx", "CelularesSubtraidos_2026.xlsx", "outro.zip"]);
    expect([...a.criminais.keys()].sort()).toEqual([2025, 2026]);
    expect(a.celulares.get(2026)).toBe("CelularesSubtraidos_2026.xlsx");
  });
});

describe("contagem a até 500 m (11.28, passo 3)", () => {
  const predio = { id: "p1", latitude: -23.55, longitude: -46.65 };
  // 1 grau de latitude ≈ 111.320 m: 0,0036° ≈ 400 m e 0,0054° ≈ 600 m.
  const oc = (grupo: Ocorrencia["grupo"], dLat: number): Ocorrencia => ({ grupo, mes: "2026-10", latitude: -23.55 + dLat, longitude: -46.65 });
  it("haversine confere com a conta de graus", () => {
    // Com o raio de 6.371 km, 1 grau de latitude no haversine dá 111.195 m: 0,0036° ≈ 400 m.
    expect(Math.round(distanceM(-23.55, -46.65, -23.5536, -46.65))).toBe(400);
  });
  it("conta só o que está no raio, por grupo; prédio sem nada fica com zero", () => {
    const longe = { id: "p2", latitude: -23.6, longitude: -46.7 };
    const r = countNear([predio, longe], [oc("roubos", 0), oc("roubos", 0.0036), oc("roubos", 0.0054), oc("furtos_celular", -0.0036)]);
    expect(r.get("p1")).toMatchObject({ roubos: 2, furtos_celular: 1, furtos: 0 });
    expect(Object.values(r.get("p2")!).every((n) => n === 0)).toBe(true);
  });
  it("a caixa dos prédios inclui o raio", () => {
    const c = boxAround([predio]);
    expect(c.latMax - predio.latitude).toBeCloseTo(OCORRENCIAS_RAIO_M / 111_320, 6);
  });
});
