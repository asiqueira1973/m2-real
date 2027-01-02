/**
 * Calculadora de venda (regra 11.34; épico 8.38). SÓ SERVIDOR (credencial de serviço). A pessoa diz a rua ou o
 * bairro e o tamanho e vê o preço provável numa tela dentro da conversa; se souber o prédio e o apartamento, a conta
 * fica mais específica. Com prédio, a conta é a da avaliar_apartamento (11.25); sem ele, a mesma conta sobre as vendas
 * da rua ou do bairro. Aqui ficam também a busca do lugar, a validação, a cota do mês e o recorte que a tela mostra.
 */
import type { M2Client } from "@m2-real/db";
import {
  AVALIACAO_MESES, AVALIACAO_MIN_VENDAS_BAIRRO, CALCULADORA_AREA_MAX, CALCULADORA_AREA_MIN, CALCULADORA_FRACAO_PREDIO_DOMINANTE, CALCULADORA_VENDAS_LISTADAS, CALCULO_POR_MES_BASICO, CALCULO_POR_MES_PRO,
  MCP_COMPARAVEIS_FAIXA_AREA, MCP_ENDERECO_MAX, MCP_ENDERECO_MIN, PREMIUM_PRECO_MENSAL,
} from "@m2-real/ingestao/regras";
import { BAIRROS_COBERTOS } from "@m2-real/ingestao/bairros";
import { z } from "zod";
import { area, COPY_CALCULADORA, type Abertura, type Cota, type Local, type Lugar, type Opcao, type PlantaCalculadora, type RespostaBusca, type RespostaCalculo, type Resultado, type VendaCalculadora } from "@/lib/calculadora";
import type { ErroDeCampo } from "@/lib/formularios";
import { premiumAberto } from "@/server/assinatura/asaas";
import { siteOrigin } from "@/server/oauth/server";
import { appraise, entersMedian, ipcaReference, titleCase, whatsappSummary, withInflation, type Nivel } from "./avaliacao";
import type { ContextoMcp } from "./contexto";
import { appraisalBuilding, areaSales, ipcaSeries, searchBuilding, searchStreet, streetBuildings } from "./dados";
import { appraiseForCalculator, MENSAGENS_MCP } from "./ferramentas";
import { dinheiro, opcional } from "./relatorio";
import { withSealLabels } from "./rotulos";

/** Erro que vira mensagem para a pessoa (sem detalhe interno). `campo` marca o campo na tela. */
export class ErroCalculadora extends Error {
  constructor(mensagem: string, readonly campo: string | null = null) {
    super(mensagem);
  }
}

/** Seção 15: textos da calculadora no MCP. */
export const MENSAGENS_CALCULADORA = {
  predioNaoEncontrado: "Prédio não encontrado. Digite o endereço de novo.",
  ruaNaoAchada: "Não achamos esta rua nos bairros cobertos. Confira o nome, ou deixe a rua em branco e escolha o bairro.",
  ruaForaDoBairro: (bairro: string) => `Não achamos esta rua em ${bairro}. Confira o nome, ou deixe a rua em branco para calcular pelo bairro.`,
  numeroNaoAchado: (rua: string) => `Não achamos um prédio com esse número. A conta vai usar as vendas da ${rua}.`,
  poucasNaRua: "A rua tem poucas vendas registradas desse tamanho, então a conta usou o bairro todo.",
  pedeArea: "Escreva a área do apartamento em m².",
  semVendas: "Ainda não há vendas registradas suficientes para estimar o preço deste apartamento. Este cálculo não contou.",
  semArea: "Ainda não temos a área privativa deste prédio. Escreva a área do apartamento.",
  unidadeNaoAchada: (unidade: string, m2: number) => `Não achamos o apartamento ${unidade} no cadastro do IPTU. A conta usou ${area(m2)}.`,
  plantaMaisComum: (m2: number) => `Sem o número nem o tamanho do apartamento, a conta usou a planta mais comum do prédio, de ${area(m2)}.`,
  // 11.30: no ChatGPT, só diz quando a cota volta.
  cotaEsgotada: (limite: number, semVenda: boolean, aberto = premiumAberto()) => {
    const base = `Você já fez os ${limite} cálculos deste mês na calculadora. A cota volta no dia 1º.`;
    // Quem já está no limite do Premium não recebe a oferta do próprio plano.
    if (semVenda || !aberto || limite >= CALCULO_POR_MES_PRO) return base;
    return `${base} Com o Premium (R$ ${PREMIUM_PRECO_MENSAL} por mês no cartão) são ${CALCULO_POR_MES_PRO} por mês: ${siteOrigin()}/premium.`;
  },
  escolha: "Há mais de um lugar com esse nome. Mostre as opções à pessoa e chame de novo com a escolhida. Nada foi contado na cota.",
  bairroNaoCoberto: (bairro: string) => `${bairro} não está entre os bairros cobertos.`,
  aberta: "Calculadora de venda aberta na conversa. A pessoa preenche e vê o resultado na própria tela; até lá, não há preço calculado. Se a tela não aparecer, estimar_venda dá a mesma estimativa em texto.",
} as const;

