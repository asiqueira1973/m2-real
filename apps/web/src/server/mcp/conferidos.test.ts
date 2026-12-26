// Épico 8.35 (regras 11.32 e 11.33): nome, ano e autoria conferidos, tombamento e texto da cobertura.
// Reproduz os erros relatados em 26/12/2026: o nome do prédio vinha de um anúncio só (Av. Higienópolis, 938
// aparecia como "Edifício Califórnia Gardens") e o ano era o do IPTU (Rua Piauí, 428 aparecia com 1970).
import { describe, expect, it } from "vitest";
import { buildingStory } from "./avaliacao";
import { buildingName } from "./dados";
import { resetHealthCache, runTool } from "./ferramentas";
import { aboutPayload } from "./sobre";
import { heritage, type TombamentoLinha } from "./tombamento";

const BRETAGNE = { nome: "Edifício Bretagne", autoria: "João Artacho Jurado", ano_inicio: 1952, ano_fim: 1959, fonte: "Prédios de São Paulo (livros)" };
const agora = new Date("2026-12-26T12:00:00Z");

describe("11.32: nome automático só com anúncios que concordam", () => {
  it("um anúncio só não dá nome ao prédio", () => {
    expect(buildingName([{ nome_condominio: "Edifício Califórnia Gardens" }])).toBeNull();
  });
  it("dois anúncios com o mesmo nome dão o nome", () => {
    expect(buildingName([{ nome_condominio: "Edifício Domus" }, { nome_condominio: " Edifício Domus " }, { nome_condominio: null }])).toBe("Edifício Domus");
  });
  it("empate entre dois nomes: sem nome (na dúvida, nenhum)", () => {
    const anuncios = ["A", "A", "B", "B"].map((n) => ({ nome_condominio: `Edifício ${n}` }));
    expect(buildingName(anuncios)).toBeNull();
  });
});

describe("11.32: história com nome, ano e autoria conferidos", () => {
  const predio = { nome: "Edifício Califórnia Gardens", endereco: "AVENIDA HIGIENOPOLIS, 938", bairro: "Higienópolis", ano_construcao: 1958, qtd_pavimentos: 9, total_unidades: 37 };

  it("o conferido manda no nome, no ano e traz a autoria, sem dizer arquiteto", () => {
    const h = buildingStory({ ...predio, conferido: BRETAGNE }, [], agora);
    expect(h.nome).toBe("Edifício Bretagne");
    expect(h.autoria).toBe("João Artacho Jurado");
    expect(h.idade_anos).toBe(67);
    expect(h.texto).toMatch(/^O Edifício Bretagne fica na Avenida Higienopolis, 938/);
    expect(h.texto).toContain("É um projeto de João Artacho Jurado, construído de 1952 a 1959, há 67 anos (fonte: Prédios de São Paulo (livros)).");
    expect(h.texto).not.toMatch(/Califórnia|1958|arquitet/i);
  });

  it("obra de um ano só", () => {
    const h = buildingStory({ ...predio, conferido: { ...BRETAGNE, nome: "Edifício Piauí", ano_inicio: 1952, ano_fim: null } }, [], agora);
    expect(h.texto).toContain("construído em 1952, há 74 anos");
  });

  it("sem conferido, fica como antes: ano do IPTU e sem autoria", () => {
    const h = buildingStory(predio, [], agora);
    expect(h.autoria).toBeNull();
    expect(h.texto).toMatch(/1958/);
    expect(h.texto).not.toMatch(/projeto de/);
  });
});

const ESTADUAL_E_MUNICIPAL: TombamentoLinha[] = [{
  situacao: "TOMBADO", conpresp_resolucao: "RES. 03/95", conpresp_ano: 1995, condephaat_resolucao: "RES SC 49/19", condephaat_ano: 2019,
  iphan_resolucao: null, iphan_ano: null, link: "https://www.prefeitura.sp.gov.br/cidade/upload/exemplo.pdf",
}];
const REFERENCIA = "GeoSampa, camada de bens tombados (dados de 14/12/2026)";

describe("11.33: tombamento", () => {
  it("tombado: órgãos, resolução, ano, link, fonte e a frase", () => {
    const t = heritage(ESTADUAL_E_MUNICIPAL, REFERENCIA)!;
    expect(t).toMatchObject({
      situacao: "tombado",
      orgaos: [
        { orgao: "Conpresp", esfera: "municipal", resolucao: "RES. 03/95", ano: 1995 },
        { orgao: "Condephaat", esfera: "estadual", resolucao: "RES SC 49/19", ano: 2019 },
      ],
      link: "https://www.prefeitura.sp.gov.br/cidade/upload/exemplo.pdf",
      fonte: REFERENCIA,
    });
    expect(t.texto).toBe("O prédio é tombado pelo Conpresp (municipal; RES. 03/95, de 1995) e pelo Condephaat (estadual; RES SC 49/19, de 2019).");
  });

  it("processo aberto (APT) não é dito tombado", () => {
    const t = heritage([{ ...ESTADUAL_E_MUNICIPAL[0]!, situacao: "APT", conpresp_resolucao: null, conpresp_ano: null, condephaat_ano: null }], REFERENCIA)!;
    expect(t.situacao).toBe("em processo de tombamento");
    expect(t.texto).toBe("O prédio tem processo de tombamento aberto no Condephaat (estadual; RES SC 49/19).");
  });

  it("sem registro na camada: nada (nunca dizer que não é tombado)", () => {
    expect(heritage([], REFERENCIA)).toBeNull();
  });
});

