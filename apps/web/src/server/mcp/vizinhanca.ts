/**
 * Escolas e comércio perto do prédio (regra 11.27, passos 4 a 6; épicos 8.23 e 8.25). Recebe o que
 * m2_vizinhanca_predio devolve e monta o campo `vizinhanca` e o parágrafo que fecha a história do prédio.
 * Função pura, testada sem banco.
 */
import { VIZINHANCA_RAIO_COMERCIO_M, VIZINHANCA_RAIO_ESCOLAS_M, type VIZINHANCA_CNAES } from "@m2-real/ingestao/regras";

/** Escola como m2_vizinhanca_predio devolve. */
export interface EscolaRpc {
  nome: string;
  rede: "federal" | "estadual" | "municipal" | "particular";
  infantil: boolean;
  fundamental: boolean;
  medio: boolean;
  distancia_m: number;
}

/** Resposta de m2_vizinhanca_predio (nula quando o prédio não tem coordenadas). */
export interface VizinhancaRpc {
  escolas_referencia: string | null;
  escolas_total: number;
  escolas_publicas: number;
  escolas_particulares: number;
  escolas: EscolaRpc[] | null;
  comercio_referencia: string | null;
  comercio: Partial<Record<GrupoComercio, number>> | null;
  /** 8.25: por grupo, os mais próximos com nome fantasia (ausente na RPC antiga). */
  comercio_proximos?: Partial<Record<GrupoComercio, { nome: string; distancia_m: number }[]>> | null;
  /** Raio em que os mercados foram contados (21/12/2026); ausente, o mesmo do comércio. Posto por buildingNeighborhood. */
  raio_mercados_m?: number;
  /** Raio em que os hospitais foram contados (8.31); ausente, o mesmo do comércio. Posto por buildingNeighborhood. */
  raio_hospitais_m?: number;
}

type GrupoComercio = keyof typeof VIZINHANCA_CNAES;

/**
 * Grupos do comércio, na ordem do texto, com singular e plural. `basico` são os cinco do 8.23, que vão no texto
 * com o mais próximo de cada um; os do 8.31 vão no texto só na contagem (o hospital, com o mais próximo), e os
 * nomes de todos ficam no campo `mais_proximos`.
 */
const GRUPOS: readonly { grupo: GrupoComercio; campo: string; um: string; varios: string; basico?: true }[] = [
  { grupo: "mercado", campo: "mercados", um: "mercado", varios: "mercados", basico: true },
  { grupo: "padaria", campo: "padarias", um: "padaria", varios: "padarias", basico: true },
  { grupo: "farmacia", campo: "farmacias", um: "farmácia", varios: "farmácias", basico: true },
  { grupo: "restaurante_bar", campo: "restaurantes_e_bares", um: "restaurante ou bar", varios: "restaurantes e bares", basico: true },
  { grupo: "academia", campo: "academias", um: "academia", varios: "academias", basico: true },
  { grupo: "papelaria", campo: "papelarias", um: "papelaria", varios: "papelarias" },
  { grupo: "banca_jornal", campo: "bancas_de_jornal", um: "banca de jornal", varios: "bancas de jornal" },
  { grupo: "acougue", campo: "acougues", um: "açougue", varios: "açougues" },
  { grupo: "pet_shop", campo: "pet_shops", um: "pet shop", varios: "pet shops" },
  { grupo: "veterinario", campo: "veterinarios", um: "veterinário", varios: "veterinários" },
  { grupo: "lavanderia", campo: "lavanderias", um: "lavanderia", varios: "lavanderias" },
  { grupo: "salao_beleza", campo: "saloes_de_beleza", um: "salão de beleza", varios: "salões de beleza" },
  { grupo: "chaveiro", campo: "chaveiros", um: "chaveiro", varios: "chaveiros" },
  { grupo: "clinica", campo: "clinicas", um: "clínica", varios: "clínicas" },
  { grupo: "laboratorio", campo: "laboratorios", um: "laboratório", varios: "laboratórios" },
  { grupo: "posto_combustivel", campo: "postos_de_combustivel", um: "posto de combustível", varios: "postos de combustível" },
  { grupo: "banco", campo: "agencias_bancarias", um: "agência bancária", varios: "agências bancárias" },
  { grupo: "hospital", campo: "hospitais", um: "hospital", varios: "hospitais" },
];

/** Siglas que o INEP usa no nome e que ficam em maiúsculas (EMEI, EMEF, EE, CEI...). */
const SIGLAS = new Set(["EMEI", "EMEF", "EMEFM", "EMEBS", "CEI", "CEU", "CEMEI", "CMEI", "EE", "ETEC", "CIEJA", "CEEJA", "EFM", "EF", "EI", "EM", "SESI", "SENAI", "SENAC", "IFSP", "II", "III", "IV"]);
const MINUSCULAS = new Set(["DE", "DA", "DO", "DAS", "DOS", "E"]);

