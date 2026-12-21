"use server";
/**
 * Server action do formulário de interesse da Vitrine IA (épico 8.30; regra 11.31). Fica na página do site, que está
 * fora do proxy do painel. Recebe: o FormData do formulário (com o token do Turnstile). Devolve: o resultado para a tela.
 */
import { createServiceClient } from "@m2-real/db/server";
import { headers } from "next/headers";
import { clientIp } from "@/server/site/teste";
import { MENSAGENS_INTERESSE, registerInterest, type ResultadoInteresse } from "@/server/vitrine/interesse";

export async function enviarInteresse(_anterior: ResultadoInteresse | null, form: FormData): Promise<ResultadoInteresse> {
  try {
    return await registerInterest(createServiceClient(), form, clientIp(await headers()));
  } catch (e) {
    console.error("vitrine_interesse_falhou", (e as Error).message);
    return { ok: false, mensagem: MENSAGENS_INTERESSE.erro };
  }
}
