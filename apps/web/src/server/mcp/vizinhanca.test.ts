// Épico 8.23 (regra 11.27): escolas e comércio perto do prédio (campo, nome da escola, texto e fontes).
import { describe, expect, it } from "vitest";
import { runTool } from "./ferramentas";
import { neighborhood, schoolName, type VizinhancaRpc } from "./vizinhanca";

// Resposta real de m2_vizinhanca_predio para o Edifício Jardim América (Rua da Consolação, 3064), carga
// local de 18/12/2026 (Censo Escolar 2024; comércio de 1 dos 10 arquivos da Receita, por isso pouco).
const JARDIM_AMERICA: VizinhancaRpc = {
  escolas_referencia: "Censo Escolar 2024 (INEP)",
  escolas_total: 7,
  escolas_publicas: 1,
  escolas_particulares: 6,
  escolas: [
    { nome: "ESC PART ESCOLA JARDINS", rede: "particular", infantil: true, fundamental: false, medio: false, distancia_m: 379 },
    { nome: "EMEI ANTONIO BRANCO LEFEVRE PROF", rede: "municipal", infantil: true, fundamental: false, medio: false, distancia_m: 475 },
    { nome: "IAVNE COLEGIO EFM", rede: "particular", infantil: true, fundamental: true, medio: true, distancia_m: 565 },
    { nome: "CAVALLIERI COLEGIO", rede: "particular", infantil: true, fundamental: true, medio: false, distancia_m: 764 },
    { nome: "ESC PART BRINCARTE B R I", rede: "particular", infantil: true, fundamental: false, medio: false, distancia_m: 875 },
  ],
  comercio_referencia: "CNPJ da Receita Federal, dez/2026",
  comercio: { mercado: 4, padaria: 1, restaurante_bar: 17 },
};

describe("11.27: nome da escola", () => {
  it("iniciais maiúsculas, siglas e letras soltas como estão, sem acrescentar palavra", () => {
    expect(schoolName("EMEI ANTONIO BRANCO LEFEVRE PROF")).toBe("EMEI Antonio Branco Lefevre Prof");
    expect(schoolName("IAVNE COLEGIO EFM")).toBe("Iavne Colegio EFM");
    expect(schoolName("ESC PART BRINCARTE B R I")).toBe("Esc Part Brincarte B R I");
    expect(schoolName("THEODORO DE MORAES PROFESSOR")).toBe("Theodoro de Moraes Professor");
    expect(schoolName("EE  DOM  PEDRO II")).toBe("EE Dom Pedro II");
  });
});

