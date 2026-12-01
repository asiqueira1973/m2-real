/**
 * Categorias de conta do MCP (seção 5; regra 11.22; épico 8.18). Sem dependência de servidor: o
 * seletor do painel e a rota de troca leem daqui.
 */
export type Categoria = "basico" | "pro" | "admin";

/** Categorias que o admin pode escolher no painel; Admin não se concede pelo painel. */
export const CATEGORIAS_PAINEL = ["basico", "pro"] as const;
export type CategoriaPainel = (typeof CATEGORIAS_PAINEL)[number];

/** Rótulos de exibição (seção 15). */
export const ROTULO_CATEGORIA: Record<Categoria, string> = { basico: "Básico", pro: "Pro", admin: "Admin" };

/**
 * Lê o corpo da rota POST /api/clientes/[id]/categoria. Recebe: o JSON já lido.
 * Devolve: "basico" ou "pro"; nulo para qualquer outra coisa (inclusive "admin").
 */
export function categoriaDoCorpo(corpo: unknown): CategoriaPainel | null {
  const v = (corpo as { categoria?: unknown } | null)?.categoria;
  return (CATEGORIAS_PAINEL as readonly unknown[]).includes(v) ? (v as CategoriaPainel) : null;
}
