// Épico 8.30 (regra 11.31): formulário de interesse da Vitrine IA e o texto da oferta.
import { VITRINE_INTERESSE_POR_DIA } from "@m2-real/ingestao/regras";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as textos from "@/features/site/vitrine";
import { MENSAGENS_INTERESSE, parseInteresse, registerInterest } from "./interesse";

beforeAll(() => { vi.stubEnv("SESSION_SECRET", "s".repeat(40)); });

const form = (extra: Record<string, string> = {}) => {
  const f = new FormData();
  const base = { perfil: "corretor", nome: "  Ana   Souza ", email: "Ana@Exemplo.com", quantidade_imoveis: "ate_30", origem_catalogo: "planilha", "cf-turnstile-response": "t" };
  for (const [k, v] of Object.entries({ ...base, ...extra })) f.set(k, v);
  return f;
};
/** Banco falso: conta os envios do IP e guarda o que foi inserido. */
const banco = (jaEnviados: number) => {
  const inseridos: Record<string, unknown>[] = [];
  const consulta = { select: () => consulta, eq: () => consulta, gte: async () => ({ count: jaEnviados, error: null }) };
  return {
    inseridos,
    db: { from: () => ({ ...consulta, insert: async (linha: Record<string, unknown>) => { inseridos.push(linha); return { error: null }; } }) },
  };
};
const passa = async () => true;

describe("interesse da Vitrine IA (8.30; 11.31)", () => {
  it("limpa os espaços, põe o e-mail em minúsculas e deixa vazio o que não veio", () => {
    expect(parseInteresse(form())).toEqual({
      perfil: "corretor", nome: "Ana Souza", email: "ana@exemplo.com", quantidade_imoveis: "ate_30", origem_catalogo: "planilha",
      mensagem: null, empresa_ou_creci: null, cidade: null, whatsapp: null,
    });
  });
  it("recusa perfil, quantidade ou origem fora da lista, nome curto e e-mail inválido", () => {
    expect(parseInteresse(form({ perfil: "portal" }))).toEqual({ erro: MENSAGENS_INTERESSE.campos });
    expect(parseInteresse(form({ quantidade_imoveis: "mil" }))).toEqual({ erro: MENSAGENS_INTERESSE.campos });
    expect(parseInteresse(form({ origem_catalogo: "x" }))).toEqual({ erro: MENSAGENS_INTERESSE.campos });
    expect(parseInteresse(form({ nome: "A" }))).toEqual({ erro: MENSAGENS_INTERESSE.campos });
    expect(parseInteresse(form({ email: "sem-arroba" }))).toEqual({ erro: MENSAGENS_INTERESSE.email });
  });
  it("robô não grava", async () => {
    const b = banco(0);
    expect(await registerInterest(b.db as never, form(), "200.1.2.3", async () => false)).toEqual({ ok: false, mensagem: MENSAGENS_INTERESSE.robo });
    expect(b.inseridos).toHaveLength(0);
  });
  it("grava com o hash do IP, nunca o IP", async () => {
    const b = banco(0);
    expect(await registerInterest(b.db as never, form({ mensagem: "Tenho 12 imóveis" }), "200.1.2.3", passa)).toEqual({ ok: true });
    expect(b.inseridos).toHaveLength(1);
    expect(b.inseridos[0]).toMatchObject({ nome: "Ana Souza", mensagem: "Tenho 12 imóveis" });
    expect(JSON.stringify(b.inseridos[0])).not.toContain("200.1.2.3");
    expect(String(b.inseridos[0]?.ip_hash)).toMatch(/^[0-9a-f]{64}$/);
  });
  it("passado o limite do dia, não grava", async () => {
    const b = banco(VITRINE_INTERESSE_POR_DIA);
    expect(await registerInterest(b.db as never, form(), "200.1.2.3", passa)).toEqual({ ok: false, mensagem: MENSAGENS_INTERESSE.limite });
    expect(b.inseridos).toHaveLength(0);
  });
});

describe("texto da oferta (8.30)", () => {
  // Decisão do usuário (21/12/2026): ao falar em IA, citar pelo menos "ChatGPT, Claude, Muse ou qualquer IA".
  it("toda frase que fala em IA cita ChatGPT, Claude, Muse ou qualquer IA", () => {
    const frases: string[] = [];
    const coleta = (v: unknown) => {
      if (typeof v === "string") frases.push(v);
      else if (Array.isArray(v)) v.forEach(coleta);
      else if (v && typeof v === "object") Object.values(v).forEach(coleta);
    };
    const { IAS, ...resto } = textos;
    expect(IAS).toBe("ChatGPT, Claude, Muse ou qualquer IA");
    coleta(resto);
    // "Vitrine IA" é o nome do produto, não fala de uma IA.
    const falamDeIa = frases.filter((f) => /\bIAs?\b/.test(f.replaceAll("Vitrine IA", "")));
    expect(falamDeIa.length).toBeGreaterThan(0);
    for (const f of falamDeIa) expect(f, f).toMatch(/ChatGPT, Claude, Muse ou qualquer IA/);
  });
  it("não usa os endereços reservados para os prints", () => {
    expect(JSON.stringify(textos)).not.toMatch(/caiubi|joaquim antunes/i);
  });
});
