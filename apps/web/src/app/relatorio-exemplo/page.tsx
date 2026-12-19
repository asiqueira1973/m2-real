/**
 * Exemplo do relatório do imóvel (épico 8.26; teaser do Premium): o mesmo relatório que qualquer pessoa gera
 * pelo assistente, com os números reais da Alameda Jauaperi, 185, e a assinatura opcional de corretor como marcador.
 * Recebe: nada. Devolve: a página.
 */
import type { Metadata } from "next";
import { RELATORIO_EXEMPLO } from "@/features/relatorio/exemplo";
import { Relatorio } from "@/features/relatorio/relatorio";
import { siteOrigin } from "@/server/oauth/server";

export const metadata: Metadata = {
  title: "Exemplo de relatório do imóvel · Fechou por Quanto",
  description: "O relatório do imóvel que qualquer pessoa gera pelo assistente: preço provável, vendas registradas na Prefeitura, o prédio e o que há em volta.",
};

export default function RelatorioExemploPage() {
  return <Relatorio linha={RELATORIO_EXEMPLO} url={`${siteOrigin()}/relatorio-exemplo`} exemplo />;
}