const MENSAGEM_CAMPO: Record<string, string> = {
  endereco: "Digite a rua, com 3 a 200 caracteres, ou escolha o bairro.",
  bairro: "Escolha um bairro da lista.",
  predio_id: MENSAGENS_CALCULADORA.predioNaoEncontrado,
  planta_id: "Escolha um tamanho da lista.",
  unidade: "Apartamento com até 20 caracteres, ex.: 94.",
  area_privativa: `Área em m², de ${CALCULADORA_AREA_MIN} a ${CALCULADORA_AREA_MAX}, ex.: 72,5.`,
  preco_pedido: "Preço em reais, só números, ex.: 1.500.000.",
};

const semAcento = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim().replace(/[\s-]+/g, "-");
/** Bairro coberto pelo nome ou pelo slug ("Vila Madalena", "vila-madalena"). Recebe: o texto. Devolve: o bairro ou nulo. */
const bairroCoberto = (t: string | undefined) => (t ? BAIRROS_COBERTOS.find((b) => b.slug === semAcento(t) || semAcento(b.nome) === semAcento(t)) ?? null : null);

/** Entrada de abrir_calculadora_venda: o que a pessoa já disse na conversa; o resto ela preenche. */
export const ENTRADA_ABRIR = z.object({
  endereco: z.string().max(MCP_ENDERECO_MAX).optional().describe("Rua, com o número se a pessoa disse, ex.: 'Rua Oscar Freire' ou 'Rua Oscar Freire, 1375'"),
  bairro: z.string().max(60).optional().describe("Bairro, se a pessoa disse, ex.: 'Pinheiros'"),
  predio_id: z.uuid().optional().describe("id devolvido por buscar_predio, se o prédio já é conhecido"),
  unidade: z.string().max(20).optional().describe("Número do apartamento, se a pessoa disse"),
  area_privativa: z.number().positive().optional().describe("Área privativa em m², se a pessoa disse"),
  preco_pedido: z.number().positive().optional().describe("Preço pedido, em reais, se a pessoa disse"),
});

/** Entrada de estimar_venda (a calculadora em texto): o lugar e o tamanho. */
export const ENTRADA_ESTIMAR = z.object({
  endereco: z.string().max(MCP_ENDERECO_MAX).optional().describe("Rua, com o número se a pessoa disse, ex.: 'Rua Oscar Freire'. Sem ela, a conta é do bairro todo"),
  bairro: z.string().max(60).optional().describe("Bairro, ex.: 'Pinheiros'. Obrigatório sem a rua"),
  predio_id: z.uuid().optional().describe("id do prédio escolhido nas opções ou devolvido por buscar_predio"),
  unidade: z.string().max(20).optional().describe("Número do apartamento, se o prédio é conhecido"),
  area_privativa: z.number().positive().optional().describe("Área privativa em m². Obrigatória sem o prédio; pergunte à pessoa, não suponha"),
  preco_pedido: z.number().positive().optional().describe("Preço pedido, em reais, se a pessoa disse"),
});

