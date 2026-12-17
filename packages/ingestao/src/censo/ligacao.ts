/**
 * Ligação prédio → setor censitário (regra 11.26, passos 1 e 2; épico 8.22). Funções puras, testadas
 * sem banco nem arquivo: o índice é montado com os endereços do CNEFE 2022 que interessam (os CEPs e
 * logradouros dos prédios do banco) e cada prédio é ligado pelo método mais forte que achar.
 */
import { CENSO_NUMERO_VIZINHO_MAX } from "../config/regras.js";
import { normalizeAddress } from "../shared/endereco.js";

/** Métodos da regra 11.26, do mais forte ao mais fraco (enum m2_censo_metodo). */
export type MetodoCenso = "endereco" | "numero_vizinho" | "logradouro" | "cep";

/** Um endereço do CNEFE já reduzido ao que a ligação usa. */
export interface EnderecoCnefe {
  setor: string;
  cep: string;
  numero: number | null;
  logradouro: string;
  latitude: number | null;
  longitude: number | null;
}

/** O que a ligação lê do prédio (m2_predios). */
export interface PredioCenso {
  id: string;
  cep: string;
  numero: number | null;
  numeros_imovel: readonly number[];
  logradouro: string;
}

/** Linha gravada por m2_ligar_predios_censo; tudo nulo quando o prédio não foi ligado. */
export interface LigacaoCenso {
  id: string;
  censo_setor: string | null;
  censo_metodo: MetodoCenso | null;
  latitude: number | null;
  longitude: number | null;
}

/** Endereços somados: votos por setor e soma das coordenadas. */
interface Acumulado {
  setores: Map<string, number>;
  lat: number;
  lon: number;
  comCoordenada: number;
}

const novo = (): Acumulado => ({ setores: new Map(), lat: 0, lon: 0, comCoordenada: 0 });

function soma(acc: Acumulado, e: EnderecoCnefe): void {
  acc.setores.set(e.setor, (acc.setores.get(e.setor) ?? 0) + 1);
  if (e.latitude !== null && e.longitude !== null) {
    acc.lat += e.latitude;
    acc.lon += e.longitude;
    acc.comCoordenada++;
  }
}

/** Índice dos endereços do CNEFE por CEP (com os números) e por logradouro + número. */
export interface IndiceCnefe {
  porCep: Map<string, { total: Acumulado; numeros: Map<number, Acumulado> }>;
  porLogradouro: Map<string, Acumulado>;
}

/**
 * Logradouro do CNEFE no formato de m2_predios (regra 11.5). Recebe: tipo ("RUA"), título ("DOUTOR")
 * e nome. Devolve: texto normalizado ("RUA DOUTOR ...").
 */
export function cnefeStreet(tipo: string, titulo: string, nome: string): string {
  return normalizeAddress([tipo, titulo, nome].filter((t) => t && t.trim()).join(" "));
}

/**
 * Cria o índice vazio e a função que decide se um endereço interessa (CEP ou logradouro de algum prédio),
 * para a leitura do CNEFE (~4,5 milhões de linhas) guardar só o necessário.
 * Recebe: os prédios. Devolve: { indice, interessa, adicionar }.
 */
export function newCnefeIndex(predios: readonly PredioCenso[]) {
  const ceps = new Set(predios.map((p) => p.cep));
  const logradouros = new Set(predios.map((p) => p.logradouro));
  const indice: IndiceCnefe = { porCep: new Map(), porLogradouro: new Map() };
  return {
    indice,
    interessa: (cep: string, logradouro: string) => ceps.has(cep) || logradouros.has(logradouro),
    /** Soma um endereço do CNEFE no índice. */
    adicionar(e: EnderecoCnefe): void {
      if (ceps.has(e.cep)) {
        const c = indice.porCep.get(e.cep) ?? { total: novo(), numeros: new Map<number, Acumulado>() };
        indice.porCep.set(e.cep, c);
        soma(c.total, e);
        if (e.numero !== null) {
          const n = c.numeros.get(e.numero) ?? novo();
          c.numeros.set(e.numero, n);
          soma(n, e);
        }
      }
      if (e.numero !== null && logradouros.has(e.logradouro)) {
        const k = `${e.logradouro}|${e.numero}`;
        const l = indice.porLogradouro.get(k) ?? novo();
        indice.porLogradouro.set(k, l);
        soma(l, e);
      }
    },
  };
}

