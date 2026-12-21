/**
 * [Público] Política de privacidade (épico 8.10; seção 20; princípio 4). Exigida pela tela de
 * consentimento do Google e mostrada a quem conecta o MCP.
 */
import type { Metadata } from "next";
import { SITE_TESTE_JANELA_DIAS } from "@m2-real/ingestao/regras";
import { PaginaLegal } from "@/components/pagina-legal";

export const metadata: Metadata = { title: "Privacidade · Fechou por Quanto" };

const SECOES = [
  { titulo: "Quem somos", paragrafos: [
    "O Fechou por Quanto é um serviço da DabLab que mostra por quanto os apartamentos de alguns bairros de São Paulo foram vendidos, a partir de dados públicos da Prefeitura (ITBI e IPTU). Contato: alexandre@dablab.com.br.",
  ] },
  { titulo: "O que guardamos sobre você", paragrafos: [
    "Ao conectar um assistente (como o Claude) com sua conta Google, guardamos só o identificador da conta Google e o e-mail. Não guardamos nome, foto, contatos nem nada do seu Google além disso.",
    "Se você gerar um relatório do imóvel e informar quem assina (nome, CRECI com a UF e telefone, todos opcionais), guardamos esses dados e se você pediu para saber do Premium. Eles aparecem no relatório, que abre para quem tiver o link, junto com o primeiro nome do cliente, se você o informar. O CRECI não é conferido por nós. Você pode apagar um relatório pelo assistente, e o link deixa de abrir.",
    "Se você assinar o Premium, o pagamento é feito na página do Asaas, que recebe o cartão, o nome, o CPF e o e-mail de cobrança e trata esses dados como controlador do pagamento. O Fechou por Quanto não vê nem guarda o cartão: guarda só os códigos da assinatura no Asaas, a situação (em dia, atrasada ou cancelada) e até quando está paga.",
    "Guardamos também o nome do aplicativo que você conectou, a data da conexão, a data do último uso e quantas consultas foram feitas por minuto, para aplicar os limites de uso e evitar abuso.",
    "Não guardamos o conteúdo das suas conversas com o assistente; recebemos só as consultas que ele faz às ferramentas (por exemplo, um endereço).",
    "As consultas e as respostas passam pelo assistente que você escolheu, como o Claude, da Anthropic, ou o ChatGPT, da OpenAI. O que o assistente faz com a sua conversa segue a política de privacidade dele.",
    `No teste de endereço do site, sem login, seu endereço IP passa pelo Turnstile, da Cloudflare, só para confirmar que você não é um robô. Guardamos por ${SITE_TESTE_JANELA_DIAS} dias (apagado na limpeza seguinte) só um código irreversível gerado a partir do IP e o prédio consultado, para limitar o teste a um prédio por pessoa. O IP em si não é guardado.`,
    "Se você pedir a Vitrine IA pelo formulário da página /vitrine-ia, guardamos o que você preencher (nome, imobiliária ou CRECI, cidade, e-mail, WhatsApp, quantos imóveis anuncia, de onde vem o catálogo e a mensagem) e um código irreversível gerado a partir do IP, para limitar os envios por dia. O IP passa pelo Turnstile, da Cloudflare, e não é guardado. Usamos esses dados só para falar com você sobre a Vitrine IA; para apagar, escreva para o contato acima.",
  ] },
  { titulo: "Para que usamos", paragrafos: [
    "Para identificar a sua conexão, aplicar os limites de uso, bloquear uso abusivo e entender como o serviço é usado. Não vendemos seus dados a ninguém e não mandamos e-mails de marketing.",
    "Para medir o uso, registramos eventos no Visão de Produto, a ferramenta de métricas da própria DabLab: quando você se conecta pela primeira vez e cada consulta que o seu assistente faz (com o seu e-mail, o nome da ferramenta consultada e o nome do aplicativo, como Claude ou ChatGPT), e cada teste de endereço no site (anônimo: só o início do código gerado a partir do IP, se encontrou o prédio e quantas vendas mostrou). Nenhum evento leva o endereço consultado nem o texto da sua pergunta.",
  ] },
  { titulo: "Dados das vendas", paragrafos: [
    "As vendas vêm de bases públicas da Prefeitura de São Paulo. O Fechou por Quanto não guarda nome, CPF ou qualquer dado de compradores, vendedores ou proprietários.",
  ] },
  { titulo: "Onde ficam e por quanto tempo", paragrafos: [
    "Os dados ficam em um banco Supabase, o site roda na Vercel, os eventos de uso ficam no Visão de Produto, da DabLab, e a checagem de robô do teste do site é feita pelo Turnstile, da Cloudflare. A contagem de uso é apagada depois de 2 dias. A conta fica guardada enquanto existir; você pode pedir a exclusão a qualquer momento pelo e-mail acima, e ela é feita em até 15 dias.",
  ] },
  { titulo: "Seus direitos", paragrafos: [
    "Pela LGPD, você pode pedir acesso, correção ou exclusão dos seus dados e revogar a conexão. Remover o conector no seu assistente faz ele parar de usar a conexão, mas o acesso só é cancelado no Fechou por Quanto quando você pede: escreva para alexandre@dablab.com.br e a conta é bloqueada ou excluída.",
  ] },
] as const;

export default function PrivacidadePage() {
  return <PaginaLegal titulo="Política de privacidade" atualizada="20/12/2026" secoes={SECOES} />;
}
