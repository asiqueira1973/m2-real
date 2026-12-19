/**
 * Leitura das fontes da vizinhança do prédio (regra 11.27; épico 8.23), em fluxo:
 *   - Censo Escolar do INEP (`microdados_ed_basica_<ano>.csv`, ";", ISO-8859-1, com cabeçalho): lido pelo
 *     nome da coluna, como o Censo do IBGE;
 *   - Estabelecimentos do CNPJ da Receita (10 arquivos, ~18 GB descompactados, ";", aspas, ISO-8859-1,
 *     SEM cabeçalho): lido pela posição documentada no layout da Receita, com um pré-filtro barato por
 *     município antes de quebrar a linha.
 *   - Empresas do CNPJ da Receita (10 arquivos, mesmo formato, sem cabeçalho; épico 8.25): só a natureza
 *     jurídica, para saber se a firma é de uma pessoa só (MEI, empresário individual, EIRELI).
 * Só as colunas da allowlist saem daqui (princípio 4): do CNPJ, o grupo, o endereço e o nome fantasia
 * (8.25); o CNPJ básico só serve, em memória, para cruzar com a natureza jurídica e nunca é gravado.
 * Razão social e contatos nunca saem da linha.
 */
import { createInterface } from "node:readline";
import type { Readable } from "node:stream";
import yauzl from "yauzl";
import {
  CENSO_MUNICIPIO_SP, RECEITA_MUNICIPIO_SP, RECEITA_NATUREZAS_SEM_NOME, RECEITA_SITUACAO_ATIVA, VIZINHANCA_CNAES, VIZINHANCA_COMPLEMENTO_APARTAMENTO,
} from "../config/regras.js";
import { csv } from "../censo/leitor.js";
import { normalizeAddress } from "../shared/endereco.js";

/** Rede da escola (enum m2_rede_escola), pelo TP_DEPENDENCIA do INEP. */
export type RedeEscola = "federal" | "estadual" | "municipal" | "particular";

/** Grupo do comércio (enum m2_grupo_comercio), pelo CNAE principal (regra 11.27, passo 3). */
export type GrupoComercio = keyof typeof VIZINHANCA_CNAES;

/** Endereço comum às duas fontes, no formato que a localização da 11.26 usa. */
export interface EnderecoFonte {
  cep: string;
  numero: number | null;
  logradouro: string;
}

/** Escola do INEP já reduzida ao que m2_escolas guarda (mais o endereço para localizar). */
export interface EscolaInep extends EnderecoFonte {
  co_entidade: number;
  nome: string;
  rede: RedeEscola;
  infantil: boolean;
  fundamental: boolean;
  medio: boolean;
}

/**
 * Estabelecimento da Receita reduzido ao grupo, ao endereço e ao nome fantasia (8.25). O CNPJ básico fica
 * só em memória, para cruzar com a natureza jurídica (readCompanies), e nunca é gravado.
 */
export interface ComercioReceita extends EnderecoFonte {
  grupo: GrupoComercio;
  cnpj_basico: string;
  nome_fantasia: string | null;
}

/** Colunas do Censo Escolar usadas (dicionário dos microdados, 2024). */
export const COLUNAS_INEP = [
  "CO_MUNICIPIO", "CO_ENTIDADE", "NO_ENTIDADE", "TP_DEPENDENCIA", "TP_SITUACAO_FUNCIONAMENTO", "IN_REGULAR",
  "IN_INF", "IN_FUND", "IN_MED", "DS_ENDERECO", "NU_ENDERECO", "DS_COMPLEMENTO", "CO_CEP",
] as const;

const REDES: Readonly<Record<string, RedeEscola>> = { "1": "federal", "2": "estadual", "3": "municipal", "4": "particular" };

/**
 * Tipos de logradouro que o INEP às vezes põe no complemento ("RUA", "AVENIDA"), com o nome sem o tipo em
 * DS_ENDERECO. Sem um deles, o logradouro fica só com o nome e a localização cai no CEP.
 */
const TIPOS_LOGRADOURO = new Set(["RUA", "AVENIDA", "ALAMEDA", "PRACA", "TRAVESSA", "ESTRADA", "LARGO", "VIELA", "VIA", "RODOVIA", "PASSAGEM"]);

/** Número do endereço; "S/N", vazio, zero ou texto viram nulo. */
function addressNumber(v: string | undefined): number | null {
  const t = (v ?? "").trim();
  return /^\d+$/.test(t) && Number(t) > 0 ? Number(t) : null;
}

/** CEP com 8 dígitos (o INEP e a Receita às vezes perdem o zero à esquerda). */
function cep8(v: string | undefined): string {
  const d = (v ?? "").replace(/\D/g, "");
  return d ? d.padStart(8, "0") : "";
}

/**
 * Lê o Censo Escolar e entrega as escolas de educação básica da cidade de São Paulo, em atividade e de
 * ensino regular (regra 11.27, passo 2). Recebe: o fluxo do CSV e a função chamada por escola.
 * Devolve: quantas escolas passaram no filtro. Lança erro se faltar coluna (o INEP mudou o layout).
 */
