/**
 * Medição de bairro novo no IPTU (épico 8.37, Pacaembu; mesmo critério do 8.19 e do 8.32).
 *
 * Antes de um bairro entrar, contamos no arquivo do IPTU, por prefixo de CEP de 5 dígitos,
 * quantos imóveis trazem o nome do bairro no campo "BAIRRO DO IMOVEL", quais outros nomes
 * disputam o prefixo e em quais ruas estão os apartamentos. Até o 8.32 isso rodava no
 * computador do usuário; desde 01/01/2027 roda na nuvem (workflow `medicao-iptu`), lendo o
 * bruto guardado no armazém (iptu/<ano>.zip), sem gravar nada no banco.
 *
 * Só usa as colunas da allowlist (iptu/colunas.ts, seção 20): nada de contribuinte.
 */
import { normalizeText } from "../shared/endereco.js";
import { unitType, type IptuRow } from "./montagem.js";

/** Quantos outros nomes e quantas ruas cada prefixo mostra no resultado (só apresentação). */
const NOMES_POR_PREFIXO = 6;
const RUAS_POR_PREFIXO = 12;

/** Contagem de um prefixo de 5 dígitos. */
export interface PrefixMeasure {
  prefixo: string;
  imoveis: number;
  apartamentos: number;
  /** Imóveis cujo campo de bairro casa com o padrão medido. */
  doBairro: number;
  /** Apartamentos cujo campo de bairro casa com o padrão medido. */
  apartamentosDoBairro: number;
  /** Nomes do campo de bairro (normalizados; "(vazio)" quando vem em branco), do mais frequente. */
  nomes: Array<[string, number]>;
  /** Ruas com apartamentos no prefixo, da que tem mais. */
  ruas: Array<[string, number]>;
}

/**
 * Mede os prefixos de CEP.
 * Recebe: as linhas lidas do IPTU (já filtradas pelos prefixos largos pedidos) e o padrão do
 * nome do bairro (regex aplicada ao campo normalizado, como na 11.2, passo "campo").
 * Devolve: um item por prefixo de 5 dígitos em que o nome aparece ao menos uma vez, do que tem
 * mais imóveis com o nome para o que tem menos.
 */
export function measurePrefixes(rows: readonly IptuRow[], padraoNome: RegExp): PrefixMeasure[] {
  const porPrefixo = new Map<string, { m: PrefixMeasure; nomes: Map<string, number>; ruas: Map<string, number> }>();
  for (const r of rows) {
    const prefixo = r.cep.slice(0, 5);
    let p = porPrefixo.get(prefixo);
    if (!p) {
      p = { m: { prefixo, imoveis: 0, apartamentos: 0, doBairro: 0, apartamentosDoBairro: 0, nomes: [], ruas: [] }, nomes: new Map(), ruas: new Map() };
      porPrefixo.set(prefixo, p);
    }
    const nome = normalizeText(r.bairro) || "(vazio)";
    const doBairro = padraoNome.test(normalizeText(r.bairro));
    const apto = unitType(r.uso) === "apartamento";
    p.m.imoveis++;
    if (apto) p.m.apartamentos++;
    if (doBairro) p.m.doBairro++;
    if (doBairro && apto) p.m.apartamentosDoBairro++;
    p.nomes.set(nome, (p.nomes.get(nome) ?? 0) + 1);
    if (apto) {
      const rua = normalizeText(r.logradouro);
      p.ruas.set(rua, (p.ruas.get(rua) ?? 0) + 1);
    }
  }
  const top = (m: Map<string, number>, n: number) => [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n);
  return [...porPrefixo.values()]
    .filter((p) => p.m.doBairro > 0)
    .map((p) => ({ ...p.m, nomes: top(p.nomes, NOMES_POR_PREFIXO), ruas: top(p.ruas, RUAS_POR_PREFIXO) }))
    .sort((a, b) => b.doBairro - a.doBairro || a.prefixo.localeCompare(b.prefixo));
}

/**
 * Texto de um prefixo, numa linha.
 * Recebe: a medição. Devolve: "01235: 812 imóveis (430 apto) | nome 700 (400 apto) | nomes: ... | ruas: ...".
 */
export function formatMeasure(m: PrefixMeasure): string {
  const lista = (xs: Array<[string, number]>) => xs.map(([k, v]) => `${k} ${v}`).join(", ");
  return `${m.prefixo}: ${m.imoveis} imóveis (${m.apartamentos} apto) | com o nome: ${m.doBairro} (${m.apartamentosDoBairro} apto) | nomes: ${lista(m.nomes)} | ruas com apto: ${lista(m.ruas)}`;
}

/**
 * Anotações do GitHub Actions com o resultado, para ler pela API de check-runs (o log do job
 * fica num host que a sessão na nuvem não alcança). Cada anotação leva até ~3.500 caracteres,
 * com as quebras de linha codificadas como pede o formato (%0A).
 * Recebe: as linhas de texto e o título. Devolve: os comandos "::notice" a imprimir.
 */
export function toAnnotations(linhas: readonly string[], titulo: string, limite = 3500): string[] {
  const blocos: string[][] = [[]];
  let tamanho = 0;
  for (const l of linhas) {
    if (tamanho + l.length > limite && blocos[blocos.length - 1]!.length) {
      blocos.push([]);
      tamanho = 0;
    }
    blocos[blocos.length - 1]!.push(l);
    tamanho += l.length + 1;
  }
  const esc = (s: string) => s.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
  return blocos
    .filter((b) => b.length)
    .map((b, i, todos) => `::notice title=${esc(`${titulo} (${i + 1}/${todos.length})`)}::${esc(b.join("\n"))}`);
}
