import { describe, expect, it } from "vitest";
import { formatMeasure, measurePrefixes, toAnnotations } from "./medicao.js";
import type { IptuRow } from "./montagem.js";

// Linhas fictícias: só os campos que a medição usa importam.
const linha = (cep: string, bairro: string | null, logradouro: string, uso: string): IptuRow => ({
  sql: "00000000000", exercicio: 2026, numeroCondominio: null, logradouro, numero: 1, complemento: null, bairro, cep,
  fracaoIdeal: null, areaConstruida: 100, anoConstrucao: 1970, pavimentos: 10, uso, padrao: null,
});
const APTO = "Apartamento em condomínio";
const CASA = "Residência";

describe("medição de bairro novo no IPTU (8.37)", () => {
  const rows = [
    linha("01235010", "PACAEMBU", "R ATIBAIA", APTO),
    linha("01235010", "Pacaembú", "R ATIBAIA", APTO),
    linha("01235020", "PACAEMBU", "R OUTRA", CASA),
    linha("01235030", "PERDIZES", "R ATIBAIA", APTO),
    linha("01235040", null, "R OUTRA", CASA),
    linha("01240000", "HIGIENOPOLIS", "R ARACAJU", APTO),
    linha("01234000", "PACAEMBU", "R TERCEIRA", CASA),
  ];

  it("conta por prefixo de 5 dígitos, com o nome normalizado, e só os prefixos em que o nome aparece", () => {
    const m = measurePrefixes(rows, /^PACAEMBU$/);
    expect(m.map((x) => x.prefixo)).toEqual(["01235", "01234"]);
    expect(m[0]).toMatchObject({ imoveis: 5, apartamentos: 3, doBairro: 3, apartamentosDoBairro: 2 });
    expect(m[0]!.nomes).toEqual([["PACAEMBU", 3], ["(vazio)", 1], ["PERDIZES", 1]]);
    expect(m[0]!.ruas).toEqual([["R ATIBAIA", 3]]);
  });

  it("escreve uma linha por prefixo", () => {
    const [primeiro] = measurePrefixes(rows, /^PACAEMBU$/);
    expect(formatMeasure(primeiro!)).toBe(
      "01235: 5 imóveis (3 apto) | com o nome: 3 (2 apto) | nomes: PACAEMBU 3, (vazio) 1, PERDIZES 1 | ruas com apto: R ATIBAIA 3",
    );
  });

  it("divide o texto em anotações do Actions e codifica as quebras de linha", () => {
    const a = toAnnotations(["a".repeat(10), "b".repeat(10), "c".repeat(10)], "Medicao", 25);
    expect(a).toEqual([
      `::notice title=Medicao (1/2)::${"a".repeat(10)}%0A${"b".repeat(10)}`,
      `::notice title=Medicao (2/2)::${"c".repeat(10)}`,
    ]);
    expect(toAnnotations(["50% dos imóveis"], "M")).toEqual(["::notice title=M (1/1)::50%25 dos imóveis"]);
  });
});
