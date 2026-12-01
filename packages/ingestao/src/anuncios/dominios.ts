/**
 * Allowlist de domínios da coleta de anúncios (épico 8.5; assunção A4; seção 20).
 * Só páginas destes domínios (ou subdomínios deles) são raspadas.
 */
import { ANUNCIO_DOMINIOS, ANUNCIO_PATHS_LISTAGEM } from "../config/regras.js";

/**
 * Domínio da allowlist a que a URL pertence.
 * Recebe: URL e a allowlist (padrão: ANUNCIO_DOMINIOS). Devolve: o domínio ("lopes.com.br")
 * ou nulo se a URL for de fora (inclusive "lopes.com.br.outro.com" e protocolos que não são http/https).
 */
export function allowedDomain(url: string, dominios: readonly string[] = ANUNCIO_DOMINIOS): string | null {
  let host: string;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    host = u.hostname.toLowerCase();
  } catch {
    return null;
  }
  return dominios.find((d) => host === d || host.endsWith(`.${d}`)) ?? null;
}

/**
 * Trecho da busca que restringe aos domínios da allowlist (seção 8.5: "restrito aos domínios").
 * Recebe: a allowlist. Devolve: "(site:a OR site:b …)".
 */
export function siteFilter(dominios: readonly string[] = ANUNCIO_DOMINIOS): string {
  return `(${dominios.map((d) => `site:${d}`).join(" OR ")})`;
}

/**
 * Forma canônica de uma URL para comparar páginas (épico 8.16): host minúsculo, sem "www.", sem
 * query, fragmento nem barra final. Recebe: URL. Devolve: a chave, ou nulo se a URL for inválida.
 */
export function urlKey(url: string): string | null {
  try {
    const u = new URL(url);
    return `${u.hostname.toLowerCase().replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "").toLowerCase()}`;
  } catch {
    return null;
  }
}

/** Logradouro do IPTU no formato de slug de URL ("RUA JOAQUIM ANTUNES" → "joaquim-antunes"). */
function streetSlug(logradouro: string): string {
  return logradouro
    .replace(/^(RUA|AVENIDA|ALAMEDA|PRACA|TRAVESSA|LARGO|ESTRADA|VIELA)\s+/i, "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export type MotivoFiltro = "listagem" | "vizinho" | "conhecida";

/**
 * Filtro grátis antes do scrape (épico 8.16; seção 8.5). Descarta, sem gastar crédito:
 *  - página de busca/listagem (ANUNCIO_PATHS_LISTAGEM, comparado com host + caminho), que nunca traz uma área útil;
 *  - página de prédio vizinho: o caminho traz o nome da rua do alvo seguido de um número que não é
 *    nenhum dos números do prédio (numero e numeros_imovel do IPTU). Sem número no caminho, passa;
 *  - página já raspada recentemente (a chave está em `conhecidas`).
 * Recebe: URL, rua e números do prédio-alvo, e as chaves (urlKey) já conhecidas.
 * Devolve: o motivo do descarte, ou nulo se a página deve ser raspada.
 */
export function scrapeFilter(
  url: string,
  alvo: { logradouro: string; numeros: readonly number[] },
  conhecidas: ReadonlySet<string>,
): MotivoFiltro | null {
  const chave = urlKey(url);
  if (chave === null) return "listagem";
  const caminho = chave.slice(chave.indexOf("/"));
  // Comparado com host + caminho: um trecho como "attria.com.br/condominios/" vale só para aquele domínio.
  if (ANUNCIO_PATHS_LISTAGEM.some((t) => `${chave}/`.includes(t))) return "listagem";
  if (conhecidas.has(chave)) return "conhecida";
  const rua = streetSlug(alvo.logradouro);
  if (rua && alvo.numeros.length > 0) {
    // O slug só tem [a-z0-9-] (streetSlug), então entra na expressão sem escape.
    const m = new RegExp(`(?:^|[/-])${rua}-(\\d{1,5})(?=[-/]|$)`).exec(caminho);
    if (m && !alvo.numeros.includes(Number(m[1]))) return "vizinho";
  }
  return null;
}
