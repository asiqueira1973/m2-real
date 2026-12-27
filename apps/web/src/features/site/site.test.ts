// Épico 8.11: o site relê os dados no ritmo de regras.ts e o texto não promete o que não existe.
import { SITE_REVALIDAR_S } from "@m2-real/ingestao/regras";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ASSISTENTES, CONVERSA, ENDERECO_MCP, FONTES, IMPRENSA, PERGUNTAS, RODAPE } from "./conteudo";


describe("site (8.11)", () => {
  it("revalidate da página é o SITE_REVALIDAR_S (o Next exige literal; o Vitest não lê TSX, então lê o texto)", () => {
    const fonte = readFileSync(new URL("../../app/(site)/page.tsx", import.meta.url), "utf8");
    expect(Number(fonte.match(/export const revalidate = (\d+);/)?.[1])).toBe(SITE_REVALIDAR_S);
  });
  it("endereço do MCP em /mcp e os três assistentes com passo a passo", () => {
    expect(ENDERECO_MCP).toBe("https://fechouporquanto.com.br/mcp");
    expect(ASSISTENTES.map((a) => a.nome)).toEqual(["Claude", "ChatGPT", "Grok"]);
    for (const a of ASSISTENTES) expect(a.passos.length).toBeGreaterThanOrEqual(4);
  });
  it("exemplos não usam os endereços reservados para os prints (Caiubi e Joaquim Antunes) nem número de apartamento", () => {
    const textos = [CONVERSA.pergunta, CONVERSA.resumo, ...CONVERSA.vendas.map((v) => `${v.quando} ${v.valor} ${v.nota}`), ...PERGUNTAS.grupos.flatMap((g) => g.perguntas)].join(" ");
    expect(textos).not.toMatch(/caiubi|joaquim antunes/i);
    expect(textos).not.toMatch(/\bapto?\.?\s*\d/i);
  });
});

describe("dados do site (8.11)", () => {
  it("data da conferência no fuso de São Paulo (22h de 22/11 em SP é 01h de 23/11 em UTC)", async () => {
    const { dataSaoPaulo } = await import("@/server/site/dados");
    expect(dataSaoPaulo("2026-11-23T01:00:00Z")).toBe("2026-11-22");
  });
});

describe("quadro de fontes (seção 10)", () => {
  it("nove fontes, cada uma com ritmo de atualização e uma contagem própria", () => {
    expect(FONTES.itens).toHaveLength(9);
    expect(new Set(FONTES.itens.map((f) => f.chave)).size).toBe(9);
    for (const f of FONTES.itens) expect(f.ritmo.length).toBeGreaterThan(0);
  });
  it("contagem que falha vira null e não derruba as outras", async () => {
    const { loadSourceCounts } = await import("@/server/site/dados");
    // Cliente falso: toda consulta é encadeável e resolve com a contagem da tabela; m2_escolas falha.
    const fake = {
      from(tabela: string) {
        const r = tabela === "m2_escolas" ? { count: null, error: { message: "timeout" } } : { count: tabela.length, error: null };
        const q: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve(r).then(ok) };
        for (const m of ["select", "eq", "gte"]) q[m] = () => q;
        // A carga de ocorrências é lida, não contada (8.24): devolve `registros`.
        q.maybeSingle = () => Promise.resolve({ data: { registros: 1234 }, error: null });
        return q;
      },
    };
    const c = await loadSourceCounts(fake as never);
    expect(c.escolas).toBeNull();
    expect(c.comercios).toBe("m2_comercios".length);
    expect(c.vendas).toBe("m2_vendas_consolidadas".length);
    expect(c.ocorrencias).toBe(1234);
    expect(Object.keys(c).sort()).toEqual([...FONTES.itens.map((f) => f.chave), "predios"].sort());
  });
});

describe("imprensa (27/12/2026)", () => {
  it("página no menu, no rodapé e no sitemap, com contato e as datas conferidas do MCP", () => {
    const layout = readFileSync(new URL("../../app/(site)/layout.tsx", import.meta.url), "utf8");
    const sitemap = readFileSync(new URL("../../app/sitemap.ts", import.meta.url), "utf8");
    expect(layout).toContain('href="/imprensa"');
    expect(sitemap).toContain('"/imprensa"');
    expect(RODAPE.links.map((l) => l.href)).toContain("/imprensa");
    expect(IMPRENSA.contato.email).toMatch(/^[^@\s]+@[^@\s]+$/);
    const texto = IMPRENSA.secoes.flatMap((x) => x.paragrafos).join(" ");
    expect(texto).toContain("22 de novembro de 2026");
    expect(texto).toContain("14 de dezembro");
    expect(texto).not.toMatch(/caiubi|joaquim antunes/i);
  });
});
