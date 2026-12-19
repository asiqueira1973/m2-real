/**
 * Leitura pública do relatório do imóvel (regra 11.29; épico 8.26). SÓ SERVIDOR: a tabela não tem leitura para
 * anon; a página /r/<código> lê com a credencial de serviço pela função m2_relatorio_por_codigo, que só devolve
 * relatório não apagado. Recebe: o código. Devolve: a linha ou nulo (código inválido, apagado ou inexistente).
 */
import { cache } from "react";
import { createServiceClient } from "@m2-real/db/server";
import { RELATORIO_CODIGO_TAMANHO } from "@m2-real/ingestao/regras";
import type { LinhaRelatorio } from "@/features/relatorio/modelo";

export const lerRelatorio = cache(async (codigo: string): Promise<LinhaRelatorio | null> => {
  if (codigo.length !== RELATORIO_CODIGO_TAMANHO || !/^[A-Za-z0-9_-]+$/.test(codigo)) return null;
  const { data, error } = await createServiceClient().rpc("m2_relatorio_por_codigo", { p_codigo: codigo });
  if (error) throw new Error(`Falha ao ler o relatório: ${error.message}`);
  const linha = data?.[0];
  return linha ? ({ ...linha, preco_pedido: linha.preco_pedido === null ? null : Number(linha.preco_pedido) } as unknown as LinhaRelatorio) : null;
});