describe("8.35: ficha_predio com conferido e tombamento", () => {
  const predio = {
    id: "p", logradouro: "AVENIDA HIGIENOPOLIS", numero: 938, numeros_imovel: [938], ano_construcao: 1958, qtd_pavimentos: 9, padrao_iptu: null,
    total_unidades_residenciais: 37, vagas_cadastro_proprio: false, fator_predio: null, bairro_id: 1, bairro: { nome: "Higienópolis", slug: "higienopolis" },
  };
  const anuncio = { nome_condominio: "Edifício Califórnia Gardens", planta_id: null, preco_pedido: null, area_privativa: null, finalidade: "venda", coletado_em: null };
  /** Banco falso por tabela: prédio, conferido, carga ativa do tombamento e as linhas dela. */
  function banco(comConferido: boolean, comTombamento: boolean) {
    const tabelas: Record<string, unknown[]> = {
      m2_predios: [predio],
      m2_anuncios: [anuncio, anuncio],
      m2_predios_conferidos: comConferido ? [{ predio_id: "p", ...BRETAGNE }] : [],
      m2_cargas_vizinhanca: comTombamento ? [{ fonte: "tombamento", carga: "c1", referencia: REFERENCIA }] : [],
      m2_tombamentos_predio: comTombamento ? ESTADUAL_E_MUNICIPAL : [],
    };
    const consulta = (tabela: string) => {
      const linhas = tabelas[tabela] ?? [];
      const q: Record<string, unknown> = {};
      for (const m of ["select", "eq", "gte", "lte", "in", "order", "range", "limit", "not", "is", "neq", "or", "lt", "gt", "filter"]) q[m] = () => q;
      q.maybeSingle = async () => ({ data: linhas[0] ?? null, error: null });
      q.single = q.maybeSingle;
      q.then = (ok: (v: unknown) => unknown) => ok({ data: linhas, error: null });
      return q;
    };
    return { from: consulta, rpc: async () => ({ data: [], error: null }) } as never;
  }
  const id = { predio_id: "00000000-0000-0000-0000-000000000001" };

  it("com conferido: nome, ano e autoria conferidos, com o ano do IPTU ao lado", async () => {
    resetHealthCache();
    const r = await runTool(banco(true, true), "ficha_predio", id);
    expect(r).toMatchObject({ nome: "Edifício Bretagne", ano_construcao: 1959, ano_iptu: 1958 });
    expect(r.conferido).toEqual({ nome: "Edifício Bretagne", autoria: "João Artacho Jurado", anos: "1952 a 1959", fonte: "Prédios de São Paulo (livros)" });
    expect((r.tombamento as { situacao: string }).situacao).toBe("tombado");
    const texto = (r.historia as { texto: string }).texto;
    expect(texto).toContain("projeto de João Artacho Jurado");
    expect(texto).toContain("O prédio é tombado pelo Conpresp");
  });

  it("sem conferido nem tombamento: nome dos anúncios (2 que concordam), ano do IPTU e nada sobre tombamento", async () => {
    resetHealthCache();
    const r = await runTool(banco(false, false), "ficha_predio", id);
    expect(r).toMatchObject({ nome: "Edifício Califórnia Gardens", ano_construcao: 1958 });
    expect(r.ano_iptu).toBeUndefined();
    expect(r.conferido).toBeUndefined();
    expect(r.tombamento).toBeUndefined();
    expect((r.historia as { texto: string }).texto).not.toMatch(/tombad/i);
  });
});

describe("8.35: sobre", () => {
  it("cobertura explicada pelos selos que entram na conta", () => {
    expect(aboutPayload([], null).cobertura_explicada).toBe(
      "pct_cobertura = parte das vendas dos últimos 24 meses com área conferida (selo Confirmada ou Calibrada). As vendas com selo Indicativa ou Estimada também têm m², mas não entram nesta conta.",
    );
  });
  it("lista os prédios conferidos, com autoria, para buscar por autor", () => {
    const r = aboutPayload([], null, false, [{ predio_id: "p", nome: "Edifício Bretagne", endereco: "Avenida Higienópolis, 938", bairro: "Higienópolis", autoria: "João Artacho Jurado", anos: "1952 a 1959" }]);
    expect(r.predios_conferidos).toEqual([{ predio_id: "p", nome: "Edifício Bretagne", endereco: "Avenida Higienópolis, 938", bairro: "Higienópolis", autoria: "João Artacho Jurado", anos: "1952 a 1959" }]);
    expect(r.predios_conferidos_explicado).toMatch(/vendas_predio/);
  });
});
