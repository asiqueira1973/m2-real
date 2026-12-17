// Épico 8.22 (regra 11.26): leitura dos arquivos do Censo 2022 e ligação prédio → setor.
import { Readable } from "node:stream";
import { describe, expect, it } from "vitest";
import { CENSO_NUMERO_VIZINHO_MAX } from "../config/regras.js";
import { aggregateNumber, readAggregates, readCnefe } from "./leitor.js";
import { cnefeStreet, linkBuilding, newCnefeIndex, SetorCenters, type EnderecoCnefe, type PredioCenso } from "./ligacao.js";
import { countByMethod, findCensusFiles } from "./rotina.js";

const fluxo = (linhas: string[]) => Readable.from([Buffer.from(linhas.join("\r\n") + "\r\n", "latin1")]);

const S1 = "355030848000166";
const S2 = "355030848000167";
const S3 = "355030848000168";

describe("11.26: agregados por setor", () => {
  it("lê pelo nome da coluna, só a cidade, e trata o sigilo (X) como nulo", async () => {
    const r = await readAggregates({
      basico: fluxo([
        '"CD_SETOR";"SITUACAO";"NM_MUN";"v0001";"v0002";"v0003";"v0007"',
        `"${S1}";"Urbana";"São Paulo";"253";"151";"151";"115"`,
        `"${S2}";"Urbana";"São Paulo";"X";"20";"20";"X"`,
        '"330455705000001";"Urbana";"Rio de Janeiro";"999";"999";"999";"999"',
      ]),
      domicilio1: fluxo(['"setor";"V00047";"V00049"', `"${S1}";"33";"58"`, `"${S2}";"X";"X"`]),
      demografia: fluxo([
        '"CD_setor";"V01006";"V01031";"V01032";"V01033";"V01040";"V01041"',
        `"${S1}";"253";"10";"14";"12";"28";"17"`,
        `"${S2}";"40";"X";"1";"1";"2";"2"`,
      ]),
    });
    expect([...r.keys()]).toEqual([S1, S2]);
    expect(r.get(S1)).toEqual({ moradores: 253, domicilios: 151, domicilios_ocupados: 115, apartamentos: 58, moradores_ate_14: 36, moradores_60_mais: 45 });
    // Uma faixa protegida anula a soma: o sigilo não pode virar zero.
    expect(r.get(S2)).toEqual({ moradores: null, domicilios: 20, domicilios_ocupados: null, apartamentos: null, moradores_ate_14: null, moradores_60_mais: 4 });
  });

  it("falha com o nome da coluna que faltou (o IBGE mudou o layout)", async () => {
    await expect(readAggregates({ basico: fluxo(['"CD_SETOR";"v0001"', `"${S1}";"1"`]), domicilio1: fluxo(['"setor";"V00049"']), demografia: fluxo(['"CD_setor"']) }))
      .rejects.toThrow(/V0002, V0007/);
  });

  it("número do agregado: só inteiro", () => {
    expect(aggregateNumber("12")).toBe(12);
    expect(aggregateNumber("X")).toBeNull();
    expect(aggregateNumber("2,2")).toBeNull();
    expect(aggregateNumber("")).toBeNull();
  });
});

describe("11.26: CNEFE", () => {
  it("lê só a cidade, tira o sufixo do setor e normaliza o logradouro (11.5)", async () => {
    const lidos: EnderecoCnefe[] = [];
    const n = await readCnefe(fluxo([
      "COD_UNICO_ENDERECO;COD_MUNICIPIO;COD_SETOR;CEP;NOM_TIPO_SEGLOGR;NOM_TITULO_SEGLOGR;NOM_SEGLOGR;NUM_ENDERECO;LATITUDE;LONGITUDE;COD_ESPECIE",
      `1;3550308;${S1}P;05058020;RUA;;CAMBURIU;651;-23.537367;-46.708970;1`,
      `2;3550308;${S1}P;05058020;AVENIDA;DOUTOR;ARNALDO;0;-23.5;-46.7;1`,
      `3;3304557;330455705000001P;20000000;RUA;;X;1;-22.9;-43.2;1`,
    ]), (e) => lidos.push(e));
    expect(n).toBe(2);
    expect(lidos[0]).toEqual({ setor: S1, cep: "05058020", numero: 651, logradouro: "RUA CAMBURIU", latitude: -23.537367, longitude: -46.70897 });
    // Número 0 é "sem número" no CNEFE.
    expect(lidos[1]).toMatchObject({ numero: null, logradouro: "AVENIDA DOUTOR ARNALDO" });
  });

  it("logradouro com abreviação e acento fica igual ao de m2_predios", () => {
    expect(cnefeStreet("R", "PROF", "José Bonifácio")).toBe("RUA PROFESSOR JOSE BONIFACIO");
  });
});

