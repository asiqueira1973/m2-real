// Exigências do diretório de conectores do Claude (30/11/2026): textos que descrevem o estado, sem dar
// ordens ao modelo, e nenhum dado pessoal nas respostas, mesmo quando o banco devolve colunas a mais.
import { describe, expect, it } from "vitest";
import { DESCRICOES, MENSAGENS_MCP, resetHealthCache, runTool } from "./ferramentas";
import { aboutPayload, INSTRUCOES_MCP } from "./sobre";

/** Verbos no imperativo e ordens ao modelo que o diretório reprova. */
const ORDEM = /\b(chame|chamar|use|usar|sempre|nunca|informe|evite|comece|responda|não trate|não diga|não chame)\b/i;

const execucoes = ["ingestao-itbi", "ingestao-iptu", "coleta-anuncios", "coleta-leiloes", "calibracao"].map((rotina) => ({
  rotina, referencia: null, status: "concluida", iniciada_em: new Date().toISOString(), concluida_em: new Date().toISOString(), linhas_lidas: 1, linhas_gravadas: 1, mensagem_erro: null,
}));

/** Banco falso: tabelas e RPC com respostas fixas; aceita qualquer encadeamento do supabase-js. */
function banco(tabelas: Record<string, unknown[]>, rpc: unknown[] = []) {
  const consulta = (t: string) => {
    const q: Record<string, unknown> = {};
    const fim = { data: tabelas[t] ?? [], error: null };
    for (const m of ["select", "eq", "gte", "lte", "not", "order", "limit", "in"]) q[m] = () => q;
    q.range = async () => fim;
    q.maybeSingle = async () => ({ data: (tabelas[t] ?? [])[0] ?? null, error: null });
    q.single = async () => ({ data: (tabelas[t] ?? [])[0] ?? null, error: null });
    q.then = (ok: (v: unknown) => void) => ok(fim);
    return q;
  };
  return { from: consulta, rpc: async () => ({ data: rpc, error: null }) } as never;
}

describe("diretório: textos descrevem o estado, sem ordens ao modelo", () => {
  it("instruções do servidor, descrições das ferramentas e mensagens fixas", () => {
    expect(INSTRUCOES_MCP).not.toMatch(ORDEM);
    for (const [nome, d] of Object.entries(DESCRICOES)) expect(d, nome).not.toMatch(ORDEM);
    for (const [nome, m] of Object.entries(MENSAGENS_MCP)) expect(m, nome).not.toMatch(ORDEM);
  });
  it("conteúdo da ferramenta sobre", () => {
    expect(JSON.stringify(aboutPayload([], "2026-10-06"))).not.toMatch(ORDEM);
  });
  it("comparaveis sem área privativa no prédio devolve a mensagem fixa", async () => {
    resetHealthCache();
    const r = await runTool(banco({ m2_execucoes_ingestao: execucoes, m2_predios: [{ id: "p", logradouro: "RUA X", bairro_id: 1, ano_construcao: 1980 }], m2_plantas: [] }),
      "comparaveis", { predio_id: "p", meses: 24, limite: 10 });
    expect(r.mensagem).toBe(MENSAGENS_MCP.semAreaPrivativa);
  });
});

describe("diretório: nenhum dado pessoal nas respostas", () => {
  // O banco simulado devolve colunas pessoais a mais; a resposta só pode levar os campos da 13.2.
  const SENSIVEIS = { cpf: "123.456.789-09", nome_comprador: "FULANO DE TAL", nome_vendedor: "BELTRANA DA SILVA", proprietario: "CICRANO SOUZA", email: "fulano@exemplo.com", telefone: "11 99999-0000" };
  const venda = {
    id: "v", data_transacao: "2025-11-14", valor_total: 1630000, valor_apartamento: 1390000, valor_vagas: 240000, area_privativa: 95, selo_area: "calibrada",
    m2_privativo: 17157.89, m2_iptu: 10530, vagas_inclusas_area: 0, fora_da_curva: false, ...SENSIVEIS,
    unidade: { complemento: "APTO.11", ...SENSIVEIS }, predio_id: "q", predio: { logradouro: "RUA X", numero: 10, ano_construcao: 1980, bairro_id: 1, ...SENSIVEIS },
  };
  const predio = { id: "p", logradouro: "RUA X", numero: 1, numeros_imovel: null, ano_construcao: 1980, qtd_pavimentos: 10, padrao_iptu: "C", total_unidades_residenciais: 40,
    vagas_cadastro_proprio: false, fator_predio: null, bairro_id: 1, bairro: { nome: "Pinheiros", slug: "pinheiros" }, ...SENSIVEIS };
  const planta = { area_iptu_referencia: 130, area_privativa: 95, fator: 0.73, selo: "calibrada", fonte_area: "anuncios", faixa_erro_pct: 3, vagas_inclusas: 0, quartos: 3, qtd_unidades: 20, especial: false, ...SENSIVEIS };
  const db = banco(
    { m2_execucoes_ingestao: execucoes, m2_vendas_consolidadas: [venda], m2_predios: [predio], m2_plantas: [planta] },
    [{ predio_id: "p", endereco: "RUA X, 1", bairro: "Pinheiros", ano_construcao: 1980, total_unidades: 40, similaridade: 1, ...SENSIVEIS }],
  );
  const chamadas: [Parameters<typeof runTool>[1], Record<string, unknown>][] = [
    ["buscar_predio", { endereco: "Rua X, 1" }], ["ficha_predio", { predio_id: "p" }], ["vendas_predio", { predio_id: "p", meses: 36 }],
    ["comparaveis", { predio_id: "p", meses: 24, limite: 10 }], ["avaliar_apartamento", { predio_id: "p", area_privativa: 95, preco_pedido: 1_000_000 }],
  ];
  for (const [ferramenta, entrada] of chamadas) {
    it(ferramenta, async () => {
      resetHealthCache();
      const texto = JSON.stringify(await runTool(db, ferramenta, entrada as never));
      for (const [campo, valor] of Object.entries(SENSIVEIS)) {
        expect(texto, campo).not.toContain(`"${campo}"`);
        expect(texto, campo).not.toContain(valor);
      }
    });
  }
});