const campoBairro = z.preprocess(opcional, z.string().refine((b) => bairroCoberto(b) !== null).optional());
const campoRua = z.preprocess(opcional, z.string().max(MCP_ENDERECO_MAX).optional());

/** O que a tela manda na busca: o que foi digitado ou o lugar escolhido (predio_id, ou logradouro e bairro). */
export const CAMPOS_BUSCA = z.object({
  endereco: z.preprocess(opcional, z.string().min(MCP_ENDERECO_MIN).max(MCP_ENDERECO_MAX).optional()).describe("Rua digitada, com ou sem número"),
  bairro: campoBairro.describe("Bairro escolhido"),
  logradouro: campoRua.describe("Rua escolhida"),
  predio_id: z.preprocess(opcional, z.uuid().optional()).describe("Prédio escolhido"),
});

/** O que a tela manda no cálculo: o lugar (prédio, rua com bairro ou bairro) e o apartamento. */
export const CAMPOS_CALCULO = z.object({
  predio_id: z.preprocess(opcional, z.uuid().optional()).describe("Prédio escolhido"),
  logradouro: campoRua.describe("Rua escolhida"),
  bairro: campoBairro.describe("Bairro escolhido"),
  unidade: z.preprocess(opcional, z.string().max(20).optional()).describe("Número do apartamento"),
  planta_id: z.preprocess(opcional, z.uuid().optional()).describe("Planta escolhida"),
  area_privativa: z.preprocess(dinheiro, z.number().min(CALCULADORA_AREA_MIN).max(CALCULADORA_AREA_MAX).optional()).describe("Área privativa digitada, em m²"),
  preco_pedido: z.preprocess(dinheiro, z.number().positive().max(1e10).optional()).describe("Preço pedido, em reais"),
});

/** Valida uma entrada da tela. Recebe: o schema e os argumentos crus. Devolve: os dados ou um erro por campo, sem repetir o valor. */
export function validar<T extends z.ZodType>(esquema: T, args: unknown): { ok: true; dados: z.output<T> } | { ok: false; erros: ErroDeCampo[] } {
  const p = esquema.safeParse(args);
  if (p.success) return { ok: true, dados: p.data };
  const campos = [...new Set(p.error.issues.map((i) => String(i.path[0] ?? "")))];
  return { ok: false, erros: campos.map((c) => ({ campo: c || null, mensagem: MENSAGEM_CAMPO[c] ?? "Confira este campo." })) };
}

/** Cota do mês (11.34). Recebe: cliente e conta. Devolve: usados e limite (nulo na conta Admin). */
export async function cotaDeCalculos(db: M2Client, clienteId: string): Promise<Cota> {
  const { data, error } = await db.rpc("m2_cota_calculo", { p_cliente_id: clienteId, p_limite_basico: CALCULO_POR_MES_BASICO, p_limite_pro: CALCULO_POR_MES_PRO });
  if (error) throw new Error(`Falha ao ler a cota da calculadora: ${error.message}`);
  const linha = data?.[0];
  // Conta sem linha não pode virar "sem cota".
  if (!linha) throw new Error("Cota da calculadora sem a conta.");
  return { usados: linha.usados, limite: linha.limite ?? null };
}

