// Épico 8.26: o PDF do relatório sai do servidor (o navegador embutido dos assistentes não imprime).
import { describe, expect, it } from "vitest";
import { RELATORIO_EXEMPLO } from "./exemplo";
import { nomeDoPdf, pdfDoRelatorio } from "./pdf";

describe("pdfDoRelatorio (8.26)", () => {
  it("gera um PDF do exemplo e dá nome de arquivo sem acento", async () => {
    const pdf = await pdfDoRelatorio(RELATORIO_EXEMPLO, "https://fechouporquanto.com.br/relatorio-exemplo");
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(5_000);
    expect(nomeDoPdf(RELATORIO_EXEMPLO)).toBe("relatorio-alameda-jauaperi-185.pdf");
  });
  it("sem o capítulo das vendas (vendas_predio nulo) também gera", async () => {
    const linha = { ...RELATORIO_EXEMPLO, dados: { ...RELATORIO_EXEMPLO.dados, vendas_predio: null } };
    const pdf = await pdfDoRelatorio(linha, "https://fechouporquanto.com.br/r/x");
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  }, 20_000);
});
