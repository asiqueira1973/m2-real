/**
 * Entorno do prédio pelo Censo 2022 (regra 11.26, passos 4 a 7; épico 8.22). Recebe as somas que
 * m2_entorno_predio devolve (o raio e a cidade) e monta os indicadores, cada um com o número da cidade
 * ao lado, a fonte e um parágrafo para a história do prédio. Função pura, testada sem banco.
 */
import { CENSO_MIN_MORADORES_ENTORNO, CENSO_RAIO_ENTORNO_M } from "@m2-real/ingestao/regras";

/** Uma linha de m2_entorno_predio (area = "entorno" ou "cidade"). */
export interface SomaCenso {
  area: string;
  setores: number;
  moradores: number;
  domicilios: number;
  domicilios_ocupados: number;
  moradores_com_domicilio: number;
  apartamentos: number;
  ocupados_com_tipo: number;
  moradores_ate_14: number;
  moradores_60_mais: number;
  moradores_com_idade: number;
}

/** Fonte citada em toda resposta com entorno (princípio 5). */
export const FONTE_CENSO = `Censo 2022 (IBGE), setores censitários a até ${CENSO_RAIO_ENTORNO_M} m do prédio`;

const milhar = new Intl.NumberFormat("pt-BR");
/** Percentual inteiro; nulo sem denominador (todos os setores com o valor protegido). */
const pct = (parte: number, todo: number) => (todo > 0 ? Math.round((parte / todo) * 100) : null);
/** Moradores por domicílio ocupado, uma casa decimal. */
const porDomicilio = (moradores: number, ocupados: number) => (ocupados > 0 ? Math.round((moradores / ocupados) * 10) / 10 : null);

/** Indicadores da regra 11.26, passo 6, de uma soma (raio ou cidade). */
function indicators(s: SomaCenso) {
  return {
    pct_apartamentos: pct(Number(s.apartamentos), Number(s.ocupados_com_tipo)),
    moradores_por_domicilio: porDomicilio(Number(s.moradores_com_domicilio), Number(s.domicilios_ocupados)),
    pct_ate_14_anos: pct(Number(s.moradores_ate_14), Number(s.moradores_com_idade)),
    pct_60_anos_ou_mais: pct(Number(s.moradores_60_mais), Number(s.moradores_com_idade)),
  };
}

/**
 * Entorno do prédio (11.26). Recebe: as linhas de m2_entorno_predio. Devolve: os indicadores do raio e da
 * cidade, a fonte e o texto — ou nulo se o prédio não tem setor ou o raio tem menos de
 * CENSO_MIN_MORADORES_ENTORNO moradores (passo 5).
 */
export function surroundings(linhas: readonly SomaCenso[]) {
  const raio = linhas.find((l) => l.area === "entorno");
  const cidade = linhas.find((l) => l.area === "cidade");
  if (!raio || !cidade || Number(raio.moradores) < CENSO_MIN_MORADORES_ENTORNO) return null;
  const r = indicators(raio);
  const c = indicators(cidade);

  // Texto: só as frases com número conhecido, sempre com a cidade entre parênteses.
  const frases = [`No entorno do prédio, num raio de ${CENSO_RAIO_ENTORNO_M} m, o Censo 2022 contou ${milhar.format(Number(raio.moradores))} moradores em ${milhar.format(Number(raio.domicilios))} domicílios.`];
  if (r.pct_apartamentos !== null) frases.push(`${r.pct_apartamentos}% dos domicílios ocupados são apartamentos${c.pct_apartamentos !== null ? ` (na cidade, ${c.pct_apartamentos}%)` : ""}.`);
  const idades: string[] = [];
  if (r.pct_60_anos_ou_mais !== null) idades.push(`${r.pct_60_anos_ou_mais}% dos moradores têm 60 anos ou mais${c.pct_60_anos_ou_mais !== null ? ` (na cidade, ${c.pct_60_anos_ou_mais}%)` : ""}`);
  if (r.pct_ate_14_anos !== null) idades.push(`${r.pct_ate_14_anos}% ${idades.length ? "" : "dos moradores "}têm até 14 anos${c.pct_ate_14_anos !== null ? ` (na cidade, ${c.pct_ate_14_anos}%)` : ""}`);
  if (idades.length) frases.push(`${idades.join(" e ")}.`);

  return {
    raio_m: CENSO_RAIO_ENTORNO_M,
    setores: Number(raio.setores),
    moradores: Number(raio.moradores),
    domicilios: Number(raio.domicilios),
    ...r,
    cidade: c,
    fonte: FONTE_CENSO,
    texto: frases.join(" "),
  };
}

export type Entorno = NonNullable<ReturnType<typeof surroundings>>;