/**
 * Nome da escola para leitura: o INEP publica em maiúsculas ("EMEI ANTONIO BRANCO LEFEVRE PROF"); as
 * palavras viram iniciais maiúsculas, as siglas e letras soltas ficam como estão. Não acrescenta nem tira
 * palavra (princípio 5). Recebe: o nome do INEP. Devolve: o nome legível.
 */
export function schoolName(nome: string): string {
  return nome
    .split(/\s+/)
    .filter(Boolean)
    .map((p, i) => {
      if (SIGLAS.has(p) || p.length === 1) return p;
      if (i > 0 && MINUSCULAS.has(p)) return p.toLowerCase();
      return p.charAt(0) + p.slice(1).toLowerCase();
    })
    .join(" ");
}

/** Vogais (com e sem acento): palavra curta sem nenhuma é sigla ("BK", "KFC"). */
const VOGAIS = /[AEIOUYÁÉÍÓÚÂÊÔÃÕÀ]/i;

/**
 * Nome fantasia para leitura (regra 11.27, passo 4; épico 8.25): a Receita publica em maiúsculas e sem
 * acento ("PAO DE ACUCAR"); as palavras viram iniciais maiúsculas, as preposições minúsculas, e ficam como
 * estão as siglas curtas sem vogal e as palavras com número ou símbolo. Não acrescenta acento nem palavra
 * (princípio 5). Recebe: o nome gravado. Devolve: o nome legível.
 */
export function tradeNameForReading(nome: string): string {
  return nome
    .split(/\s+/)
    .filter(Boolean)
    .map((p, i) => {
      const w = p.toUpperCase();
      if (/[^\p{L}]/u.test(w) || (w.length <= 3 && !VOGAIS.test(w))) return w;
      if (i > 0 && MINUSCULAS.has(w)) return w.toLowerCase();
      return w.charAt(0) + w.slice(1).toLowerCase();
    })
    .join(" ");
}

/** Rede por extenso, deixando claro se é pública (pedido do usuário, 17/12/2026). */
const REDE: Record<EscolaRpc["rede"], string> = { federal: "pública federal", estadual: "pública estadual", municipal: "pública municipal", particular: "particular" };

/** Etapas da escola, por extenso. */
function stages(e: EscolaRpc): string[] {
  return [e.infantil && "educação infantil", e.fundamental && "ensino fundamental", e.medio && "ensino médio"].filter((x): x is string => Boolean(x));
}

/** Distância para o texto, de 10 em 10 m (a posição vem do CNEFE, não é exata ao metro). */
export const metros = (m: number) => `${Math.max(10, Math.round(m / 10) * 10)} m`;

/** Raio para o texto: "1 km", "500 m". */
const raio = (m: number) => (m % 1000 === 0 ? `${m / 1000} km` : `${m} m`);

/** "a, b e c". */
const lista = (itens: readonly string[]) => (itens.length <= 1 ? (itens[0] ?? "") : `${itens.slice(0, -1).join(", ")} e ${itens.at(-1)}`);

/**
 * Vizinhança do prédio (11.27). Recebe: a resposta de m2_vizinhanca_predio. Devolve: escolas (contagem,
 * públicas e particulares, as mais próximas com nome, rede, etapas e distância), comércio por grupo, as
 * fontes e o texto — ou nulo se o prédio não tem coordenadas ou nenhuma das cargas existe.
 */