describe("11.26: ligação prédio → setor", () => {
  const e = (setor: string, cep: string, numero: number | null, logradouro = "RUA CAMBURIU", lat = -23.5, lon = -46.7): EnderecoCnefe => ({ setor, cep, numero, logradouro, latitude: lat, longitude: lon });
  const predio = (x: Partial<PredioCenso>): PredioCenso => ({ id: "p", cep: "05058020", numero: 651, numeros_imovel: [], logradouro: "RUA CAMBURIU", ...x });
  const indice = (predios: PredioCenso[], enderecos: EnderecoCnefe[]) => {
    const i = newCnefeIndex(predios);
    for (const x of enderecos) i.adicionar(x);
    return i.indice;
  };

  it("endereço exato: o setor mais votado e o centro dos endereços", () => {
    const p = predio({});
    const r = linkBuilding(p, indice([p], [e(S1, "05058020", 651, "RUA CAMBURIU", -23.5, -46.7), e(S1, "05058020", 651, "RUA CAMBURIU", -23.6, -46.8), e(S2, "05058020", 651)]));
    expect(r).toEqual({ id: "p", censo_setor: S1, censo_metodo: "endereco", latitude: -23.533333, longitude: -46.733333 });
  });

  it("endereço exato por um dos números do imóvel", () => {
    const p = predio({ numero: 650, numeros_imovel: [651] });
    expect(linkBuilding(p, indice([p], [e(S2, "05058020", 651)])).censo_metodo).toBe("endereco");
  });

  it("número vizinho no mesmo CEP, até o limite da regra", () => {
    const p = predio({ numero: 600 });
    const r = linkBuilding(p, indice([p], [e(S2, "05058020", 600 + CENSO_NUMERO_VIZINHO_MAX), e(S3, "05058020", 600 + CENSO_NUMERO_VIZINHO_MAX + 50)]));
    expect(r).toMatchObject({ censo_setor: S2, censo_metodo: "numero_vizinho" });
  });

  it("logradouro + número quando o CEP do IPTU não está no CNEFE", () => {
    const p = predio({ cep: "05058999" });
    expect(linkBuilding(p, indice([p], [e(S3, "05058020", 651)]))).toMatchObject({ censo_setor: S3, censo_metodo: "logradouro" });
  });

  it("só o CEP: o setor com mais endereços", () => {
    const p = predio({ numero: 10 });
    const r = linkBuilding(p, indice([p], [e(S2, "05058020", 900), e(S3, "05058020", 950), e(S3, "05058020", 990)]));
    expect(r).toMatchObject({ censo_setor: S3, censo_metodo: "cep" });
  });

  it("sem nenhum dos quatro, fica sem setor (não inventa)", () => {
    const p = predio({ cep: "01000000", logradouro: "RUA OUTRA" });
    expect(linkBuilding(p, indice([p], [e(S1, "05058020", 651)]))).toEqual({ id: "p", censo_setor: null, censo_metodo: null, latitude: null, longitude: null });
  });

  it("endereço sem coordenada não liga pelo método e passa ao seguinte", () => {
    const p = predio({});
    const semCoord = { ...e(S1, "05058020", 651), latitude: null, longitude: null };
    expect(linkBuilding(p, indice([p], [semCoord, e(S2, "05058020", 660)]))).toMatchObject({ censo_setor: S2, censo_metodo: "numero_vizinho" });
  });

  it("conta os prédios por método", () => {
    expect(countByMethod([
      { id: "a", censo_setor: S1, censo_metodo: "endereco", latitude: 0, longitude: 0 },
      { id: "b", censo_setor: null, censo_metodo: null, latitude: null, longitude: null },
    ])).toEqual({ endereco: 1, numero_vizinho: 0, logradouro: 0, cep: 0, sem_setor: 1 });
  });
});

describe("11.26: centro dos setores e arquivos da pasta", () => {
  it("centro é a média das coordenadas; endereço sem coordenada não conta", () => {
    const c = new SetorCenters();
    c.add(S1, -23.5, -46.7);
    c.add(S1, -23.6, -46.8);
    c.add(S1, null, null);
    expect(c.centers().get(S1)).toEqual({ latitude: -23.55, longitude: -46.75 });
  });

  it("acha os quatro arquivos, preferindo o .csv ao .zip", () => {
    const r = findCensusFiles([
      "Agregados_por_setores_basico_BR_20260520.zip", "Agregados_por_setores_basico_BR.csv",
      "Agregados_por_setores_caracteristicas_domicilio1_BR_20261021.csv", "Agregados_por_setores_demografia_BR.zip", "3550308_SAO_PAULO.zip",
    ]);
    expect(r).toEqual({
      basico: "Agregados_por_setores_basico_BR.csv", domicilio1: "Agregados_por_setores_caracteristicas_domicilio1_BR_20261021.csv",
      demografia: "Agregados_por_setores_demografia_BR.zip", cnefe: "3550308_SAO_PAULO.zip",
    });
  });

  it("diz quais arquivos faltam", () => {
    expect(() => findCensusFiles(["3550308_SAO_PAULO.csv"])).toThrow(/basico, domicilio1, demografia/);
  });
});