/** Lança a mensagem de cota esgotada se não couber mais um cálculo (11.34). */
function exigirCota(c: Cota, ctx: ContextoMcp): void {
  if (c.limite !== null && c.usados >= c.limite) throw new ErroCalculadora(MENSAGENS_CALCULADORA.cotaEsgotada(c.limite, ctx.semVenda ?? false));
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const detalhePredio = (p: { bairro: string | null; ano_construcao: number | null; total_unidades: number | null }) =>
  [p.bairro, p.ano_construcao ? `de ${p.ano_construcao}` : null, p.total_unidades ? plural(p.total_unidades, "apartamento", "apartamentos") : null].filter(Boolean).join(" · ");

/** O prédio, com as plantas de área conhecida (as mais comuns primeiro). Recebe: cliente e id. Devolve: o lugar; lança se não existe. */
async function localPredio(db: M2Client, predioId: string): Promise<Local> {
  const b = await appraisalBuilding(db, predioId);
  if (!b) throw new ErroCalculadora(MENSAGENS_CALCULADORA.predioNaoEncontrado, "endereco");
  const p = b.predio;
  const slug = bairroCoberto(p.bairro ?? undefined)?.slug;
  const plantas = b.plantas.filter((pl) => pl.area_privativa !== null && !pl.especial).sort((x, y) => (y.qtd_unidades ?? 0) - (x.qtd_unidades ?? 0));
  return {
    tipo: "predio", lugar: { predio_id: p.id }, rotulo: titleCase(p.endereco), detalhe: detalhePredio(p), predios: [], rua: slug ? { logradouro: p.logradouro, bairro: slug } : null,
    plantas: withSealLabels(plantas.map((pl) => ({ planta_id: pl.id, area_privativa: pl.area_privativa!, selo: pl.selo, quartos: pl.quartos ?? null }))) as PlantaCalculadora[],
  };
}

/** A rua num bairro, com os prédios dela para quem souber qual é. Lança se não há prédio nela. */
async function localRua(db: M2Client, logradouro: string, slug: string): Promise<Local> {
  const predios = await streetBuildings(db, logradouro, slug);
  if (!predios.length) throw new ErroCalculadora(MENSAGENS_CALCULADORA.ruaNaoAchada, "endereco");
  return {
    tipo: "rua", lugar: { logradouro, bairro: slug }, rotulo: titleCase(logradouro), detalhe: bairroCoberto(slug)!.nome, plantas: [], rua: null,
    predios: predios.filter((p) => p.numero).map((p) => ({ predio_id: p.id, rotulo: `Número ${p.numero}${p.ano_construcao ? ` · de ${p.ano_construcao}` : ""}` })),
  };
}

const localBairro = (b: { slug: string; nome: string }): Local => ({ tipo: "bairro", lugar: { bairro: b.slug }, rotulo: b.nome, detalhe: "Bairro todo", predios: [], plantas: [], rua: null });

/**
 * Busca da tela (11.34). Recebe: cliente e o que foi digitado ou escolhido. Devolve: o lugar, quando só um casa, ou as
 * opções. Ordem: lugar escolhido → só bairro → prédio pelo número → rua → prédio pelo nome. Número sem prédio cai na rua,
 * com aviso. Lança ErroCalculadora quando nada casa.
 */
export async function buscarLocal(db: M2Client, d: z.output<typeof CAMPOS_BUSCA>): Promise<RespostaBusca & { ok: true }> {
  const achou = (local: Local, aviso: string | null = null) => ({ ok: true as const, local, opcoes: [], aviso });
  const escolher = (opcoes: Opcao[], aviso: string | null = null) => ({ ok: true as const, local: null, opcoes, aviso });
  const bairro = bairroCoberto(d.bairro);
  if (d.predio_id) return achou(await localPredio(db, d.predio_id));
  if (d.logradouro && bairro) return achou(await localRua(db, d.logradouro, bairro.slug));
  if (!d.endereco) {
    if (bairro) return achou(localBairro(bairro));
    throw new ErroCalculadora(MENSAGEM_CAMPO.endereco!, "endereco");
  }
  const predios = async () => (await searchBuilding(db, d.endereco!)).filter((p) => !bairro || p.bairro === bairro.nome);
  const comoOpcoes = (ps: Awaited<ReturnType<typeof predios>>): Opcao[] => ps.map((p) => ({ lugar: { predio_id: p.predio_id }, rotulo: titleCase(p.endereco), detalhe: detalhePredio(p) }));
  const temNumero = /\d\s*$|,\s*\d/.test(d.endereco);
  if (temNumero) {
    const achados = await predios();
    const iguais = achados.filter((p) => p.similaridade === 1);
    if (iguais.length === 1) return achou(await localPredio(db, iguais[0]!.predio_id));
    if (achados.length) return escolher(comoOpcoes(iguais.length ? iguais : achados));
  }
  const ruas = await searchStreet(db, d.endereco, bairro?.slug ?? null);
  const aviso = (rua: string) => (temNumero ? MENSAGENS_CALCULADORA.numeroNaoAchado(titleCase(rua)) : null);
  if (ruas.length === 1 && ruas[0]!.similaridade === 1) return achou(await localRua(db, ruas[0]!.logradouro, ruas[0]!.bairro_slug), aviso(ruas[0]!.logradouro));
  // Sem rua com esse nome exato, o texto pode ser o nome de um prédio ("Edifício Bretagne").
  const peloNome = temNumero || ruas.some((r) => r.similaridade === 1) ? [] : (await predios()).filter((p) => !ruas.some((r) => p.endereco.startsWith(r.logradouro)));
  const opcoes = [
    ...ruas.map((r) => ({ lugar: { logradouro: r.logradouro, bairro: r.bairro_slug }, rotulo: titleCase(r.logradouro), detalhe: `${r.bairro} · ${plural(r.predios, "prédio", "prédios")}` })),
    ...comoOpcoes(peloNome),
  ];
  if (!opcoes.length) throw new ErroCalculadora(bairro ? MENSAGENS_CALCULADORA.ruaForaDoBairro(bairro.nome) : MENSAGENS_CALCULADORA.ruaNaoAchada, "endereco");
  return escolher(opcoes);
}

/**
 * Abre a calculadora (sem gravar nada). Recebe: cliente, conta, o que a pessoa já disse, contexto e o id da tela.
 * Devolve: a tela no passo certo. Lugar não achado não impede de abrir: vai como aviso. Lança se a cota acabou.
 */
export async function abrirCalculadora(db: M2Client, clienteId: string, args: z.output<typeof ENTRADA_ABRIR>, ctx: ContextoMcp, id: string): Promise<Abertura> {
  const cota = await cotaDeCalculos(db, clienteId);
  exigirCota(cota, ctx);
  const endereco = args.endereco?.trim() ?? "";
  const bairro = bairroCoberto(args.bairro);
  let busca: { local: Local | null; opcoes: Opcao[]; aviso: string | null } = { local: null, opcoes: [], aviso: null };
  if (args.bairro && !bairro) busca.aviso = MENSAGENS_CALCULADORA.bairroNaoCoberto(args.bairro.trim());
  else if (args.predio_id || endereco || bairro) {
    const v = validar(CAMPOS_BUSCA, { predio_id: args.predio_id, endereco, bairro: bairro?.slug });
    if (!v.ok) busca.aviso = v.erros[0]!.mensagem;
    else {
      try {
        busca = await buscarLocal(db, v.dados);
      } catch (e) {
        if (!(e instanceof ErroCalculadora)) throw e;
        busca.aviso = e.message;
      }
    }
  }
  return {
    ok: true, calculadora_id: id, bairros: BAIRROS_COBERTOS.map(({ slug, nome }) => ({ slug, nome })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    local: busca.local, opcoes: busca.opcoes, aviso: busca.aviso, cota,
    valores: {
      endereco, bairro: bairro?.slug ?? "", unidade: args.unidade?.trim() ?? "",
      area: args.area_privativa ? String(args.area_privativa).replace(".", ",") : "", preco: args.preco_pedido ? String(Math.round(args.preco_pedido)) : "",
    },
  };
}

/**
 * Prédio com mais da metade das vendas da conta (11.34): a tela diz qual é, porque a estimativa da rua vira quase a dele.
 * Recebe: as vendas, com endereço. Devolve: o endereço e quantas são; nulo se estão espalhadas ou se o endereço não tem número.
 */
function predioDominante(vendas: readonly { endereco?: string }[]): Resultado["predio_dominante"] {
  const porEndereco = new Map<string, number>();
  for (const { endereco } of vendas) if (endereco && /, \d/.test(endereco)) porEndereco.set(endereco, (porEndereco.get(endereco) ?? 0) + 1);
  const maior = [...porEndereco].find(([, n]) => n > vendas.length * CALCULADORA_FRACAO_PREDIO_DOMINANTE);
  return maior ? { endereco: titleCase(maior[0]), vendas: maior[1] } : null;
}

type RespostaAvaliacao = {
  predio_dominante?: Resultado["predio_dominante"];
  mensagem?: string; endereco: string; bairro: string | null; nome?: string | null; planta?: { area_privativa: number; origem: string };
  avaliacao?: Pick<Resultado, "preco_provavel" | "faixa_min" | "faixa_max" | "area_privativa" | "selo_area" | "m2_privativo" | "nivel" | "n_vendas" | "motivo_confianca" | "preco_anuncio_sugerido">
    & { preco_pedido?: number; diferenca_pedido_pct?: number; posicao_pedido?: string; confianca: string };
  vendas_base?: VendaCalculadora[]; ipca_referencia?: string | null; calibracao?: { mensagem: string }; aviso?: string; resumo_whatsapp?: string;
};

/**
 * Estimativa sem prédio (11.34): a conta da 11.25 (mediana do m² corrigido × área; faixa do 1º ao 3º quartil) sobre as
 * vendas de área parecida (±20%) da rua nos últimos 36 meses; com menos de 5 na rua, do bairro todo.
 * Recebe: cliente, bairro, rua (opcional), área e preço pedido. Devolve: no formato da avaliação, com as notas; sem vendas, a mensagem.
 */
async function avaliarPorLugar(db: M2Client, d: { bairro: { slug: string; nome: string }; logradouro?: string; area: number; preco_pedido?: number }): Promise<RespostaAvaliacao & { notas: string[] }> {
  const buscar = async (rua: string | null) => (await areaSales(db, d.bairro.slug, rua, d.area, AVALIACAO_MESES, MCP_COMPARAVEIS_FAIXA_AREA)).filter(entersMedian);
  const ipca = await ipcaSeries(db);
  let nivel: Nivel = d.logradouro ? "mesma_rua" : "mesmo_bairro";
  let vendas = await buscar(d.logradouro ?? null);
  const notas: string[] = [];
  if (d.logradouro && vendas.length < AVALIACAO_MIN_VENDAS_BAIRRO) {
    vendas = await buscar(null);
    nivel = "mesmo_bairro";
    notas.push(MENSAGENS_CALCULADORA.poucasNaRua);
  }
  const lugar = { endereco: d.logradouro ?? d.bairro.nome, bairro: d.logradouro ? d.bairro.nome : null };
  if (vendas.length < AVALIACAO_MIN_VENDAS_BAIRRO) return { ...lugar, notas, mensagem: MENSAGENS_CALCULADORA.semVendas };
  const corrigidas = withInflation(vendas, ipca);
  const avaliacao = appraise({ vendas: corrigidas, nivel, area: d.area, seloPlanta: "informada", precoPedido: d.preco_pedido ?? null, margem: null });
  return {
    ...lugar, notas, avaliacao, predio_dominante: predioDominante(vendas), ipca_referencia: ipcaReference(ipca), aviso: MENSAGENS_MCP.avisoAvaliacao,
    vendas_base: [...corrigidas].sort((a, b) => b.data.localeCompare(a.data)).map((v) => ({ ...v, endereco: titleCase(v.endereco) })),
    resumo_whatsapp: whatsappSummary({ nome: null, ...lugar, avaliacao, nivel }),
  };
}

/** Avaliação do prédio (11.25), com as notas que a pessoa precisa ver. Lança quando falta a área. */
async function avaliarPorPredio(db: M2Client, predioId: string, d: z.output<typeof CAMPOS_CALCULO>, ctx: ContextoMcp): Promise<RespostaAvaliacao & { notas: string[] }> {
  const r = await appraiseForCalculator(db, { predio_id: predioId, unidade: d.unidade, planta_id: d.planta_id, area_privativa: d.area_privativa, preco_pedido: d.preco_pedido }, ctx) as RespostaAvaliacao;
  if (r.mensagem === MENSAGENS_MCP.semAreaParaAvaliar) throw new ErroCalculadora(MENSAGENS_CALCULADORA.semArea, "area_privativa");
  if (r.mensagem === MENSAGENS_MCP.predioNaoEncontrado) throw new ErroCalculadora(MENSAGENS_CALCULADORA.predioNaoEncontrado);
  const origem = r.planta?.origem;
  const m2 = r.planta?.area_privativa ?? 0;
  return {
    ...r,
    notas: [
      ...(d.unidade && origem !== "unidade" ? [MENSAGENS_CALCULADORA.unidadeNaoAchada(d.unidade, m2)] : []),
      ...(!d.unidade && origem === "planta_mais_comum" ? [MENSAGENS_CALCULADORA.plantaMaisComum(m2)] : []),
      // 11.24: o aviso é do prédio; só interessa se a planta desta conta ainda é estimada.
      ...(r.calibracao && ["estimada", "sem_dado"].includes(r.avaliacao?.selo_area ?? "") ? [r.calibracao.mensagem] : []),
    ],
  };
}

/**
 * Calcula o preço (11.34). Ordem: cota (barata), avaliação e, só com preço, o registro do cálculo no banco, que confere a
 * cota de novo com a conta travada. Sem preço possível, nada é contado.
 * Recebe: cliente, conta, dados validados e contexto. Devolve: o resultado e a cota; lança ErroCalculadora com a mensagem da pessoa.
 */
export async function calcularVenda(db: M2Client, clienteId: string, d: z.output<typeof CAMPOS_CALCULO>, ctx: ContextoMcp): Promise<RespostaCalculo & { ok: true }> {
  exigirCota(await cotaDeCalculos(db, clienteId), ctx);
  const bairro = bairroCoberto(d.bairro);
  if (!d.predio_id && !bairro) throw new ErroCalculadora(MENSAGEM_CAMPO.endereco!);
  if (!d.predio_id && d.area_privativa === undefined) throw new ErroCalculadora(MENSAGENS_CALCULADORA.pedeArea, "area_privativa");
  const r = withSealLabels(d.predio_id
    ? await avaliarPorPredio(db, d.predio_id, d, ctx)
    : await avaliarPorLugar(db, { bairro: bairro!, logradouro: d.logradouro, area: d.area_privativa!, preco_pedido: d.preco_pedido })) as RespostaAvaliacao & { notas: string[] };
  const a = r.avaliacao;
  if (!a) throw new ErroCalculadora(MENSAGENS_CALCULADORA.semVendas);
  const { data, error } = await db.rpc("m2_registra_calculo", { p_cliente_id: clienteId, p_limite_basico: CALCULO_POR_MES_BASICO, p_limite_pro: CALCULO_POR_MES_PRO });
  if (error) throw new Error(`Falha ao registrar o cálculo: ${error.message}`);
  const c = data?.[0];
  if (!c?.permitido) throw new ErroCalculadora(MENSAGENS_CALCULADORA.cotaEsgotada(c?.limite ?? CALCULO_POR_MES_BASICO, ctx.semVenda ?? false));
  return {
    ok: true,
    cota: { usados: c.usados, limite: c.limite ?? null },
    resultado: {
      endereco: titleCase(r.endereco), bairro: r.bairro, nome: r.nome ?? null,
      preco_provavel: a.preco_provavel, faixa_min: a.faixa_min, faixa_max: a.faixa_max,
      area_privativa: a.area_privativa, selo_area: a.selo_area, m2_privativo: a.m2_privativo,
      nivel: a.nivel, n_vendas: a.n_vendas, confianca: a.confianca as Resultado["confianca"], motivo_confianca: a.motivo_confianca,
      preco_pedido: a.preco_pedido ?? null, diferenca_pedido_pct: a.diferenca_pedido_pct ?? null, posicao_pedido: (a.posicao_pedido ?? null) as Resultado["posicao_pedido"],
      preco_anuncio_sugerido: a.preco_anuncio_sugerido, predio_dominante: r.predio_dominante ?? null, notas: r.notas,
      vendas: (r.vendas_base ?? []).slice(0, CALCULADORA_VENDAS_LISTADAS).map((v) => ({
        data: v.data, ...(v.endereco ? { endereco: v.endereco } : {}), valor_total: v.valor_total, area_privativa: v.area_privativa, selo_area: v.selo_area, m2_privativo_corrigido: v.m2_privativo_corrigido,
      })),
      ipca_referencia: r.ipca_referencia ?? null, aviso: r.aviso ?? MENSAGENS_MCP.avisoAvaliacao, resumo: r.resumo_whatsapp ?? "",
    },
  };
}

/** Erros de `validar` → o primeiro, como recusa. */
function exigirValido<T>(v: { ok: true; dados: T } | { ok: false; erros: ErroDeCampo[] }): T {
  if (v.ok) return v.dados;
  throw new ErroCalculadora(v.erros[0]!.mensagem, v.erros[0]!.campo);
}

/** Opção → os argumentos com que o assistente chama estimar_venda de novo. */
const comoArgumentos = (l: Lugar) => ({
  ...("predio_id" in l ? l : { ...("logradouro" in l ? { endereco: titleCase(l.logradouro) } : {}), bairro: l.bairro }),
});

/**
 * Calculadora em texto (11.34), para o assistente que não mostra a tela: acha o lugar e calcula numa chamada só, com a
 * mesma conta e a mesma cota. Recebe: cliente, conta, o que a pessoa disse e o contexto. Devolve: o resultado, com as
 * notas, ou as opções quando há mais de um lugar (sem contar). Lança ErroCalculadora com a mensagem da pessoa.
 */
export async function estimarVenda(db: M2Client, clienteId: string, args: z.output<typeof ENTRADA_ESTIMAR>, ctx: ContextoMcp) {
  exigirCota(await cotaDeCalculos(db, clienteId), ctx);
  const bairro = bairroCoberto(args.bairro);
  if (args.bairro?.trim() && !bairro) throw new ErroCalculadora(MENSAGENS_CALCULADORA.bairroNaoCoberto(args.bairro.trim()), "bairro");
  const busca = await buscarLocal(db, exigirValido(validar(CAMPOS_BUSCA, { endereco: args.endereco, bairro: bairro?.slug, predio_id: args.predio_id })));
  if (!busca.local) return { mensagem: MENSAGENS_CALCULADORA.escolha, opcoes: busca.opcoes.map((o) => ({ lugar: o.rotulo, detalhe: o.detalhe, chamar_com: comoArgumentos(o.lugar) })) };
  const { local, aviso } = busca;
  const dados = exigirValido(validar(CAMPOS_CALCULO, { ...local.lugar, unidade: local.tipo === "predio" ? args.unidade : undefined, area_privativa: args.area_privativa, preco_pedido: args.preco_pedido }));
  const { resultado: { notas, predio_dominante, resumo, ...resultado }, cota } = await calcularVenda(db, clienteId, dados, ctx);
  const geral = local.tipo === "predio" ? [] : [predio_dominante ? COPY_CALCULADORA.dominante(predio_dominante, resultado.n_vendas) : COPY_CALCULADORA.geral];
  return { ...resultado, notas: [...(aviso ? [aviso] : []), ...geral, ...notas], resumo_whatsapp: resumo, calculos_do_mes: cota };
}