/**
 * Setor mais votado e o centro dos endereços (regra 11.26, passo 2). Empate de votos: o menor código,
 * para a carga ser determinística. Recebe: endereços somados. Devolve: setor e coordenadas, ou nulo se
 * nenhum endereço tem coordenada.
 */
function resolve(acc: Acumulado | undefined): { setor: string; latitude: number; longitude: number } | null {
  if (!acc || acc.comCoordenada === 0) return null;
  const [setor] = [...acc.setores.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]!;
  const seis = (x: number) => Math.round(x * 1e6) / 1e6;
  return { setor, latitude: seis(acc.lat / acc.comCoordenada), longitude: seis(acc.lon / acc.comCoordenada) };
}

/**
 * Liga um prédio ao setor (regra 11.26, passo 1), nesta ordem:
 *   endereco       — CEP + número exatos (o número do IPTU ou um dos números do imóvel);
 *   numero_vizinho — mesmo CEP, número mais próximo a até CENSO_NUMERO_VIZINHO_MAX;
 *   logradouro     — logradouro normalizado + número (CEP do IPTU diferente do CNEFE);
 *   cep            — o setor com mais endereços do CEP.
 * Recebe: o prédio e o índice. Devolve: a linha de m2_ligar_predios_censo (tudo nulo sem ligação).
 */
export function linkBuilding(p: PredioCenso, indice: IndiceCnefe): LigacaoCenso {
  const numeros = [...new Set([p.numero, ...p.numeros_imovel].filter((n): n is number => n !== null))];
  const doCep = indice.porCep.get(p.cep);
  const ligado = (metodo: MetodoCenso, r: ReturnType<typeof resolve>): LigacaoCenso | null =>
    r ? { id: p.id, censo_setor: r.setor, censo_metodo: metodo, latitude: r.latitude, longitude: r.longitude } : null;

  for (const n of numeros) {
    const r = ligado("endereco", resolve(doCep?.numeros.get(n)));
    if (r) return r;
  }
  if (doCep && numeros.length) {
    // Número vizinho: a menor distância entre qualquer número do prédio e os números do CEP; empate, o menor número.
    const candidatos = [...doCep.numeros.keys()]
      .map((x) => ({ x, d: Math.min(...numeros.map((n) => Math.abs(x - n))) }))
      .filter((c) => c.d <= CENSO_NUMERO_VIZINHO_MAX)
      .sort((a, b) => a.d - b.d || a.x - b.x);
    for (const c of candidatos) {
      const r = ligado("numero_vizinho", resolve(doCep.numeros.get(c.x)));
      if (r) return r;
    }
  }
  for (const n of numeros) {
    const r = ligado("logradouro", resolve(indice.porLogradouro.get(`${p.logradouro}|${n}`)));
    if (r) return r;
  }
  return ligado("cep", resolve(doCep?.total)) ?? { id: p.id, censo_setor: null, censo_metodo: null, latitude: null, longitude: null };
}

/** Centro de cada setor: média das coordenadas dos seus endereços no CNEFE (regra 11.26, passo 3). */
export class SetorCenters {
  private readonly somas = new Map<string, { lat: number; lon: number; n: number }>();

  /** Soma um endereço (sem coordenada, não conta). */
  add(setor: string, latitude: number | null, longitude: number | null): void {
    if (latitude === null || longitude === null) return;
    const s = this.somas.get(setor) ?? { lat: 0, lon: 0, n: 0 };
    s.lat += latitude;
    s.lon += longitude;
    s.n++;
    this.somas.set(setor, s);
  }

  /** Devolve: setor → { latitude, longitude }, com 6 casas. */
  centers(): Map<string, { latitude: number; longitude: number }> {
    const seis = (x: number) => Math.round(x * 1e6) / 1e6;
    return new Map([...this.somas].map(([k, s]) => [k, { latitude: seis(s.lat / s.n), longitude: seis(s.lon / s.n) }]));
  }
}
