/**
 * Carga da vizinhança do prédio (regra 11.27; épico 8.23): `npm run ingestao -- vizinhanca <pasta> <AAAA-MM>`.
 * Lê da pasta o Censo Escolar do INEP, os 10 arquivos de Estabelecimentos e os 10 de Empresas do CNPJ da
 * Receita (do mês AAAA-MM; as Empresas dão a natureza jurídica, que decide se o nome fantasia é gravado,
 * épico 8.25) e o CNEFE 2022 de São Paulo; localiza cada escola e cada empresa pelo CNEFE com a ordem da
 * regra 11.26 e grava m2_escolas e m2_comercios numa carga nova, que só vira a ativa quando está
 * completa (m2_ativar_carga_vizinhanca). Quem consulta nunca vê carga pela metade. Roda todo mês
 * (workflow ingestao-vizinhanca, decisão do usuário de 17/12/2026); como o Censo, não é rotina da 4.4.
 */
import { randomUUID } from "node:crypto";
import { createReadStream, readdirSync } from "node:fs";
import { join } from "node:path";
import type { Readable } from "node:stream";
import type { M2Client } from "@m2-real/db";
import { ARQUIVOS_CENSO } from "../censo/rotina.js";
import { readCnefe } from "../censo/leitor.js";
import { linkBuilding, newCnefeIndex, type LigacaoCenso, type MetodoCenso } from "../censo/ligacao.js";
import { openZippedCsv } from "../iptu/leitor.js";
import { withRetry } from "../shared/retry.js";
import { RECEITA_EMPRESAS_ACHADAS_MIN, VIZINHANCA_CNAES } from "../config/regras.js";
import {
  openZipEntry, readCompanies, readEstablishments, readSchools,
  type ComercioReceita, type EnderecoFonte, type EscolaInep, type GrupoComercio, type LeituraEmpresas, type LeituraReceita,
} from "./leitor.js";

/** Linhas por chamada ao banco: abaixo do max_rows de 1.000 do PostgREST e do limite de 8 s (limite técnico). */
const LOTE = 500;

/** Linhas apagadas por chamada na limpeza das cargas velhas (limite técnico, abaixo dos 8 s do PostgREST). */
const LOTE_APAGAR = 5_000;

/** Arquivos de Estabelecimentos (e de Empresas) que a Receita publica por mês (Estabelecimentos0 a 9, Empresas0 a 9). */
export const ARQUIVOS_RECEITA = 10;

/** Como achar cada arquivo na pasta. */
export const ARQUIVOS_VIZINHANCA = {
  inep: /(microdados_censo_escolar_(\d{4}).*\.zip|microdados_ed_basica_(\d{4})\.csv)$/i,
  estabelecimentos: /^Estabelecimentos(\d)\.zip$/i,
  empresas: /^Empresas(\d)\.zip$/i,
  cnefe: ARQUIVOS_CENSO.cnefe,
} as const;

/** Arquivos achados na pasta. */
export interface ArquivosVizinhanca {
  inep: string;
  ano_inep: number;
  estabelecimentos: string[];
  empresas: string[];
  cnefe: string;
}

/**
 * Acha os arquivos na pasta: o Censo Escolar mais recente, os Estabelecimentos, as Empresas e o CNEFE.
 * Recebe: nomes da pasta e quantos arquivos da Receita são exigidos de cada tipo (os 10; um Estabelecimentos
 * a menos apagaria comércio de verdade, uma Empresas a menos deixaria firma de pessoa sem a natureza). Devolve: os nomes. Lança erro com o que faltou.
 */
