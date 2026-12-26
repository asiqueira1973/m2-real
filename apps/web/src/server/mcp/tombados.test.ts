// Épico 8.36 (regra 11.33): lista dos prédios tombados do bairro na m2_bairro, com as vendas da janela.
import { describe, expect, it } from "vitest";
import { resetHealthCache } from "./ferramentas";
import { runTool } from "./ferramentas";
import { heritageByBuilding, type TombamentoBairroLinha } from "./tombamento";

const REFERENCIA = "GeoSampa, camada de bens tombados da Prefeitura de São Paulo (dados de 14/12/2026)";
const vazio = { conpresp_resolucao: null, conpresp_ano: null, condephaat_resolucao: null, condephaat_ano: null, iphan_resolucao: null, iphan_ano: null, link: null };
const LINHAS: TombamentoBairroLinha[] = [
  { ...vazio, predio_id: "a", endereco: "Rua Um, 10", situacao: "APT" , condephaat_resolucao: "RES SC 1/20" },
  { ...vazio, predio_id: "b", endereco: "Avenida Higienopolis, 938", situacao: "TOMBADO", conpresp_resolucao: "RES. 03/95", conpresp_ano: 1995, link: "https://x/b.pdf" },
  { ...vazio, predio_id: "b", endereco: "Avenida Higienopolis, 938", situacao: "TOMBADO", condephaat_resolucao: "RES SC 49/19", condephaat_ano: 2019 },
  { ...vazio, predio_id: "c", endereco: "Rua Dois, 5", situacao: "TOMBADO", conpresp_resolucao: "RES. 31/92", conpresp_ano: 1992 },
];

describe("11.33: tombados do bairro", () => {
  it("um item por prédio, tombados antes, depois mais vendas na janela; nome conferido ou dos anúncios", () => {
    const r = heritageByBuilding(LINHAS, REFERENCIA, {
      nomes: new Map([["b", "Edifício Bretagne"]]),
      vendas: new Map([["b", { vendas: 5, ultima_venda: "2026-08-06" }], ["c", { vendas: 9, ultima_venda: "2026-10-01" }]]),
    });
    expect(r?.fonte).toBe(REFERENCIA);
    expect(r?.aviso).toMatch(/pode ser tombado mesmo assim/);
    expect(r?.predios.map((p) => p.predio_id)).toEqual(["c", "b", "a"]);
    expect(r?.predios[1]).toEqual({
      predio_id: "b", nome: "Edifício Bretagne", endereco: "Avenida Higienopolis, 938", situacao: "tombado",
      orgaos: [{ orgao: "Conpresp", esfera: "municipal", resolucao: "RES. 03/95", ano: 1995 }, { orgao: "Condephaat", esfera: "estadual", resolucao: "RES SC 49/19", ano: 2019 }],
      link: "https://x/b.pdf", vendas: 5, ultima_venda: "2026-08-06",
    });
    expect(r?.predios[2]).toMatchObject({ predio_id: "a", nome: null, situacao: "em processo de tombamento", vendas: 0, ultima_venda: null });
  });
  it("sem registro no bairro: nada (a resposta nunca diz que não há prédio tombado)", () => {
    expect(heritageByBuilding([], REFERENCIA, { nomes: new Map(), vendas: new Map() })).toBeNull();
  });
});

describe("11.33: m2_bairro traz os tombados", () => {
  function banco(comTombamento: boolean) {
    const tabelas: Record<string, unknown[]> = {
      m2_bairros: [{ id: 1 }],
      m2_cobertura_bairros: [],
      m2_cargas_vizinhanca: comTombamento ? [{ fonte: "tombamento", carga: "c1", referencia: REFERENCIA }] : [],
      m2_tombamentos_predio: comTombamento
        ? [{ ...vazio, predio_id: "b", situacao: "TOMBADO", conpresp_resolucao: "RES. 03/95", conpresp_ano: 1995, predio: { logradouro: "AVENIDA HIGIENOPOLIS", numero: 938 } }]
        : [],
      m2_predios_conferidos: [{ predio_id: "b", nome: "Edifício Bretagne" }],
      m2_anuncios: [],
      m2_vendas_consolidadas: [{ predio_id: "b", data_transacao: "2026-08-06" }, { predio_id: "b", data_transacao: "2026-07-17" }],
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
    const mediana = [{ bairro: "Higienópolis", mediana_m2_privativo: 15000, p25: 12000, p75: 18000, n_vendas: 300, distribuicao_selos: {}, com_vagas_inclusas: 0 }];
    return { from: consulta, rpc: async (f: string) => ({ data: f === "m2_mediana_bairro" ? mediana : [], error: null }) } as never;
  }

  it("com carga: lista com nome, endereço, órgãos e vendas da janela", async () => {
    resetHealthCache();
    const r = await runTool(banco(true), "m2_bairro", { bairro: "higienopolis", meses: 12 });
    const t = r.tombados as { predios: { nome: string | null; endereco: string; vendas: number; ultima_venda: string | null }[] };
    expect(t.predios).toEqual([expect.objectContaining({ nome: "Edifício Bretagne", endereco: "Avenida Higienopolis, 938", vendas: 2, ultima_venda: "2026-08-06" })]);
  });
  it("sem carga: o campo não vem", async () => {
    resetHealthCache();
    const r = await runTool(banco(false), "m2_bairro", { bairro: "higienopolis", meses: 12 });
    expect(r.tombados).toBeUndefined();
    expect(r.mediana_m2_privativo).toBe(15000);
  });
});
