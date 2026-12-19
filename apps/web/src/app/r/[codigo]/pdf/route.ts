/**
 * PDF do relatório do imóvel (regra 11.29; épico 8.26): GET /r/<código>/pdf. Público como a página, fora dos
 * buscadores. Abre o arquivo no próprio navegador (inline), o que funciona também no navegador embutido dos
 * assistentes, que não imprime. Relatório apagado ou código inexistente: 404.
 * Recebe: o código da URL. Devolve: o PDF.
 */
import { nomeDoPdf, pdfDoRelatorio } from "@/features/relatorio/pdf";
import { siteOrigin } from "@/server/oauth/server";
import { lerRelatorio } from "@/server/relatorios";

export async function GET(_req: Request, { params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  const r = await lerRelatorio(codigo);
  if (!r) return new Response("Relatório não encontrado.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  const pdf = await pdfDoRelatorio(r, `${siteOrigin()}/r/${codigo}`);
  return new Response(new Uint8Array(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="${nomeDoPdf(r)}"`,
      "x-robots-tag": "noindex, nofollow",
      "cache-control": "private, no-store",
    },
  });
}