export function findNeighborhoodFiles(nomes: readonly string[], exigidos = ARQUIVOS_RECEITA): ArquivosVizinhanca {
  const inep = nomes
    .map((n) => ({ n, m: ARQUIVOS_VIZINHANCA.inep.exec(n) }))
    .filter((x) => x.m)
    .map((x) => ({ n: x.n, ano: Number(x.m![2] ?? x.m![3]), csv: x.n.toLowerCase().endsWith(".csv") }))
    .sort((a, b) => b.ano - a.ano || Number(b.csv) - Number(a.csv))[0];
  const estabelecimentos = nomes.filter((n) => ARQUIVOS_VIZINHANCA.estabelecimentos.test(n)).sort();
  const empresas = nomes.filter((n) => ARQUIVOS_VIZINHANCA.empresas.test(n)).sort();
  const cnefe = nomes.filter((n) => ARQUIVOS_VIZINHANCA.cnefe.test(n)).sort((a, b) => Number(a.toLowerCase().endsWith(".zip")) - Number(b.toLowerCase().endsWith(".zip")))[0];
  const faltam: string[] = [];
  if (!inep) faltam.push("Censo Escolar do INEP (microdados_censo_escolar_<ano>.zip)");
  if (estabelecimentos.length < exigidos) faltam.push(`Estabelecimentos da Receita (achados ${estabelecimentos.length} de ${exigidos})`);
  if (empresas.length < exigidos) faltam.push(`Empresas da Receita (achadas ${empresas.length} de ${exigidos})`);
  if (!cnefe) faltam.push("CNEFE de São Paulo (3550308_SAO_PAULO)");
  if (faltam.length) throw new Error(`Faltam arquivos da vizinhança na pasta: ${faltam.join("; ")}. Veja DOCUMENTACAO-TECNICA.md (comando vizinhanca).`);
  return { inep: inep!.n, ano_inep: inep!.ano, estabelecimentos, empresas, cnefe: cnefe! };
}

/** Abre o CSV do Censo Escolar, solto ou dentro do zip do INEP. */
function openInep(caminho: string): Promise<Readable> | Readable {
  return caminho.toLowerCase().endsWith(".zip")
    ? openZipEntry(caminho, (n) => /microdados_ed_basica_\d{4}\.csv$/i.test(n))
    : createReadStream(caminho);
}

/** Contagem por método de localização (regra 11.27, passo 1); a não localizada fica fora da carga. */
export type PorMetodo = Record<MetodoCenso | "nao_localizado", number>;

/** Conta as localizações por método. */
export function countLocated(ligacoes: readonly LigacaoCenso[]): PorMetodo {
  const r: PorMetodo = { endereco: 0, numero_vizinho: 0, logradouro: 0, cep: 0, nao_localizado: 0 };
  for (const l of ligacoes) r[l.censo_metodo ?? "nao_localizado"]++;
  return r;
}

/**
 * Localiza endereços pelo CNEFE com a ordem da regra 11.26 (endereço, número vizinho, logradouro, CEP),
 * numa passada só pelo arquivo. Recebe: os endereços e o fluxo do CNEFE. Devolve: uma ligação por
 * endereço, na mesma ordem (setor e método nulos quando não achou).
 */
export async function locate(enderecos: readonly EnderecoFonte[], cnefe: Readable): Promise<LigacaoCenso[]> {
  const itens = enderecos.map((e, i) => ({ id: String(i), cep: e.cep, numero: e.numero, numeros_imovel: [] as number[], logradouro: e.logradouro }));
  const { indice, adicionar } = newCnefeIndex(itens);
  await readCnefe(cnefe, adicionar);
  return itens.map((p) => linkBuilding(p, indice));
}

/**
 * Nome gravado do estabelecimento (regra 11.27, passo 4; épico 8.25): o nome fantasia, só se a natureza
 * jurídica da empresa foi achada nas Empresas e não é de firma de uma pessoa só (MEI, empresário individual,
 * EIRELI). Na dúvida (natureza não achada), sem nome. Recebe: o estabelecimento e os dois conjuntos da
 * leitura das Empresas. Devolve: o nome ou nulo.
 */
export function commerceName(c: Pick<ComercioReceita, "cnpj_basico" | "nome_fantasia">, dePessoa: ReadonlySet<string>, achados: ReadonlySet<string>): string | null {
  if (!c.nome_fantasia || !achados.has(c.cnpj_basico) || dePessoa.has(c.cnpj_basico)) return null;
  return c.nome_fantasia;
}

/**
 * Situação do nome no resumo da carga (regra 11.27, passo 4; épico 8.25). Recebe: o estabelecimento e os
 * dois conjuntos da leitura das Empresas. Devolve: com_nome, de_pessoa (firma de uma pessoa só),
 * sem_empresa (natureza não achada ou ilegível) ou sem_nome (sem nome fantasia aproveitável).
 */