export async function readSchools(input: Readable, porEscola: (e: EscolaInep) => void): Promise<number> {
  let lidas = 0;
  for await (const rec of csv(input, COLUNAS_INEP, "Censo Escolar")) {
    if (rec.CO_MUNICIPIO !== CENSO_MUNICIPIO_SP || rec.TP_SITUACAO_FUNCIONAMENTO !== "1" || rec.IN_REGULAR !== "1") continue;
    const rede = REDES[rec.TP_DEPENDENCIA ?? ""];
    const co = Number(rec.CO_ENTIDADE);
    if (!rede || !Number.isInteger(co)) continue;
    lidas++;
    const tipo = normalizeAddress(rec.DS_COMPLEMENTO);
    porEscola({
      co_entidade: co,
      nome: (rec.NO_ENTIDADE ?? "").replace(/\s+/g, " ").trim(),
      rede,
      infantil: rec.IN_INF === "1",
      fundamental: rec.IN_FUND === "1",
      medio: rec.IN_MED === "1",
      cep: cep8(rec.CO_CEP),
      numero: addressNumber(rec.NU_ENDERECO),
      logradouro: normalizeAddress(TIPOS_LOGRADOURO.has(tipo) ? `${tipo} ${rec.DS_ENDERECO ?? ""}` : rec.DS_ENDERECO),
    });
  }
  return lidas;
}

/**
 * Posições usadas no arquivo de Estabelecimentos (layout dos dados abertos do CNPJ, 30 colunas, base 0).
 * Só estas são lidas; as demais (razão social, que fica no arquivo de Empresas, e contatos) nunca saem da linha.
 */
export const POSICOES_RECEITA = {
  cnpj_basico: 0,
  nome_fantasia: 4,
  situacao: 5,
  cnae_principal: 11,
  tipo_logradouro: 13,
  logradouro: 14,
  numero: 15,
  complemento: 16,
  cep: 18,
  municipio: 20,
} as const;

/** Colunas por linha no layout da Receita. */
const COLUNAS_RECEITA = 30;

/** CNAE → grupo (regra 11.27, passo 3). */
const GRUPO_POR_CNAE: ReadonlyMap<string, GrupoComercio> = new Map(
  (Object.entries(VIZINHANCA_CNAES) as [GrupoComercio, readonly string[]][]).flatMap(([g, cnaes]) => cnaes.map((c) => [c, g] as const)),
);

/** Contagens da leitura dos Estabelecimentos, para o resumo da carga. */
export interface LeituraReceita {
  linhas: number;
  ativas_nos_grupos: number;
  apartamento: number;
  ilegiveis: number;
}

/**
 * Quebra uma linha da Receita ("a";"b";...) nos campos. Recebe: a linha. Devolve: os campos, ou nulo se a
 * linha não tiver as 30 colunas (aspas dentro de um campo); essa linha conta como ilegível.
 */
export function splitReceitaLine(linha: string): string[] | null {
  const t = linha.endsWith("\r") ? linha.slice(0, -1) : linha;
  if (!t.startsWith('"') || !t.endsWith('"')) return null;
  const campos = t.slice(1, -1).split('";"');
  return campos.length === COLUNAS_RECEITA ? campos : null;
}

/**
 * Nome fantasia como a Receita publica, só com os espaços arrumados (regra 11.27, passo 4; épico 8.25).
 * Recebe: o campo. Devolve: o nome, ou nulo se vier vazio, sem letra ou com uma sequência de 11 dígitos ou
 * mais, ignorando pontos, traços, barras e espaços (CPF ou CNPJ colado no nome: dado de pessoa, princípio 4).
 */
/** 11 dígitos seguidos: tamanho do CPF (o CNPJ tem 14). É tamanho de documento, não limiar de regra. */
const DIGITOS_DE_DOCUMENTO = /\d{11,}/;

export function tradeName(v: string | undefined): string | null {
  const t = (v ?? "").replace(/\s+/g, " ").trim();
  if (!/\p{L}/u.test(t) || DIGITOS_DE_DOCUMENTO.test(t.replace(/[.\-/ ]/g, ""))) return null;
  return t;
}

/**
 * Classifica uma linha dos Estabelecimentos (regra 11.27, passo 3). Recebe: os campos. Devolve: o
 * comércio, "apartamento" (fora pela regra), ou nulo (outro município, inativa ou fora dos grupos).
 */
export function classifyEstablishment(c: readonly string[]): ComercioReceita | "apartamento" | null {
  if (c[POSICOES_RECEITA.municipio] !== RECEITA_MUNICIPIO_SP || c[POSICOES_RECEITA.situacao] !== RECEITA_SITUACAO_ATIVA) return null;
  const grupo = GRUPO_POR_CNAE.get(c[POSICOES_RECEITA.cnae_principal] ?? "");
  if (!grupo) return null;
  // Quem cozinha ou vende de casa (apartamento no complemento) não é comércio de rua.
  if (VIZINHANCA_COMPLEMENTO_APARTAMENTO.test(normalizeAddress(c[POSICOES_RECEITA.complemento]))) return "apartamento";
  return {
    grupo,
    cnpj_basico: c[POSICOES_RECEITA.cnpj_basico] ?? "",
    nome_fantasia: tradeName(c[POSICOES_RECEITA.nome_fantasia]),
    cep: cep8(c[POSICOES_RECEITA.cep]),
    numero: addressNumber(c[POSICOES_RECEITA.numero]),
    logradouro: normalizeAddress(`${c[POSICOES_RECEITA.tipo_logradouro] ?? ""} ${c[POSICOES_RECEITA.logradouro] ?? ""}`),
  };
}

