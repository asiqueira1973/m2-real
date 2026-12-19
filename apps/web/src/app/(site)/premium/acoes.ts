"use server";
/**
 * Server actions da página /premium (regra 11.30; épico 8.27). Ficam na página do site, que está fora do proxy do
 * painel; quem chama precisa estar entrado com a conta do Google (cookie da sessão do cliente).
 * - assinar: abre o checkout do Asaas e manda a pessoa para lá;
 * - cancelar: cancela a assinatura (a página pede confirmação antes).
 * Com a chave de teste do Asaas, só os e-mails de ASAAS_EMAILS_TESTE passam (configAsaasPara).
 * Recebe: o FormData (vazio). Devolve: redireciona para o Asaas ou de volta para /premium com o aviso.
 */
import { createServiceClient } from "@m2-real/db/server";
import { redirect } from "next/navigation";
import { configAsaasPara } from "@/server/assinatura/asaas";
import { assinarPremium, cancelarAssinatura, ErroAssinatura } from "@/server/assinatura/premium";
import { currentClient } from "@/server/oauth/contas";
import { siteOrigin } from "@/server/oauth/server";

const comErro = (e: unknown) => {
  if (!(e instanceof ErroAssinatura)) console.error("erro_premium_site", (e as Error).message);
  return `/premium?erro=${encodeURIComponent(e instanceof ErroAssinatura ? e.message : "inesperado")}`;
};

export async function assinar(): Promise<void> {
  const conta = await currentClient();
  if (!conta) redirect("/api/auth/google?volta=%2Fpremium");
  let destino: string;
  try {
    destino = (await assinarPremium(createServiceClient(), conta.id, configAsaasPara(conta.email), siteOrigin())).link;
  } catch (e) {
    destino = comErro(e);
  }
  redirect(destino);
}

export async function cancelar(): Promise<void> {
  const conta = await currentClient();
  if (!conta) redirect("/api/auth/google?volta=%2Fpremium");
  let destino = "/premium?cancelada=1";
  try {
    await cancelarAssinatura(createServiceClient(), conta.id, configAsaasPara(conta.email));
  } catch (e) {
    destino = comErro(e);
  }
  redirect(destino);
}
