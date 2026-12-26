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

/** Uma linha de m2_tombamentos_predio com o prédio, para a lista do bairro (8.36). */
export type TombamentoBairroLinha = TombamentoLinha & { predio_id: string; endereco: string };

/**
 * Campo `tombados` da m2_bairro (regra 11.33; épico 8.36): um item por prédio do bairro com registro na carga
 * ativa, com o nome (conferido, ou de 2+ anúncios que concordam), a situação, os órgãos, o link e as vendas da
 * janela da consulta. Ordem: tombados antes dos em processo, depois mais vendas na janela, depois o endereço.
 * Recebe: as linhas do bairro, a referência da carga e os nomes e vendas por prédio. Devolve: o campo, ou nulo
 * sem linha (a resposta nunca diz que o bairro não tem prédio tombado: a camada pode não ter todos os bens).
 */
export function heritageByBuilding(
  linhas: readonly TombamentoBairroLinha[], referencia: string | null,
  { nomes, vendas }: { nomes: ReadonlyMap<string, string>; vendas: ReadonlyMap<string, { vendas: number; ultima_venda: string | null }> },
) {
  const porPredio = new Map<string, TombamentoBairroLinha[]>();
  for (const l of linhas) porPredio.set(l.predio_id, [...(porPredio.get(l.predio_id) ?? []), l]);
  const predios = [...porPredio.entries()].map(([predio_id, ls]) => {
    const t = heritage(ls, referencia)!;
    const v = vendas.get(predio_id);
    return { predio_id, nome: nomes.get(predio_id) ?? null, endereco: ls[0]?.endereco ?? "", situacao: t.situacao, orgaos: t.orgaos, link: t.link, vendas: v?.vendas ?? 0, ultima_venda: v?.ultima_venda ?? null };
  });
  if (!predios.length) return null;
  predios.sort((a, b) => Number(b.situacao === "tombado") - Number(a.situacao === "tombado") || b.vendas - a.vendas || a.endereco.localeCompare(b.endereco, "pt-BR"));
  return {
    fonte: referencia,
    aviso: "Prédios da base com registro na camada de bens tombados do GeoSampa. Um prédio fora da lista pode ser tombado mesmo assim: a camada pode não ter todos os bens. \"vendas\" são as registradas no ITBI na janela da consulta.",
    predios,
  };
}

export type TombadosBairro = NonNullable<ReturnType<typeof heritageByBuilding>>;
