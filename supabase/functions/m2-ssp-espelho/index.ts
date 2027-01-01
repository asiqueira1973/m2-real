// m2-ssp-espelho — copia uma planilha da SSP-SP para o Storage (bucket m2_brutos, pasta ssp/), em partes (épico 8.34).
//
// Por quê: desde 26/12/2026 o portal da SSP-SP recusa conexões dos servidores do GitHub Actions, e a carga de
// ocorrências (épico 8.24, regra 11.28) roda lá. Os servidores do Supabase alcançam o portal; o workflow
// ingestao-ocorrencias chama esta função quando não consegue baixar direto e monta a planilha com as partes.
// Recebe: POST ?arquivo=<pasta>/<nome>.xlsx (só as duas pastas e os dois nomes que a carga usa), com
// Authorization: Bearer <chave de serviço> — a legada ou uma sb_secret_. Qualquer outra chave recebe 401.
// Devolve: { arquivo, partes, bytes } com status 200; { arquivo, ausente: true } com 404 quando a SSP ainda não
// publicou o arquivo (janeiro, ano novo); 502 se o download ou a gravação falhar.
// Grava: ssp/<nome>.parte-000, -001… (40 MB cada, abaixo do limite de arquivo do Storage) e ssp/<nome>.partes com
// a quantidade. Partes velhas além da quantidade nova ficam sem uso: o workflow lê só até o número em .partes.

const SSP = "https://www.portal.ssp.sp.gov.br/assets/estatistica/transparencia";
const PERMITIDO = /^(spDados\/SPDadosCriminais|baseDados\/celularesSub\/CelularesSubtraidos)_20\d\d\.xlsx$/;
const PARTE = 40 * 1024 * 1024;
const URL_SB = Deno.env.get("SUPABASE_URL")!;
const CHAVE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

// Diz se quem chamou tem a chave de serviço do projeto (8.34). Recebe a requisição; devolve true ou false.
// O workflow pode ter a chave nova (sb_secret_…) ou a legada (JWT), e as duas valem ao mesmo tempo. A nova se compara
// com o ambiente. A legada não: o Supabase injeta a chave nova também em SUPABASE_SERVICE_ROLE_KEY (visto em
// 01/01/2027), então não há com o que comparar, e quem confere a assinatura é o próprio Supabase.
async function autorizado(req: Request): Promise<boolean> {
  const t = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!t) return false;
  if (t === CHAVE) return true;
  try {
    const novas = Object.values(JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}")) as string[];
    if (novas.includes(t)) return true;
  } catch { /* lista ilegível: segue para a chave legada */ }
  return await legadaValida(t);
}

// Confere a chave de serviço legada. Recebe o token; devolve true só se o papel for service_role E o Storage aceitar o
// token em uma leitura do bucket. O papel sozinho não prova nada (qualquer um escreve um JWT); a leitura prova a assinatura.
async function legadaValida(t: string): Promise<boolean> {
  try {
    const carga = t.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    if (JSON.parse(atob(carga)).role !== "service_role") return false;
    const r = await fetch(`${URL_SB}/storage/v1/bucket/m2_brutos`, {
      headers: { Authorization: `Bearer ${t}`, apikey: t },
      signal: AbortSignal.timeout(10_000),
    });
    await r.body?.cancel();
    return r.ok;
  } catch {
    return false;
  }
}

async function grava(caminho: string, corpo: Uint8Array | string): Promise<void> {
  const r = await fetch(`${URL_SB}/storage/v1/object/m2_brutos/${caminho}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${CHAVE}`, apikey: CHAVE, "x-upsert": "true", "Content-Type": "application/octet-stream" },
    body: corpo,
  });
  if (!r.ok) throw new Error(`Storage ${r.status} em ${caminho}: ${(await r.text()).slice(0, 200)}`);
}

const json = (status: number, dado: unknown) =>
  new Response(JSON.stringify(dado), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { erro: "use POST" });
  if (!(await autorizado(req))) return json(401, { erro: "chave inválida" });
  const arquivo = new URL(req.url).searchParams.get("arquivo") ?? "";
  if (!PERMITIDO.test(arquivo)) return json(400, { erro: "arquivo fora da lista" });
  const nome = arquivo.split("/").pop()!;

  try {
    const r = await fetch(`${SSP}/${arquivo}`, { signal: AbortSignal.timeout(300_000) });
    if (r.status === 404) return json(404, { arquivo, ausente: true });
    if (!r.ok || !r.body) throw new Error(`SSP respondeu ${r.status}`);

    // Junta o download em blocos de 40 MB e grava cada bloco assim que enche: a memória fica em um bloco só.
    const leitor = r.body.getReader();
    let bloco = new Uint8Array(PARTE);
    let ocupado = 0, partes = 0, bytes = 0;
    const fecha = async () => {
      await grava(`ssp/${nome}.parte-${String(partes).padStart(3, "0")}`, bloco.subarray(0, ocupado));
      partes++; ocupado = 0; bloco = new Uint8Array(PARTE);
    };
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      bytes += value.length;
      let i = 0;
      while (i < value.length) {
        const n = Math.min(PARTE - ocupado, value.length - i);
        bloco.set(value.subarray(i, i + n), ocupado);
        ocupado += n; i += n;
        if (ocupado === PARTE) await fecha();
      }
    }
    if (ocupado > 0) await fecha();
    const anunciado = Number(r.headers.get("content-length") ?? bytes);
    if (bytes !== anunciado) throw new Error(`download incompleto: ${bytes} de ${anunciado} bytes`);
    await grava(`ssp/${nome}.partes`, String(partes));
    return json(200, { arquivo, partes, bytes });
  } catch (e) {
    return json(502, { arquivo, erro: String(e) });
  }
});