/**
 * Lê um arquivo de Estabelecimentos e entrega o comércio ativo da cidade nos cinco grupos.
 * Recebe: o fluxo (texto ISO-8859-1), a função chamada por estabelecimento e as contagens a somar.
 */
export async function readEstablishments(input: Readable, porComercio: (c: ComercioReceita) => void, conta: LeituraReceita): Promise<void> {
  input.setEncoding("latin1");
  const marca = `";"${RECEITA_MUNICIPIO_SP}";"`;
  for await (const linha of createInterface({ input, crlfDelay: Infinity })) {
    conta.linhas++;
    // Pré-filtro: ~94% das linhas são de outros municípios; só as que têm o código de SP são quebradas.
    if (!linha.includes(marca)) continue;
    const campos = splitReceitaLine(linha);
    if (!campos) {
      conta.ilegiveis++;
      continue;
    }
    const r = classifyEstablishment(campos);
    if (r === "apartamento") conta.apartamento++;
    else if (r) {
      conta.ativas_nos_grupos++;
      porComercio(r);
    }
  }
}

/** Contagens da leitura das Empresas (8.25), para o resumo da carga. */
export interface LeituraEmpresas {
  linhas: number;
  achadas: number;
  ilegiveis: number;
}

/**
 * Lê um arquivo de Empresas da Receita (layout dos dados abertos: cnpj_basico, razão social, natureza
 * jurídica, qualificação, capital, porte, ente federativo) e marca quais dos CNPJs procurados são de firma
 * de uma pessoa só (regra 11.27, passo 4; épico 8.25). A razão social nunca sai da linha: a natureza é lida
 * contando do fim, porque só a razão social pode trazer aspas e ";".
 * Recebe: o fluxo (ISO-8859-1), os CNPJs básicos procurados (os do comércio), o conjunto onde marcar os de
 * pessoa e o conjunto dos achados, e as contagens a somar.
 */
export async function readCompanies(input: Readable, procurados: ReadonlySet<string>, dePessoa: Set<string>, achados: Set<string>, conta: LeituraEmpresas): Promise<void> {
  input.setEncoding("latin1");
  for await (const linha of createInterface({ input, crlfDelay: Infinity })) {
    conta.linhas++;
    // Pré-filtro: o CNPJ básico são os 8 dígitos depois da primeira aspa.
    const cnpj = linha.slice(1, 9);
    if (!procurados.has(cnpj)) continue;
    const t = linha.endsWith("\r") ? linha.slice(0, -1) : linha;
    const campos = t.startsWith('"') && t.endsWith('"') ? t.slice(1, -1).split('";"') : [];
    if (campos.length < COLUNAS_EMPRESAS || campos[0] !== cnpj) {
      conta.ilegiveis++;
      continue;
    }
    // A natureza tem 4 dígitos; outra coisa nesta posição quer dizer layout novo: fica ilegível (sem nome),
    // nunca "não é de pessoa".
    const natureza = campos[campos.length - (COLUNAS_EMPRESAS - POSICAO_NATUREZA)]!;
    if (!/^\d{4}$/.test(natureza)) {
      conta.ilegiveis++;
      continue;
    }
    conta.achadas++;
    achados.add(cnpj);
    if (RECEITA_NATUREZAS_SEM_NOME.includes(natureza)) dePessoa.add(cnpj);
  }
}

/** Colunas por linha no arquivo de Empresas e a posição da natureza jurídica (base 0). */
const COLUNAS_EMPRESAS = 7;
const POSICAO_NATUREZA = 2;

/**
 * Abre como fluxo a primeira entrada de um .zip que satisfaz o filtro (os zips da Receita têm uma entrada
 * sem extensão; o do INEP tem vários CSVs). Recebe: caminho e filtro do nome. Devolve: o fluxo.
 * Lança erro se nenhuma entrada servir.
 */
export function openZipEntry(caminho: string, filtro: (nome: string) => boolean): Promise<Readable> {
  return new Promise((resolve, reject) => {
    yauzl.open(caminho, { lazyEntries: true }, (err, zip) => {
      if (err || !zip) return reject(err ?? new Error(`${caminho}: zip ilegível.`));
      zip.on("entry", (entry: yauzl.Entry) => {
        if (entry.fileName.endsWith("/") || !filtro(entry.fileName)) return zip.readEntry();
        zip.openReadStream(entry, (e, stream) => (e || !stream ? reject(e) : resolve(stream)));
      });
      zip.on("end", () => reject(new Error(`${caminho}: nenhuma entrada do zip serve.`)));
      zip.readEntry();
    });
  });
}
