/**
 * Formulário de interesse da Vitrine IA (épico 8.30; regra 11.31). SÓ SERVIDOR.
 * Recebe o que a pessoa preencheu em /vitrine-ia, o token do Turnstile e o IP. Confere os campos, o robô e o
 * limite de envios por IP em 24 horas (VITRINE_INTERESSE_POR_DIA), e grava em m2_vitrines_interessados. O IP nunca é
 * guardado: só o HMAC dele (o mesmo do "Teste aqui", regra 11.23). Quem avisa o usuário é a conferência diária.
 * Devolve: { ok: true } ou { ok: false, mensagem } para a tela.
 */
import type { M2Client } from "@m2-real/db";
import { VITRINE_INTERESSE_CAMPO_MAX, VITRINE_INTERESSE_MENSAGEM_MAX, VITRINE_INTERESSE_POR_DIA } from "@m2-real/ingestao/regras";
import { ipHash, verifyTurnstile } from "@/server/site/teste";

export const PERFIS = ["corretor", "imobiliaria"] as const;
export const QUANTIDADES = ["ate_30", "31_a_100", "101_a_500", "mais_de_500"] as const;
export const ORIGENS = ["sistema", "planilha", "portal", "nenhum"] as const;

export type Interesse = {
  perfil: (typeof PERFIS)[number];
  nome: string;
  empresa_ou_creci: string | null;
  cidade: string | null;
  quantidade_imoveis: (typeof QUANTIDADES)[number];
  origem_catalogo: (typeof ORIGENS)[number];
  email: string;
  whatsapp: string | null;
  mensagem: string | null;
};
export type ResultadoInteresse = { ok: true } | { ok: false; mensagem: string };

export const MENSAGENS_INTERESSE = {
  campos: "Confira os campos: nome, e-mail, quem você é, quantos imóveis e de onde vem o catálogo.",
  email: "Confira o e-mail.",
  robo: "Não deu para confirmar que você não é um robô. Tente de novo.",
  limite: "Recebemos vários envios deste endereço hoje. Se faltou algo, escreva na mensagem amanhã.",
  erro: "Não foi possível enviar agora. Tente de novo em instantes.",
} as const;

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const texto = (form: FormData, campo: string, max: number): string | null => {
  const v = String(form.get(campo) ?? "").replace(/\s+/g, " ").trim();
  return v ? v.slice(0, max) : null;
};
const umDe = <T extends readonly string[]>(lista: T, v: FormDataEntryValue | null): T[number] | null =>
  (lista as readonly string[]).includes(String(v)) ? (String(v) as T[number]) : null;

/** Lê e confere o formulário. Recebe: o FormData. Devolve: o interesse ou a mensagem do problema. */
export function parseInteresse(form: FormData): Interesse | { erro: string } {
  const perfil = umDe(PERFIS, form.get("perfil"));
  const quantidade = umDe(QUANTIDADES, form.get("quantidade_imoveis"));
  const origem = umDe(ORIGENS, form.get("origem_catalogo"));
  const nome = texto(form, "nome", VITRINE_INTERESSE_CAMPO_MAX);
  const email = texto(form, "email", 200)?.toLowerCase() ?? null;
  if (!perfil || !quantidade || !origem || !nome || nome.length < 2 || !email) return { erro: MENSAGENS_INTERESSE.campos };
  if (!EMAIL.test(email)) return { erro: MENSAGENS_INTERESSE.email };
  // A mensagem guarda as quebras de linha; os outros campos viram uma linha só.
  const mensagem = String(form.get("mensagem") ?? "").trim().slice(0, VITRINE_INTERESSE_MENSAGEM_MAX) || null;
  return {
    perfil, nome, email, quantidade_imoveis: quantidade, origem_catalogo: origem, mensagem,
    empresa_ou_creci: texto(form, "empresa_ou_creci", VITRINE_INTERESSE_CAMPO_MAX),
    cidade: texto(form, "cidade", VITRINE_INTERESSE_CAMPO_MAX),
    whatsapp: texto(form, "whatsapp", 40),
  };
}

/**
 * Grava o interesse (regra 11.31). Recebe: o cliente do banco (service role), o FormData, o IP e o verificador do
 * Turnstile (injetável nos testes). Devolve: o resultado para a tela.
 */
export async function registerInterest(
  db: M2Client, form: FormData, ip: string, turnstile: (t: string, ip: string) => Promise<boolean> = verifyTurnstile,
): Promise<ResultadoInteresse> {
  const lido = parseInteresse(form);
  if ("erro" in lido) return { ok: false, mensagem: lido.erro };
  if (!(await turnstile(String(form.get("cf-turnstile-response") ?? ""), ip))) return { ok: false, mensagem: MENSAGENS_INTERESSE.robo };
  const hash = ipHash(ip);
  const desde = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count, error: erroConta } = await db.from("m2_vitrines_interessados")
    .select("id", { count: "exact", head: true }).eq("ip_hash", hash).gte("criado_em", desde);
  if (erroConta) throw new Error(`interessados_conta: ${erroConta.message}`);
  if ((count ?? 0) >= VITRINE_INTERESSE_POR_DIA) return { ok: false, mensagem: MENSAGENS_INTERESSE.limite };
  const { error } = await db.from("m2_vitrines_interessados").insert({ ...lido, ip_hash: hash });
  if (error) throw new Error(`interessados_grava: ${error.message}`);
  return { ok: true };
}
