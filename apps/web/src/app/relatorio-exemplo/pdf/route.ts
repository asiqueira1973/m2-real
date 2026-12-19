/**
 * PDF do relatório de exemplo do site (épico 8.26): GET /relatorio-exemplo/pdf, com os números reais do exemplo.
 * Recebe: nada. Devolve: o PDF.
 */
import { RELATORIO_EXEMPLO } from "@/features/relatorio/exemplo";
import { nomeDoPdf, pdfDoRelatorio } from "@/features/relatorio/pdf";
import { siteOrigin } from "@/server/oauth/server";

export async function GET() {
  const pdf = await pdfDoRelatorio(RELATORIO_EXEMPLO, `${siteOrigin()}/relatorio-exemplo`);
  return new Response(new Uint8Array(pdf), {
    headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${nomeDoPdf(RELATORIO_EXEMPLO)}"` },
  });
}