describe("11.27: vizinhança do prédio", () => {
  it("escolas com rede e etapas, comércio por grupo, fontes e o texto", () => {
    const v = neighborhood(JARDIM_AMERICA)!;
    expect(v.escolas).toMatchObject({ raio_m: 1000, total: 7, publicas: 1, particulares: 6 });
    expect(v.escolas!.mais_proximas[1]).toEqual({ nome: "EMEI Antonio Branco Lefevre Prof", rede: "pública municipal", publica: true, etapas: ["educação infantil"], distancia_m: 475 });
    expect(v.escolas!.mais_proximas).toHaveLength(5);
    expect(v.escolas!.fonte).toContain("Censo Escolar 2024 (INEP)");
    expect(v.comercio).toMatchObject({ raio_m: 500, mercados: 4, padarias: 1, farmacias: 0, restaurantes_e_bares: 17, academias: 0 });
    expect(v.comercio!.fonte).toContain("CNPJ da Receita Federal, dez/2026");
    expect(v.comercio!.aviso).toMatch(/não quer dizer loja aberta/);
    expect(v.texto).toBe(
      "A até 1 km há 7 escolas de educação básica (1 pública e 6 particulares); a mais próxima é Esc Part Escola Jardins (particular, educação infantil), a 380 m. " +
      "A até 500 m, a Receita Federal registra empresas ativas de 4 mercados, 1 padaria e 17 restaurantes e bares.",
    );
    // 11.27, passo 5: nunca "lojas abertas".
    expect(v.texto).not.toMatch(/abert/);
  });

  it("singular, etapas juntas e nenhum comércio", () => {
    const v = neighborhood({
      ...JARDIM_AMERICA, escolas_total: 1, escolas_publicas: 1, escolas_particulares: 0,
      escolas: [{ nome: "EE ALFREDO PAULINO", rede: "estadual", infantil: false, fundamental: true, medio: true, distancia_m: 267 }],
      comercio: {},
    })!;
    expect(v.texto).toBe(
      "A até 1 km há 1 escola de educação básica (1 pública); a mais próxima é EE Alfredo Paulino (pública estadual, ensino fundamental e ensino médio), a 270 m. " +
      "A até 500 m, a Receita Federal não registra empresa ativa de mercado, padaria, farmácia, restaurante ou academia.",
    );
  });

  it("sem escola no raio, diz isso; sem carga de uma fonte, só a outra aparece", () => {
    const semEscola = neighborhood({ ...JARDIM_AMERICA, escolas_total: 0, escolas_publicas: 0, escolas_particulares: 0, escolas: null })!;
    expect(semEscola.texto).toMatch(/^Não há escola de educação básica localizada a até 1 km\./);
    const soComercio = neighborhood({ ...JARDIM_AMERICA, escolas_referencia: null })!;
    expect(soComercio.escolas).toBeUndefined();
    expect(soComercio.texto).toMatch(/^A até 500 m/);
  });

  it("prédio sem coordenadas ou sem nenhuma carga não tem vizinhança", () => {
    expect(neighborhood(null)).toBeNull();
    expect(neighborhood({ ...JARDIM_AMERICA, escolas_referencia: null, comercio_referencia: null })).toBeNull();
  });
});

describe("11.27: vizinhança nas respostas do MCP", () => {
  const predio = {
    id: "p", logradouro: "RUA DA CONSOLACAO", numero: 3064, numeros_imovel: [3064], ano_construcao: 1975, qtd_pavimentos: 27, padrao_iptu: null,
    total_unidades_residenciais: 153, vagas_cadastro_proprio: false, fator_predio: null, bairro_id: 1, bairro: { nome: "Cerqueira César", slug: "cerqueira-cesar" },
  };
  // Banco falso: as tabelas devolvem o prédio; a RPC da vizinhança, a resposta dada (ou um erro).
  function banco(vizinhanca: VizinhancaRpc | null | Error) {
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
      if (nome !== "m2_vizinhanca_predio") return { data: [], error: null };
      return vizinhanca instanceof Error ? { data: null, error: { message: vizinhanca.message } } : { data: vizinhanca, error: null };
    };
    return { from: consulta, rpc } as never;
  }

  it("ficha_predio traz o campo vizinhanca e o parágrafo no fim da história", async () => {
    const r = await runTool(banco(JARDIM_AMERICA), "ficha_predio", { predio_id: "00000000-0000-0000-0000-000000000001" });
    expect((r.vizinhanca as { escolas: { total: number } }).escolas.total).toBe(7);
    expect((r.historia as { texto: string }).texto).toMatch(/a Receita Federal registra empresas ativas de 4 mercados.*\.$/);
  });

  it("sem coordenadas ou com a RPC fora do ar, a ficha sai sem vizinhança (é acréscimo)", async () => {
    const sem = await runTool(banco(null), "ficha_predio", { predio_id: "00000000-0000-0000-0000-000000000001" });
    expect(sem.vizinhanca).toBeUndefined();
    const fora = await runTool(banco(new Error("function m2_vizinhanca_predio does not exist")), "ficha_predio", { predio_id: "00000000-0000-0000-0000-000000000001" });
    expect(fora.vizinhanca).toBeUndefined();
    expect((fora.historia as { texto: string }).texto).not.toContain("escola");
  });
});
