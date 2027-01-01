// Teste da função m2-ssp-espelho (épico 8.34): quem pode chamar e como ela grava no Storage.
// A função roda em Deno; aqui o Deno e a rede são simulados, e o import é dinâmico para o tsc não ler os tipos do Deno.
// As chaves são fictícias e montadas em tempo de execução.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const URL_SB = "https://exemplo.supabase.co";
const SECRETA = ["sb", "secret", "ficticia"].join("_");
const OUTRA_SECRETA = ["sb", "secret", "segunda"].join("_");
const ALVO = `${URL_SB}/functions/v1/m2-ssp-espelho?arquivo=spDados/SPDadosCriminais_2026.xlsx`;

/** Monta um JWT fictício com o papel e a assinatura dados. */
const jwt = (role: string, assinatura: string) =>
  [{ alg: "HS256", typ: "JWT" }, { iss: "supabase", role }]
    .map((p) => Buffer.from(JSON.stringify(p)).toString("base64url"))
    .concat(assinatura)
    .join(".");
const LEGADA = jwt("service_role", "valida");

let handler: (req: Request) => Promise<Response>;
const gravados: string[] = [];

/** Rede simulada: o Storage só aceita a chave secreta e JWT com assinatura válida; a SSP devolve 3 bytes. */
const rede = vi.fn(async (url: string | URL, init: RequestInit = {}) => {
  const u = String(url);
  if (u.startsWith("https://www.portal.ssp.sp.gov.br/")) return new Response(new Uint8Array([1, 2, 3]));
  const chave = new Headers(init.headers).get("apikey") ?? "";
  if (chave !== SECRETA && !chave.endsWith(".valida")) return new Response("assinatura inválida", { status: 400 });
  if (init.method === "POST") gravados.push(u.split("/m2_brutos/")[1]!);
  return new Response("{}");
});

const chama = (token?: string) =>
  handler(new Request(ALVO, { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {} }));

beforeAll(async () => {
  // Como em produção (01/01/2027): o Supabase injeta a chave nova também em SUPABASE_SERVICE_ROLE_KEY.
  const env: Record<string, string> = {
    SUPABASE_URL: URL_SB,
    SUPABASE_SERVICE_ROLE_KEY: SECRETA,
    SUPABASE_SECRET_KEYS: JSON.stringify({ default: SECRETA, outra: OUTRA_SECRETA }),
  };
  vi.stubGlobal("Deno", { env: { get: (n: string) => env[n] }, serve: (h: typeof handler) => { handler = h; } });
  vi.stubGlobal("fetch", rede);
  const caminho = new URL("../../../../supabase/functions/m2-ssp-espelho/index.ts", import.meta.url).href;
  await import(/* @vite-ignore */ caminho);
  return () => vi.unstubAllGlobals();
});
afterEach(() => { gravados.length = 0; rede.mockClear(); });

describe("m2-ssp-espelho: autorização (8.34)", () => {
  it("aceita a chave de serviço legada (JWT) que o workflow envia, mesmo com a chave nova no ambiente", async () => {
    const r = await chama(LEGADA);
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ partes: 1, bytes: 3 });
    expect(gravados).toEqual(["ssp/SPDadosCriminais_2026.xlsx.parte-000", "ssp/SPDadosCriminais_2026.xlsx.partes"]);
  });

  it.each([["a do ambiente", SECRETA], ["outra da lista", OUTRA_SECRETA]])("aceita chave secreta nova: %s", async (_n, k) => {
    expect((await chama(k)).status).toBe(200);
  });

  it.each([
    ["sem chave", undefined],
    ["texto qualquer", "abc"],
    ["JWT malformado", "a.b.valida"],
    ["JWT de service_role com assinatura falsa", jwt("service_role", "falsa")],
    ["chave anônima válida", jwt("anon", "valida")],
    ["usuário logado válido", jwt("authenticated", "valida")],
  ])("recusa com 401, sem baixar nem gravar: %s", async (_n, k) => {
    expect((await chama(k)).status).toBe(401);
    expect(gravados).toEqual([]);
    expect(rede.mock.calls.some(([u]) => String(u).includes("ssp.sp.gov.br"))).toBe(false);
  });
});
