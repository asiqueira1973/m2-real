// Épico 8.35 (regra 11.33): leitura da camada de bens tombados do GeoSampa e casamento com os prédios.
import { describe, expect, it } from "vitest";
import { baseCondominium, layerDate, matchBuildings, readLayer } from "./rotina.js";

// Registros reais da camada geoportal:patrimonio_cultural_bem_tombado (WFS do GeoSampa, 26/12/2026),
// só com as propriedades que a carga pede.
const feicao = (p: Record<string, unknown>) => ({ type: "Feature", properties: { tx_resolucao_iphan: "não consta", an_tombamento_uniao: 0, dt_carga: "2026-12-14Z", ...p } });
const CAMADA = {
  type: "FeatureCollection",
  features: [
    // Bretagne: Av. Higienópolis, 938 (condomínio 07 da quadra 020-094).
    feicao({ cd_identificador: 101, cd_setor_fiscal: "020", cd_quadra_fiscal: "094", cd_condominio: "07", cd_lote: "0000", tx_situacao_tombamento: "TOMBADO",
      tx_resolucao_conpresp: "RES. 03/95", an_tombamento_municipio: 1995, tx_resolucao_condephaat: "RES SC 49/19", an_tombamento_estado: 2019, tx_link_resolucao: "https://exemplo/bretagne.pdf" }),
    // Lote sem condomínio na mesma quadra (Av. Higienópolis, 890): "00" nunca casa.
    feicao({ cd_identificador: 102, cd_setor_fiscal: "020", cd_quadra_fiscal: "094", cd_condominio: "00", cd_lote: "0007", tx_situacao_tombamento: "TOMBADO",
      tx_resolucao_conpresp: "RES. 21/13", an_tombamento_municipio: 2013, tx_resolucao_condephaat: "RES SC 49/19", an_tombamento_estado: 2019, tx_link_resolucao: " " }),
    // Área sem lote nem condomínio (parque): campos em branco, não casa.
    feicao({ cd_identificador: 103, cd_setor_fiscal: " ", cd_quadra_fiscal: " ", cd_condominio: " ", cd_lote: " ", tx_situacao_tombamento: "TOMBADO",
      tx_resolucao_conpresp: "RES. 17/2004", an_tombamento_municipio: 2004, tx_resolucao_condephaat: "não consta", an_tombamento_estado: 0, tx_link_resolucao: "https://exemplo/parque.pdf" }),
    // Processo aberto, sem resolução municipal.
    feicao({ cd_identificador: 104, cd_setor_fiscal: "006", cd_quadra_fiscal: "006", cd_condominio: "01", cd_lote: "0000", tx_situacao_tombamento: "APT / ESTUDO",
      tx_resolucao_conpresp: "não consta", an_tombamento_municipio: 0, tx_resolucao_condephaat: "Proc. SC 26.334/88", an_tombamento_estado: 0, tx_link_resolucao: "https://exemplo/esther.pdf" }),
    // Situação em branco: fora.
    feicao({ cd_identificador: 105, cd_setor_fiscal: "010", cd_quadra_fiscal: "003", cd_condominio: "02", cd_lote: "0000", tx_situacao_tombamento: " ",
      tx_resolucao_conpresp: "RES. 29/18", an_tombamento_municipio: 2018, tx_resolucao_condephaat: "não consta", an_tombamento_estado: 0, tx_link_resolucao: null }),
  ],
};

describe("11.33: leitura da camada", () => {
  it("normaliza: 'não consta', ano 0 e branco viram nulo; situação em branco sai", () => {
    const r = readLayer(CAMADA);
    expect(r.registros.map((x) => x.identificador)).toEqual([101, 102, 103, 104]);
    expect(r.sem_situacao).toBe(1);
    expect(r.registros[0]).toEqual({
      identificador: 101, setor: "020", quadra: "094", condominio: "07", situacao: "TOMBADO",
      conpresp_resolucao: "RES. 03/95", conpresp_ano: 1995, condephaat_resolucao: "RES SC 49/19", condephaat_ano: 2019,
      iphan_resolucao: null, iphan_ano: null, link: "https://exemplo/bretagne.pdf",
    });
    expect(r.registros[1]!.link).toBeNull();
    expect(r.registros[2]).toMatchObject({ setor: null, quadra: null, condominio: null, condephaat_resolucao: null, condephaat_ano: null });
    expect(r.registros[3]).toMatchObject({ situacao: "APT / ESTUDO", conpresp_resolucao: null, conpresp_ano: null });
  });

  it("data da carga do GeoSampa", () => {
    expect(layerDate(CAMADA)).toBe("2026-12-14");
  });

  it("camada sem feições ou fora do formato: erro antes de mexer no banco", () => {
    expect(() => readLayer({ type: "FeatureCollection", features: [] })).toThrow(/vazia/);
    expect(() => readLayer({ erro: "x" })).toThrow(/formato/);
    // O WFS corta no limite de feições do servidor: cortada, a carga apagaria tombamentos que existem.
    expect(() => readLayer({ ...CAMADA, numberMatched: 6410 })).toThrow(/cortada \(5 de 6410/);
  });
});

describe("11.33: casamento com os prédios", () => {
  it("condomínio da base sem o dígito ('07-8' → '07')", () => {
    expect(baseCondominium("07-8")).toBe("07");
    expect(baseCondominium("01")).toBe("01");
  });

  it("setor, quadra e condomínio; '00' e branco nunca casam", () => {
    const predios = [
      { id: "bretagne", setor: "020", quadra: "094", numero_condominio: "07-8" },
      { id: "vizinho", setor: "020", quadra: "094", numero_condominio: "25-1" },
      { id: "esther", setor: "006", quadra: "006", numero_condominio: "01-9" },
      { id: "lote", setor: "020", quadra: "094", numero_condominio: "00-0" },
    ];
    const linhas = matchBuildings(readLayer(CAMADA).registros, predios);
    expect(linhas.map((l) => [l.predio_id, l.identificador])).toEqual([["bretagne", 101], ["esther", 104]]);
    expect(linhas[0]).toMatchObject({ situacao: "TOMBADO", conpresp_ano: 1995, condephaat_ano: 2019 });
  });
});