export function nameStatus(c: Pick<ComercioReceita, "cnpj_basico" | "nome_fantasia">, dePessoa: ReadonlySet<string>, achados: ReadonlySet<string>): "com_nome" | "de_pessoa" | "sem_empresa" | "sem_nome" {
  if (commerceName(c, dePessoa, achados)) return "com_nome";
  if (!achados.has(c.cnpj_basico)) return "sem_empresa";
  if (dePessoa.has(c.cnpj_basico)) return "de_pessoa";
  return "sem_nome";
}

/**
 * Confere a leitura das Empresas (regra 11.27, passo 4; RECEITA_EMPRESAS_ACHADAS_MIN). Recebe: quantos CNPJs
 * do comércio eram procurados e as contagens da leitura. Lança erro se a fração achada com natureza legível
 * ficar abaixo do mínimo (layout mudou ou faltou arquivo), antes de gravar qualquer coisa.
 */
export function checkCompaniesRead(procurados: number, leitura: LeituraEmpresas): void {
  if (procurados === 0) return;
  const fracao = leitura.achadas / procurados;
  if (fracao < RECEITA_EMPRESAS_ACHADAS_MIN) {
    throw new Error(`Empresas da Receita: só ${leitura.achadas} de ${procurados} CNPJs do comércio achados com natureza jurídica legível (${leitura.ilegiveis} linhas ilegíveis). O layout mudou ou faltou arquivo.`);
  }
}

type Fonte = "escolas" | "comercios";

/** Apaga, em lotes, as linhas que não são da carga ativa (a anterior e restos de carga que falhou). */
async function deleteInactive(db: M2Client, fonte: Fonte): Promise<number> {
  let total = 0;
  for (;;) {
    const apagadas = await withRetry(() => db.rpc("m2_apagar_cargas_inativas", { p_fonte: fonte, p_limite: LOTE_APAGAR }), `Falha ao apagar a carga velha de ${fonte} (11.27)`);
    total += apagadas ?? 0;
    if (!apagadas) return total;
  }
}

/**
 * Grava uma carga nova e a ativa (regra 11.27): limpa restos, insere tudo com um id de carga novo, troca a
 * carga ativa e apaga a anterior. Recebe: fonte, linhas e a referência mostrada na resposta.
 * Devolve: quantas linhas ficaram na carga ativa.
 */
async function load(db: M2Client, fonte: Fonte, linhas: readonly Record<string, unknown>[], referencia: string): Promise<number> {
  await deleteInactive(db, fonte);
  const carga = randomUUID();
  for (let i = 0; i < linhas.length; i += LOTE) {
    const lote = linhas.slice(i, i + LOTE).map((l) => ({ ...l, carga }));
    await withRetry(() => db.from(fonte === "escolas" ? "m2_escolas" : "m2_comercios").insert(lote as never), `Falha ao gravar ${fonte} (11.27)`);
  }
  const ativas = await withRetry(
    () => db.rpc("m2_ativar_carga_vizinhanca", { p_fonte: fonte, p_carga: carga, p_referencia: referencia }),
    `Falha ao ativar a carga de ${fonte} (11.27)`,
  );
  await deleteInactive(db, fonte);
  return ativas;
}

export interface ResumoVizinhanca {
  escolas: { referencia: string; lidas: number; gravadas: number; por_metodo: PorMetodo; por_rede: Record<string, number> };
  comercio: {
    referencia: string; arquivos: number; leitura: LeituraReceita; empresas: LeituraEmpresas; gravados: number; por_metodo: PorMetodo; por_grupo: Record<GrupoComercio, number>;
    /** 8.25: gravados com nome fantasia; sem nome porque a firma é de uma pessoa só; sem nome fantasia na Receita (ou sem a natureza achada). */
    nomes: { com_nome: number; de_pessoa: number; sem_empresa: number; sem_nome: number };
  };
}

/** "2026-12" → "CNPJ da Receita, dez/2026" (referência mostrada na resposta, regra 11.27, passo 6). */
export function receitaReference(mes: string): string {
  const [ano, m] = mes.split("-").map(Number);
  const nome = new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(ano!, m! - 1, 1))).replace(".", "");
  return `CNPJ da Receita Federal, ${nome}/${ano}`;
}

/**
 * Executa a carga. Recebe: cliente service role, a pasta, o mês do arquivo da Receita (AAAA-MM) e, só
 * para conferência local, quantos Estabelecimentos exigir. Devolve: o resumo.
 * Lança erro se faltar arquivo ou coluna, ou se o banco recusar a gravação.
 */
