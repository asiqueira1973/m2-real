// Épico 8.22 (regra 11.26): entorno do prédio pelo Censo 2022 (indicadores, mínimo de moradores, texto e fonte).
import { CENSO_MIN_MORADORES_ENTORNO, CENSO_RAIO_ENTORNO_M } from "@m2-real/ingestao/regras";
import { describe, expect, it } from "vitest";
import { FONTE_CENSO, surroundings, type SomaCenso } from "./entorno";
import { runTool } from "./ferramentas";

// Somas reais da Rua Camburiu, 651 (raio de 500 m) e da cidade, carga do Censo 2022 de 17/12/2026.
const RAIO: SomaCenso = {
  area: "entorno", setores: 24, moradores: 6764, domicilios: 3314, domicilios_ocupados: 2812, moradores_com_domicilio: 6764,
  apartamentos: 1335, ocupados_com_tipo: 2812, moradores_ate_14: 764, moradores_60_mais: 1703, moradores_com_idade: 6489,
};
const CIDADE: SomaCenso = {
  area: "cidade", setores: 28594, moradores: 11451999, domicilios: 4996529, domicilios_ocupados: 4316336, moradores_com_domicilio: 11451999,
  apartamentos: 1433560, ocupados_com_tipo: 4002486, moradores_ate_14: 1909714, moradores_60_mais: 1968143, moradores_com_idade: 11114927,
};

describe("11.26: entorno do prédio", () => {
  it("indicadores do raio com a cidade ao lado, a fonte e o texto", () => {
    const e = surroundings([RAIO, CIDADE])!;
    expect(e).toMatchObject({
      raio_m: CENSO_RAIO_ENTORNO_M, setores: 24, moradores: 6764, domicilios: 3314,
      pct_apartamentos: 47, moradores_por_domicilio: 2.4, pct_ate_14_anos: 12, pct_60_anos_ou_mais: 26,
      cidade: { pct_apartamentos: 36, moradores_por_domicilio: 2.7, pct_ate_14_anos: 17, pct_60_anos_ou_mais: 18 },
      fonte: FONTE_CENSO,
    });
    expect(e.texto).toBe(
      `No entorno do prédio, num raio de ${CENSO_RAIO_ENTORNO_M} m, o Censo 2022 contou 6.764 moradores em 3.314 domicílios. ` +
      "47% dos domicílios ocupados são apartamentos (na cidade, 36%). " +
      "26% dos moradores têm 60 anos ou mais (na cidade, 18%) e 12% têm até 14 anos (na cidade, 17%).",
    );
    expect(FONTE_CENSO).toContain("Censo 2022 (IBGE)");
  });

  it("prédio sem setor (nenhuma linha) não tem entorno", () => {
    expect(surroundings([])).toBeNull();
  });

  it("abaixo do mínimo de moradores, não mostra (passo 5)", () => {
    expect(surroundings([{ ...RAIO, moradores: CENSO_MIN_MORADORES_ENTORNO - 1 }, CIDADE])).toBeNull();
    expect(surroundings([{ ...RAIO, moradores: CENSO_MIN_MORADORES_ENTORNO }, CIDADE])).not.toBeNull();
  });

  it("valor protegido em todos os setores: a frase sai, sem inventar número", () => {
    const e = surroundings([{ ...RAIO, apartamentos: 0, ocupados_com_tipo: 0, moradores_60_mais: 0, moradores_ate_14: 0, moradores_com_idade: 0 }, CIDADE])!;
    expect(e.pct_apartamentos).toBeNull();
    expect(e.pct_60_anos_ou_mais).toBeNull();
    expect(e.texto).toBe(`No entorno do prédio, num raio de ${CENSO_RAIO_ENTORNO_M} m, o Censo 2022 contou 6.764 moradores em 3.314 domicílios.`);
  });

  it("só a faixa até 14 anos conhecida: a frase diz de quem é", () => {
    const e = surroundings([{ ...RAIO, moradores_60_mais: 0 }, CIDADE])!;
    expect(e.texto).toContain("0% dos moradores têm 60 anos ou mais");
    const s = surroundings([RAIO, { ...CIDADE }])!;
    expect(s.texto).not.toContain("dos moradores têm até 14");
  });
});

describe("11.26: entorno nas respostas do MCP", () => {
  const predio = {
    id: "p", logradouro: "RUA CAMBURIU", numero: 651, numeros_imovel: [651], ano_construcao: 2012, qtd_pavimentos: 21, padrao_iptu: null,
    total_unidades_residenciais: 62, vagas_cadastro_proprio: false, fator_predio: null, bairro_id: 1, bairro: { nome: "Alto da Lapa", slug: "alto-da-lapa" },
  };
  // Banco falso: as tabelas devolvem as linhas dadas; a RPC do entorno, as somas (ou um erro).
  function banco(entorno: SomaCenso[] | Error) {
    const consulta = (tabela: string) => {
      const linhas = tabela === "m2_predios" ? [predio] : [];
      const q: Record<string, unknown> = {};
      for (const m of ["select", "eq", "gte", "lte", "in", "order", "range", "limit", "not", "is", "neq", "or", "lt", "gt", "filter"]) q[m] = () => q;
      q.maybeSingle = async () => ({ data: linhas[0] ?? null, error: null });
      q.single = q.maybeSingle;
      q.then = (ok: (v: unknown) => unknown) => ok({ data: linhas, error: null });
      return q;
    };
    const rpc = async (nome: string) => {
      if (nome !== "m2_entorno_predio") return { data: [], error: null };
      return entorno instanceof Error ? { data: null, error: { message: entorno.message } } : { data: entorno, error: null };
    };
    return { from: consulta, rpc } as never;
  }

  it("ficha_predio traz o campo entorno e o parágrafo no fim da história", async () => {
    const r = await runTool(banco([RAIO, CIDADE]), "ficha_predio", { predio_id: "00000000-0000-0000-0000-000000000001" });
    expect((r.entorno as { pct_apartamentos: number }).pct_apartamentos).toBe(47);
    expect((r.historia as { texto: string }).texto).toContain("o Censo 2022 contou 6.764 moradores");
  });

  it("sem setor ou com a RPC fora do ar, a ficha sai sem entorno (é acréscimo)", async () => {
    const semSetor = await runTool(banco([]), "ficha_predio", { predio_id: "00000000-0000-0000-0000-000000000001" });
    expect(semSetor.entorno).toBeUndefined();
    const fora = await runTool(banco(new Error("function m2_entorno_predio does not exist")), "ficha_predio", { predio_id: "00000000-0000-0000-0000-000000000001" });
    expect(fora.entorno).toBeUndefined();
    expect((fora.historia as { texto: string }).texto).not.toContain("Censo");
  });
});
