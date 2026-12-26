// Ferramenta `sobre` e instruções do servidor (13.2, acréscimo de 23/11/2026).
import { describe, expect, it } from "vitest";
import { DESCRICOES, ESQUEMAS, FONTE, resetHealthCache, runTool } from "./ferramentas";
import { withSealLabels } from "./rotulos";
import { BAIRROS_COBERTOS, INSTRUCOES_MCP } from "./sobre";

const execucoes = ["ingestao-itbi", "ingestao-iptu", "coleta-anuncios", "coleta-leiloes", "calibracao"].map((rotina) => ({
  rotina, referencia: null, status: "concluida", iniciada_em: new Date().toISOString(), concluida_em: new Date().toISOString(), linhas_lidas: 1, linhas_gravadas: 1, mensagem_erro: null,
}));
const cobertura = [{ bairro_id: 3, bairro_nome: "Pinheiros", calculado_em: "2026-11-22T10:00:00Z", vendas_24m: 2100, pct_cobertura: 0.4 }];

/** Banco falso: execuções para a saúde (O5) e a RPC de cobertura. */
function banco() {
  const q: Record<string, unknown> = {};
  for (const m of ["select", "eq", "gte", "lte", "not", "order", "limit", "in"]) q[m] = () => q;
  q.range = async () => ({ data: execucoes, error: null });
  q.maybeSingle = async () => ({ data: { data_transacao: "2026-10-06" }, error: null });
  q.then = (ok: (v: unknown) => void) => ok({ data: execucoes, error: null });
  return { from: () => q, rpc: async () => ({ data: cobertura, error: null }) } as never;
}

describe("ferramenta sobre", () => {
  it("sem entrada; descrição diz que serve para perguntas sobre o serviço", () => {
    expect(ESQUEMAS.sobre.safeParse({}).success).toBe(true);
    expect(DESCRICOES.sobre).toMatch(/próprio serviço/);
  });
  it("explica bairros, fontes, método, os 5 selos e a cobertura atual, com o envelope da 13.2", async () => {
    resetHealthCache();
    const r = await runTool(banco(), "sobre", {});
    expect(r.bairros).toHaveLength(BAIRROS_COBERTOS.length);
    expect(r.slugs_bairros).toContain("vila-mariana"); // 8.33: os slugs que a m2_bairro aceita
    expect(BAIRROS_COBERTOS).toHaveLength(18);
    expect(r.atualizacao).toMatchObject({ venda_mais_recente: "2026-10-06", itbi: "mensal (dia 8)" });
    expect((r.fontes as unknown[]).length).toBe(10);
    // 8.35 (11.32 e 11.33): camada de bens tombados do GeoSampa e os livros dos prédios conferidos.
    expect((r.fontes as { fonte: string }[]).map((f) => f.fonte)).toEqual(expect.arrayContaining(["Bens tombados (GeoSampa)", "Prédios de São Paulo (livros)"]));
    // 8.22 (11.26): o Censo 2022 entra entre as fontes, com o uso no entorno.
    expect((r.fontes as { fonte: string }[]).map((f) => f.fonte)).toContain("Censo 2022 (IBGE)");
    // 8.23 (11.27): Censo Escolar e CNPJ da Receita, para escolas e comércio por perto.
    expect((r.fontes as { fonte: string }[]).map((f) => f.fonte)).toEqual(expect.arrayContaining(["Censo Escolar (INEP)", "CNPJ da Receita Federal"]));
    expect(r.atualizacao).toMatchObject({ comercio_por_perto: "mensal (CNPJ da Receita Federal)" });
    // 8.24 (11.28): boletins da SSP-SP, com o aviso de que são só os registrados.
    const ssp = (r.fontes as { fonte: string; uso: string }[]).find((f) => f.fonte === "Boletins de ocorrência da SSP-SP");
    expect(ssp?.uso).toMatch(/a até 500 m do prédio.*não todas as que aconteceram/);
    expect(r.atualizacao).toMatchObject({ ocorrencias_por_perto: "mensal (boletins de ocorrência da SSP-SP)" });
    expect((r.selos as { selo: string }[]).map((s) => s.selo)).toEqual(["Confirmada", "Calibrada", "Indicativa", "Estimada", "Sem dado"]);
    expect(r.cobertura_atual).toEqual([{ bairro: "Pinheiros", vendas_24m: 2100, pct_cobertura: 0.4, calculado_em: "2026-11-22T10:00:00Z" }]);
    expect(r).toMatchObject({ fonte: FONTE, dados_desatualizados: false });
    // 11.22: o limite é por pessoa, somando os assistentes conectados: 30/min (diretório, 30/11/2026) e 60/dia.
    expect(r.limites).toBe("Cada pessoa pode fazer até 30 consultas por minuto e 60 por dia, somando todos os assistentes conectados.");
    // Os rótulos da seção 15 não alteram os nomes já legíveis dos selos.
    expect((withSealLabels(r) as typeof r).selos).toEqual(r.selos);
  });
  // 8.33 (mudança de especificação, decisão do usuário de 26/12/2026): a lista de bairros saiu das instruções, que
  // apontam para o `sobre`; antes, este teste exigia cada bairro no texto.
  it("instruções do servidor apontam o sobre para a lista de bairros e citam as ferramentas sobre e buscar_predio", () => {
    expect(INSTRUCOES_MCP).toMatch(/lista atual[^.]*`sobre`/);
    expect(INSTRUCOES_MCP).toMatch(/`sobre`/);
    expect(INSTRUCOES_MCP).toMatch(/`buscar_predio`/);
    expect(INSTRUCOES_MCP).toMatch(/todo mês/);
    for (const s of ["Confirmada", "Calibrada", "Indicativa", "Estimada", "Sem dado"]) expect(INSTRUCOES_MCP).toContain(s);
  });
});
