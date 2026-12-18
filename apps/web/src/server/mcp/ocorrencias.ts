/**
 * Ocorrências registradas perto do prédio (regra 11.28; épico 8.24). Recebe o que m2_ocorrencias_predio
 * devolve e monta o campo `ocorrencias` e o parágrafo que fecha a história do prédio. Só números, período,
 * fonte e a mediana do bairro para comparar: nenhum adjetivo, nota ou ranking (pedido do usuário,
 * 18/12/2026: "o Fechou é um site de dados, se o dado existe não preciso enfeitar"). Função pura.
 */
import { OCORRENCIAS_MIN_PREDIOS_BAIRRO, OCORRENCIAS_RAIO_M } from "@m2-real/ingestao/regras";

/** Contagens por grupo, como a carga grava (11.28, passo 3). */
type Grupos = { roubos: number; furtos: number; roubos_veiculo: number; furtos_veiculo: number; roubos_celular: number; furtos_celular: number };

/** Resposta de m2_ocorrencias_predio (nula sem carga ou com o prédio fora dela). */
export interface OcorrenciasRpc extends Grupos {
  referencia: string;
  boletins: number | null;
  bairro: string | null;
  predios_bairro: number;
  mediana_bairro: Grupos | null;
}

/** Aviso fixo da fonte (11.28, passo 5): o boletim registrado não é toda ocorrência. */
export const AVISO_OCORRENCIAS = "São ocorrências registradas em boletim, não todas as que aconteceram.";

/** Raio para o texto: "1 km", "500 m". */
const raio = (m: number) => (m % 1000 === 0 ? `${m / 1000} km` : `${m} m`);

/** Número com separador de milhar ("1.234"). */
const n = (x: number) => Math.round(x).toLocaleString("pt-BR");

/** "1 boletim", "12 boletins". */
const boletins = (x: number) => `${n(x)} ${x === 1 ? "boletim" : "boletins"}`;

/**
 * Ocorrências perto do prédio (11.28). Recebe: a resposta de m2_ocorrencias_predio. Devolve: as contagens no
 * raio, a mediana dos prédios do mesmo bairro, a fonte, o aviso e o texto — ou nulo sem carga.
 */
export function occurrences(o: OcorrenciasRpc | null) {
  if (!o || !o.referencia) return null;
  const g = (k: keyof Grupos) => Number(o[k] ?? 0);
  const med = o.mediana_bairro;
  // 11.28: a mediana só entra com bairro e OCORRENCIAS_MIN_PREDIOS_BAIRRO prédios na base.
  const comparar = med && o.bairro && Number(o.predios_bairro) >= OCORRENCIAS_MIN_PREDIOS_BAIRRO;
  const mediana = comparar
    ? { bairro: o.bairro, predios: Number(o.predios_bairro), roubos: Number(med.roubos), furtos: Number(med.furtos), roubos_veiculo: Number(med.roubos_veiculo), furtos_veiculo: Number(med.furtos_veiculo), roubos_celular: Number(med.roubos_celular), furtos_celular: Number(med.furtos_celular) }
    : null;

  const frases = [
    `A até ${raio(OCORRENCIAS_RAIO_M)} do prédio, a SSP-SP tem ${boletins(g("roubos"))} de roubo e ${boletins(g("furtos"))} de furto, ` +
      `além de ${n(g("roubos_veiculo"))} de roubo e ${n(g("furtos_veiculo"))} de furto de veículo (${o.referencia.replace(/^SSP-SP, boletins de ocorrência registrados /, "")}).`,
  ];
  if (mediana) frases.push(`Para comparar, a mediana dos ${n(mediana.predios)} prédios de ${mediana.bairro} na base é de ${n(mediana.roubos)} roubos e ${n(mediana.furtos)} furtos no mesmo raio.`);
  // Celular vem de planilha separada da SSP e pode repetir boletins já contados acima (11.28, passo 3).
  frases.push(`Na planilha de celulares, são ${n(g("roubos_celular"))} roubos e ${n(g("furtos_celular"))} furtos de celular no mesmo raio; o mesmo boletim pode estar nos números acima.`);
  frases.push(AVISO_OCORRENCIAS);

  return {
    raio_m: OCORRENCIAS_RAIO_M,
    roubos: g("roubos"),
    furtos: g("furtos"),
    roubos_veiculo: g("roubos_veiculo"),
    furtos_veiculo: g("furtos_veiculo"),
    roubos_celular: g("roubos_celular"),
    furtos_celular: g("furtos_celular"),
    ...(mediana ? { mediana_bairro: mediana } : {}),
    fonte: `${o.referencia}, pela posição informada no boletim`,
    aviso: AVISO_OCORRENCIAS,
    texto: frases.join(" "),
  };
}

export type Ocorrencias = NonNullable<ReturnType<typeof occurrences>>;
