/**
 * Tombamento do prédio (regra 11.33; épico 8.35): os registros da camada de bens tombados do GeoSampa que
 * casaram com o prédio por setor, quadra e condomínio, como campo da ficha e da avaliação e uma frase da
 * história. Sem registro, nada: a camada pode não ter o prédio, e a resposta nunca diz que não é tombado.
 */

/** Uma linha de m2_tombamentos_predio. */
export type TombamentoLinha = {
  situacao: string;
  conpresp_resolucao: string | null; conpresp_ano: number | null;
  condephaat_resolucao: string | null; condephaat_ano: number | null;
  iphan_resolucao: string | null; iphan_ano: number | null;
  link: string | null;
};

/** Os três órgãos de tombamento, na ordem da camada (municipal, estadual, federal). */
const ORGAOS = [
  { campo: "conpresp", orgao: "Conpresp", esfera: "municipal" },
  { campo: "condephaat", orgao: "Condephaat", esfera: "estadual" },
  { campo: "iphan", orgao: "Iphan", esfera: "federal" },
] as const;

export type OrgaoTombamento = { orgao: string; esfera: string; resolucao: string | null; ano: number | null };

/**
 * Campo `tombamento` (11.33). Recebe: as linhas do prédio na carga ativa e a referência da carga.
 * Devolve: { situacao, orgaos, link, fonte, texto }, ou nulo sem linha. "tombado" se alguma linha é TOMBADO;
 * senão "em processo de tombamento" (APT: abertura de processo, que já protege o bem enquanto é estudado).
 */
export function heritage(linhas: readonly TombamentoLinha[], referencia: string | null) {
  if (!linhas.length) return null;
  const tombado = linhas.some((l) => l.situacao === "TOMBADO");
  const usadas = tombado ? linhas.filter((l) => l.situacao === "TOMBADO") : linhas;
  const orgaos: OrgaoTombamento[] = [];
  for (const o of ORGAOS) {
    for (const l of usadas) {
      const resolucao = l[`${o.campo}_resolucao`], ano = l[`${o.campo}_ano`];
      if (!resolucao && !ano) continue;
      if (orgaos.some((x) => x.orgao === o.orgao && x.resolucao === resolucao)) continue;
      orgaos.push({ orgao: o.orgao, esfera: o.esfera, resolucao, ano });
    }
  }
  const link = usadas.find((l) => l.link)?.link ?? null;
  const cada = orgaos.map((o) => `${o.orgao} (${[o.esfera, [o.resolucao, o.ano ? `de ${o.ano}` : null].filter(Boolean).join(", ")].filter(Boolean).join("; ")})`);
  const lista = cada.length > 1 ? `${cada.slice(0, -1).join(", pelo ")} e pelo ${cada.at(-1)}` : cada[0];
  const texto = tombado
    ? (lista ? `O prédio é tombado pelo ${lista}.` : "O prédio é tombado.")
    : (lista ? `O prédio tem processo de tombamento aberto no ${lista.replace(/ e pelo /g, " e no ").replace(/, pelo /g, ", no ")}.` : "O prédio tem processo de tombamento aberto.");
  return { situacao: tombado ? ("tombado" as const) : ("em processo de tombamento" as const), orgaos, link, fonte: referencia, texto };
}

export type Tombamento = NonNullable<ReturnType<typeof heritage>>;