export function neighborhood(v: VizinhancaRpc | null) {
  if (!v || (!v.escolas_referencia && !v.comercio_referencia)) return null;
  const frases: string[] = [];

  let escolas = null;
  if (v.escolas_referencia) {
    const proximas = (v.escolas ?? []).map((e) => ({ nome: schoolName(e.nome), rede: REDE[e.rede], publica: e.rede !== "particular", etapas: stages(e), distancia_m: e.distancia_m }));
    escolas = {
      raio_m: VIZINHANCA_RAIO_ESCOLAS_M,
      total: Number(v.escolas_total),
      publicas: Number(v.escolas_publicas),
      particulares: Number(v.escolas_particulares),
      mais_proximas: proximas,
      fonte: `${v.escolas_referencia}, escolas de educação básica em atividade, localizadas pelo CNEFE 2022 (IBGE)`,
    };
    if (escolas.total === 0) frases.push(`Não há escola de educação básica localizada a até ${raio(VIZINHANCA_RAIO_ESCOLAS_M)}.`);
    else {
      const p = escolas.publicas, q = escolas.particulares;
      const redes = [p && `${p} ${p === 1 ? "pública" : "públicas"}`, q && `${q} ${q === 1 ? "particular" : "particulares"}`].filter(Boolean) as string[];
      const perto = proximas[0]!;
      frases.push(
        `A até ${raio(VIZINHANCA_RAIO_ESCOLAS_M)} há ${escolas.total === 1 ? "1 escola" : `${escolas.total} escolas`} de educação básica (${lista(redes)}); ` +
          `a mais próxima é ${perto.nome} (${perto.rede}${perto.etapas.length ? `, ${lista(perto.etapas)}` : ""}), a ${metros(perto.distancia_m)}.`,
      );
    }
  }

  let comercio = null;
  if (v.comercio_referencia) {
    const conta = (g: GrupoComercio) => Number(v.comercio?.[g] ?? 0);
    // 8.25: por grupo, os mais próximos com nome fantasia, já legíveis.
    const proximos = GRUPOS.flatMap((g) => {
      const itens = (v.comercio_proximos?.[g.grupo] ?? []).map((c) => ({ nome: tradeNameForReading(c.nome), distancia_m: c.distancia_m }));
      return itens.length ? [{ g, itens }] : [];
    });
    const raioMercados = v.raio_mercados_m ?? VIZINHANCA_RAIO_COMERCIO_M;
    const raioHospitais = v.raio_hospitais_m ?? VIZINHANCA_RAIO_COMERCIO_M;
    comercio = {
      raio_m: VIZINHANCA_RAIO_COMERCIO_M,
      raio_mercados_m: raioMercados,
      raio_hospitais_m: raioHospitais,
      ...Object.fromEntries(GRUPOS.map((g) => [g.campo, conta(g.grupo)])),
      mais_proximos: Object.fromEntries(proximos.map((p) => [p.g.campo, p.itens])),
      fonte: `${v.comercio_referencia}, empresas ativas pelo CNAE principal, localizadas pelo CNEFE 2022 (IBGE)`,
      // 11.27, passo 5: "ativa" na Receita não quer dizer aberta hoje.
      aviso: "Empresa ativa na Receita não quer dizer loja aberta hoje.",
      // 11.27, passo 4 (8.25): de onde vem o nome e por que alguns não aparecem (princípio 4).
      nomes: "Nome fantasia registrado na Receita. MEI e firma de uma pessoa só entram na contagem, sem o nome.",
    };
    const contagem = (g: (typeof GRUPOS)[number]) => `${conta(g.grupo)} ${conta(g.grupo) === 1 ? g.um : g.varios}`;
    // 21/12/2026: com raio próprio, os mercados vêm numa frase à parte, com o raio deles.
    const separado = raioMercados !== VIZINHANCA_RAIO_COMERCIO_M;
    const itens = GRUPOS.filter((g) => g.basico && conta(g.grupo) > 0 && !(separado && g.grupo === "mercado")).map(contagem);
    const nenhum = separado ? "padaria, farmácia, restaurante ou academia" : "mercado, padaria, farmácia, restaurante ou academia";
    frases.push(itens.length
      ? `A até ${raio(VIZINHANCA_RAIO_COMERCIO_M)}, a Receita Federal registra empresas ativas de ${lista(itens)}.`
      : `A até ${raio(VIZINHANCA_RAIO_COMERCIO_M)}, a Receita Federal não registra empresa ativa de ${nenhum}.`);
    if (separado) {
      const n = conta("mercado");
      frases.push(n ? `A até ${raio(raioMercados)}, ${n === 1 ? "1 mercado" : `${n} mercados`}.` : `Não há mercado registrado a até ${raio(raioMercados)}.`);
    }
    // No texto, só o mais próximo de cada grupo básico; o campo traz até VIZINHANCA_COMERCIOS_LISTADOS de todos.
    const proximosBasicos = proximos.filter((p) => p.g.basico);
    if (proximosBasicos.length) {
      const nomes = proximosBasicos.map((p) => `${p.g.um} ${p.itens[0]!.nome}, a ${metros(p.itens[0]!.distancia_m)}`);
      frases.push(`${nomes.length === 1 ? "O mais próximo" : "Os mais próximos"} com nome: ${nomes.join("; ")}.`);
    }
    // 8.31: os grupos novos entram só na contagem, numa frase; o hospital, no raio dele e com o mais próximo.
    const novos = GRUPOS.filter((g) => !g.basico && g.grupo !== "hospital" && conta(g.grupo) > 0).map(contagem);
    if (novos.length) frases.push(`Também a até ${raio(VIZINHANCA_RAIO_COMERCIO_M)}: ${lista(novos)}.`);
    // Relatório gravado antes do 8.31 não tem hospital (raio_hospitais_m ausente): sem frase.
    if (v.raio_hospitais_m !== undefined) {
      const n = conta("hospital");
      const perto = proximos.find((p) => p.g.grupo === "hospital")?.itens[0];
      frases.push(n
        ? `A até ${raio(raioHospitais)}, ${n === 1 ? "1 hospital" : `${n} hospitais`}${perto ? `; o mais próximo com nome é ${perto.nome}, a ${metros(perto.distancia_m)}` : ""}.`
        : `Não há hospital registrado a até ${raio(raioHospitais)}.`);
    }
  }

  return { ...(escolas ? { escolas } : {}), ...(comercio ? { comercio } : {}), texto: frases.join(" ") };
}

export type Vizinhanca = NonNullable<ReturnType<typeof neighborhood>>;
