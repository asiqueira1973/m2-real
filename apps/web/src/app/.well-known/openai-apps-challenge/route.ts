/**
 * GET /.well-known/openai-apps-challenge — verificação de domínio do diretório de plugins da OpenAI.
 * Recebe: nada. Devolve: o código que o painel da OpenAI gerou, em texto puro (só ele, sem JSON).
 * O código é público por natureza: prova que o domínio é nosso e não dá acesso a nada. Não faz parte do MCP.
 */
const CODIGO_OPENAI = "LNdQkY81VodyvHQIr0L4pmD_fvgPx4fsjPM7cq4xM4s";

export function GET() {
  return new Response(CODIGO_OPENAI, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
