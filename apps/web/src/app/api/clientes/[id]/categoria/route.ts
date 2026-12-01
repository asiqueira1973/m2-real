/**
 * POST /api/clientes/[id]/categoria — corpo {categoria: "basico" | "pro"} (seção 5; regra 11.22; épico 8.18).
 * Valida: sessão de admin, id UUID e a categoria (lib/categoria.ts). Faz: m2_define_categoria_cliente
 * com a sessão (a função confere m2_eh_admin() e não deixa conceder nem tirar Admin).
 * Devolve: 204, 400 (categoria inválida), 401/403, 404 (id inválido), 409 (conta Admin) ou 500.
 */
import { NextResponse, type NextRequest } from "next/server";
import { categoriaDoCorpo } from "@/lib/categoria";
import { requireAdmin } from "@/lib/sessao";
import { isUuid } from "@/lib/uuid";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const sessao = await requireAdmin();
  if (!sessao.ok) return NextResponse.json({ erro: sessao.erro }, { status: sessao.status });
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ erro: "Conta não encontrada." }, { status: 404 });
  const categoria = categoriaDoCorpo(await req.json().catch(() => null));
  if (!categoria) return NextResponse.json({ erro: "Envie {categoria: \"basico\" | \"pro\"}." }, { status: 400 });
  const { error } = await sessao.supabase.rpc("m2_define_categoria_cliente", { p_cliente_id: id, p_categoria: categoria });
  if (error?.message.includes("conta_admin")) return NextResponse.json({ erro: "A conta Admin não muda pelo painel." }, { status: 409 });
  if (error) {
    console.error(error);
    return NextResponse.json({ erro: "Não foi possível alterar a conta." }, { status: 500 });
  }
  return new NextResponse(null, { status: 204 });
}
