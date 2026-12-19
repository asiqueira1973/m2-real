/**
 * Relatório do imóvel para o cliente (regra 11.29; épico 8.26): página pública, sem login, em /r/<código>.
 * Mostra a foto dos números do dia em que o corretor gerou (não recalcula), com o corretor como foi informado
 * (o CRECI não é conferido: decisão do usuário, 19/12/2026), o QR do próprio link e o aviso de que não é laudo.
 * Fora dos buscadores (noindex). Relatório apagado ou código inexistente: 404.
 * Recebe: o código da URL. Devolve: a página.
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Relatorio } from "@/features/relatorio/relatorio";
import { siteOrigin } from "@/server/oauth/server";
import { lerRelatorio } from "@/server/relatorios";

type Props = { params: Promise<{ codigo: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const r = await lerRelatorio((await params).codigo);
  return {
    title: r ? `Relatório · ${r.dados.imovel.nome ?? r.dados.imovel.endereco} · Fechou por Quanto` : "Relatório não encontrado · Fechou por Quanto",
    robots: { index: false, follow: false },
  };
}

export default async function RelatorioPage({ params }: Props) {
  const { codigo } = await params;
  const r = await lerRelatorio(codigo);
  if (!r) notFound();
  return <Relatorio linha={r} url={`${siteOrigin()}/r/${codigo}`} />;
}