export async function runNeighborhood(db: M2Client, pasta: string, mesReceita: string, exigidos = ARQUIVOS_RECEITA): Promise<ResumoVizinhanca> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mesReceita)) throw new Error(`Mês da Receita inválido: "${mesReceita}" (use AAAA-MM).`);
  const arq = findNeighborhoodFiles(readdirSync(pasta), exigidos);
  const caminho = (n: string) => join(pasta, n);

  const escolas = new Map<number, EscolaInep>();
  const lidas = await readSchools(await openInep(caminho(arq.inep)), (e) => escolas.set(e.co_entidade, e));

  const comercios: ComercioReceita[] = [];
  const leitura: LeituraReceita = { linhas: 0, ativas_nos_grupos: 0, apartamento: 0, ilegiveis: 0 };
  for (const n of arq.estabelecimentos) {
    await readEstablishments(await openZipEntry(caminho(n), () => true), (c) => comercios.push(c), leitura);
  }

  // 11.27, passo 4 (8.25): natureza jurídica de cada CNPJ do comércio, para não gravar nome de firma de pessoa.
  const procurados = new Set(comercios.map((c) => c.cnpj_basico));
  const dePessoa = new Set<string>();
  const achados = new Set<string>();
  const leituraEmpresas: LeituraEmpresas = { linhas: 0, achadas: 0, ilegiveis: 0 };
  for (const n of arq.empresas) {
    await readCompanies(await openZipEntry(caminho(n), () => true), procurados, dePessoa, achados, leituraEmpresas);
  }
  checkCompaniesRead(procurados.size, leituraEmpresas);
  const nomes = { com_nome: 0, de_pessoa: 0, sem_empresa: 0, sem_nome: 0 };

  const listaEscolas = [...escolas.values()];
  const cnefe = caminho(arq.cnefe);
  const ligacoes = await locate([...listaEscolas, ...comercios], cnefe.toLowerCase().endsWith(".zip") ? await openZippedCsv(cnefe) : createReadStream(cnefe));
  const ligEscolas = ligacoes.slice(0, listaEscolas.length);
  const ligComercios = ligacoes.slice(listaEscolas.length);

  const linhasEscolas = listaEscolas.flatMap((e, i) => {
    const l = ligEscolas[i]!;
    return l.censo_metodo ? [{ co_entidade: e.co_entidade, nome: e.nome, rede: e.rede, infantil: e.infantil, fundamental: e.fundamental, medio: e.medio, latitude: l.latitude, longitude: l.longitude, metodo: l.censo_metodo }] : [];
  });
  const linhasComercios = comercios.flatMap((c, i) => {
    const l = ligComercios[i]!;
    if (!l.censo_metodo) return [];
    const nome = commerceName(c, dePessoa, achados);
    nomes[nameStatus(c, dePessoa, achados)]++;
    // O CNPJ básico não vai para o banco (princípio 4): só grupo, nome e posição.
    return [{ grupo: c.grupo, nome, latitude: l.latitude, longitude: l.longitude, metodo: l.censo_metodo }];
  });

  const refEscolas = `Censo Escolar ${arq.ano_inep} (INEP)`;
  const refComercio = receitaReference(mesReceita);
  const gravadas = await load(db, "escolas", linhasEscolas, refEscolas);
  const gravados = await load(db, "comercios", linhasComercios, refComercio);

  const por_rede: Record<string, number> = {};
  for (const e of linhasEscolas) por_rede[e.rede] = (por_rede[e.rede] ?? 0) + 1;
  // Todos os grupos da regra 11.27, mesmo os que vierem com zero (8.31: a lista cresceu).
  const por_grupo = Object.fromEntries(Object.keys(VIZINHANCA_CNAES).map((g) => [g, 0])) as Record<GrupoComercio, number>;
  for (const c of linhasComercios) por_grupo[c.grupo]++;

  return {
    escolas: { referencia: refEscolas, lidas, gravadas, por_metodo: countLocated(ligEscolas), por_rede },
    comercio: { referencia: refComercio, arquivos: arq.estabelecimentos.length, leitura, empresas: leituraEmpresas, gravados, por_metodo: countLocated(ligComercios), por_grupo, nomes },
  };
}
