/**
 * Relatório do imóvel (regra 11.29; épico 8.26). SÓ SERVIDOR (credencial de serviço).
 * Qualquer pessoa com conta (corretor, comprador, investidor) pede o relatório na conversa; o formulário (ou a prévia, no assistente sem formulário) confere os
 * dados; o servidor tira uma foto dos números de hoje (avaliar_apartamento + vendas do prédio), grava em
 * m2_relatorios com um código aleatório e devolve o link público /r/<código>. Os números do link não mudam depois.
 */
import { createHmac, randomBytes } from "node:crypto";
import type { M2Client } from "@m2-real/db";
import { MCP_VENDAS_MESES_PADRAO, PREMIUM_PRECO_MENSAL, RELATORIO_CODIGO_TAMANHO, RELATORIO_LISTADOS, RELATORIO_POR_MES_BASICO, RELATORIO_POR_MES_PRO, RELATORIO_VENDAS_LISTADAS, RELATORIO_VENDAS_TOLERANCIA_AREA } from "@m2-real/ingestao/regras";
import { z } from "zod";
import type { Campo, ErroDeCampo, Formulario, RespostaSalvar } from "@/lib/formularios";
import { ROTULO_SELO, type Selo } from "@/lib/selos";
import { premiumAberto } from "@/server/assinatura/asaas";
import { siteOrigin } from "@/server/oauth/server";
import { currentContext, type ContextoMcp } from "./contexto";
import { titleCase } from "./avaliacao";
import { appraisalBuilding } from "./dados";
import { runTool } from "./ferramentas";
import { withSealLabels } from "./rotulos";

/** Erro que vira mensagem para a pessoa (sem detalhe interno). `campo` marca o campo no formulário. */
export class ErroRelatorio extends Error {
  constructor(mensagem: string, readonly campo: string | null = null) {
    super(mensagem);
  }
}

/** Seção 15: textos do relatório no MCP. */
export const MENSAGENS_RELATORIO = {
  semConta: "O relatório precisa de uma conta do Fechou por Quanto. Conecte o assistente com o login da sua conta.",
  predioNaoEncontrado: "Prédio não encontrado. Use buscar_predio para achar o predio_id.",
  semAvaliacao: "Ainda não há vendas suficientes para estimar o preço deste apartamento, então o relatório não foi gerado e não contou na cota.",
  // 8.27: o caminho do Premium só aparece com ele aberto (Asaas em produção); no teste, a mensagem de antes.
  // 11.30: no ChatGPT, só diz quando a cota volta.
  cotaEsgotada: (limite: number, aberto = premiumAberto(), semVenda = currentContext().semVenda ?? false) => semVenda
    ? `Você já gerou os ${limite} relatórios deste mês. A cota volta no dia 1º.`
    : aberto
    ? `Você já gerou os ${limite} relatórios deste mês. A cota volta no dia 1º. Com o Premium (R$ ${PREMIUM_PRECO_MENSAL} por mês no cartão) são ${RELATORIO_POR_MES_PRO} por mês: peça para assinar o Premium (ferramenta assinar_premium) ou assine em ${siteOrigin()}/premium.`
    : `Você já gerou os ${limite} relatórios deste mês. A cota volta no dia 1º. O Premium, em breve, terá ${RELATORIO_POR_MES_PRO} por mês.`,
  pronto: (endereco: string, usados: number, limite: number | null) =>
    `Relatório de ${endereco} pronto${limite === null ? "" : ` (${usados} de ${limite} deste mês)`}.`,
  naoEncontrado: "Relatório não encontrado nesta conta.",
  apagado: "Relatório apagado. O link deixou de funcionar.",
  formularioAberto: "Formulário do relatório aberto: a pessoa confere os dados e clica em Gerar relatório. Não diga que o relatório foi gerado antes de ela confirmar. Se a pessoa disser que o formulário não apareceu, gere pela prévia no chat: chame registrar_relatorio sem confirmar, mostre a prévia e confirme com o token.",
  previaPronta: "Prévia pronta. Nada foi gravado. Mostre os dados à pessoa e, se ela concordar, chame registrar_relatorio de novo com os mesmos dados, confirmar=true e o token_previa.",
  previaInvalida: "A prévia venceu ou não confere com estes dados. Peça uma prévia nova (sem confirmar).",
  aviso: "Estimativa de mercado feita com vendas reais registradas no ITBI, corrigidas pelo IPCA. Não é laudo nem PTAM (NBR 14653).",
} as const;

/** Mensagem por campo (nunca repete o valor digitado). */
const MENSAGEM_CAMPO: Record<string, string> = {
  predio_id: MENSAGENS_RELATORIO.predioNaoEncontrado,
  planta_id: "Escolha uma planta da lista.",
  unidade: "Apartamento com até 20 caracteres, ex.: 94.",
  publico: "Escolha para quem é o relatório.",
  preco_pedido: "Preço em reais, só números, ex.: 1500000.",
  preparado_para: "Só o primeiro nome, até 40 caracteres.",
  nome: "Escreva o nome de quem assina (3 a 80 caracteres). Com CRECI, o nome é obrigatório.",
  creci: "CRECI só com números, com -F ou -J no fim se tiver, ex.: 123456 ou 12345-J.",
  creci_uf: "Escolha o estado do CRECI.",
  telefone: "Telefone com DDD, ex.: 11 98765-4321, ou deixe em branco.",
  quer_premium: "Marque ou desmarque.",
  incluir_vendas: "Marque ou desmarque.",
  incluir_predio: "Marque ou desmarque.",
  incluir_moradores: "Marque ou desmarque.",
  incluir_escolas_comercio: "Marque ou desmarque.",
  incluir_ocorrencias: "Marque ou desmarque.",
};

const UFS = ["AC", "AL", "AM", "AP", "BA", "CE", "DF", "ES", "GO", "MA", "MG", "MS", "MT", "PA", "PB", "PE", "PI", "PR", "RJ", "RN", "RO", "RR", "RS", "SC", "SE", "SP", "TO"] as const;

const texto = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : v);
export const opcional = (v: unknown) => (v === null || v === undefined || (typeof v === "string" && v.trim() === "") ? undefined : texto(v));
/** "R$ 1.500.000,00" → 1500000. Recebe: texto ou número. Devolve: número, o valor original (para o zod recusar) ou undefined. */
export function dinheiro(v: unknown): unknown {
  const t = opcional(v);
  if (typeof t !== "string") return t;
  const limpo = t.replace(/r\$/i, "").replace(/\s/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
  return /^\d+(\.\d+)?$/.test(limpo) ? Number(limpo) : t;
}

/**
 * Capítulos que o corretor pode tirar do relatório (regra 11.29; decisão do usuário, 19/12/2026): todos vão por
 * padrão; desmarcado, o capítulo nem é gravado na foto. "Quanto vale" é o centro do relatório e sempre vai.
 */
export const CAPITULOS_RELATORIO = {
  incluir_vendas: "Vendas registradas no prédio",
  incluir_predio: "O prédio (história e quanto vende)",
  incluir_moradores: "Quem mora perto (Censo)",
  incluir_escolas_comercio: "Escolas e comércio",
  incluir_ocorrencias: "Ocorrências registradas (SSP-SP)",
} as const;
export type Capitulo = keyof typeof CAPITULOS_RELATORIO;
const capitulo = (rotulo: string) => z.boolean().default(true).describe(`Incluir o capítulo "${rotulo}" (padrão: sim)`);

/** Campos do relatório (formulário e prévia), sem as regras entre campos. É o que as ferramentas anunciam. */
export const CAMPOS_RELATORIO = z.object({
  predio_id: z.uuid().describe("id devolvido por buscar_predio"),
  planta_id: z.preprocess(opcional, z.uuid().optional()).describe("Planta do apartamento (da ficha_predio), quando o número do apartamento não é conhecido"),
  unidade: z.preprocess(opcional, z.string().min(1).max(20).optional()).describe("Número do apartamento, ex.: '94' (acha a planta)"),
  publico: z.enum(["comprador", "proprietario"]).describe("comprador: para quem vai comprar; proprietario: para quem vai vender"),
  preco_pedido: z.preprocess(dinheiro, z.number().positive().max(1e10).optional()).describe("Preço pedido no anúncio, em reais"),
  preparado_para: z.preprocess(opcional, z.string().min(1).max(40).optional()).describe("Primeiro nome do cliente (opcional)"),
  // Quem assina é opcional (regra 11.29; decisão do usuário, 19/12/2026): o relatório é do imóvel e serve também a quem
  // compra ou investe. O corretor põe nome, CRECI e telefone; quem gera para si deixa em branco.
  nome: z.preprocess(opcional, z.string().min(3).max(80).optional()).describe("Nome de quem assina o relatório (opcional; o corretor põe o dele)"),
  creci: z.preprocess((v) => { const t = opcional(v); return typeof t === "string" ? t.replace(/\s/g, "").toUpperCase() : t; }, z.string().regex(/^[0-9]{1,7}(-[FJ])?$/).optional()).describe("Número do CRECI, só se for corretor, ex.: 123456 ou 12345-J"),
  creci_uf: z.preprocess((v) => { const t = opcional(v); return typeof t === "string" ? t.toUpperCase() : t; }, z.enum(UFS).optional()).describe("Estado do CRECI, ex.: SP (só com CRECI)"),
  telefone: z.preprocess((v) => { const t = opcional(v); return typeof t === "string" ? t.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "") : t; }, z.string().regex(/^[0-9]{10,11}$/).optional()).describe("Telefone com DDD (opcional)"),
  quer_premium: z.boolean().optional().describe("Quer ser avisado quando o Premium abrir (só antes de ele abrir)"),
  incluir_vendas: capitulo(CAPITULOS_RELATORIO.incluir_vendas),
  incluir_predio: capitulo(CAPITULOS_RELATORIO.incluir_predio),
  incluir_moradores: capitulo(CAPITULOS_RELATORIO.incluir_moradores),
  incluir_escolas_comercio: capitulo(CAPITULOS_RELATORIO.incluir_escolas_comercio),
  incluir_ocorrencias: capitulo(CAPITULOS_RELATORIO.incluir_ocorrencias),
});

/** Entrada do relatório validada. Normaliza antes de validar: o token da prévia assina o dado normalizado. */
export const ESQUEMA_RELATORIO = CAMPOS_RELATORIO
  // Regra 11.29: CRECI sem nome não diz de quem é; o estado só vale com CRECI (sem ele, SP).
  .superRefine((d, c) => { if (d.creci && !d.nome) c.addIssue({ code: "custom", path: ["nome"], message: "nome" }); })
  .transform((d) => ({ ...d, creci_uf: d.creci ? d.creci_uf ?? "SP" : undefined }));
export type DadosRelatorio = z.output<typeof ESQUEMA_RELATORIO>;

/** Entrada de abrir_formulario_relatorio: o que o assistente já sabe; o resto a pessoa preenche. */
export const ENTRADA_FORMULARIO = z.object({
  predio_id: z.uuid().describe("id devolvido por buscar_predio"),
  unidade: z.string().max(20).optional().describe("Número do apartamento, se a pessoa disse"),
  preco_pedido: z.number().positive().optional().describe("Preço pedido no anúncio, em reais, se a pessoa disse"),
  publico: z.enum(["comprador", "proprietario"]).optional().describe("Para quem é o relatório, se a pessoa disse"),
  preparado_para: z.string().max(40).optional().describe("Primeiro nome do cliente, se a pessoa disse"),
});

/**
 * Valida a entrada. Recebe: os argumentos crus. Devolve: os dados normalizados ou a lista de erros por campo.
 */
export function validarRelatorio(args: unknown): { ok: true; dados: DadosRelatorio } | { ok: false; erros: ErroDeCampo[] } {
  const p = ESQUEMA_RELATORIO.safeParse(args);
  if (p.success) return { ok: true, dados: p.data };
  const campos = new Map<string, string>();
  for (const i of p.error.issues) {
    const campo = String(i.path[0] ?? "");
    if (!campos.has(campo)) campos.set(campo, MENSAGEM_CAMPO[campo] ?? "Confira este campo.");
  }
  return { ok: false, erros: [...campos].map(([campo, mensagem]) => ({ campo: campo || null, mensagem })) };
}

/** Cota do mês. Recebe: cliente e conta. Devolve: usados e limite (nulo na conta Admin, sem cota). */
export async function cotaDoMes(db: M2Client, clienteId: string): Promise<{ usados: number; limite: number | null }> {
  const { data, error } = await db.rpc("m2_cota_relatorio", { p_cliente_id: clienteId, p_limite_basico: RELATORIO_POR_MES_BASICO, p_limite_pro: RELATORIO_POR_MES_PRO });
  if (error) throw new Error(`Falha ao ler a cota: ${error.message}`);
  const linha = data?.[0];
  return { usados: linha?.usados ?? 0, limite: linha?.limite ?? null };
}

const formatarArea = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} m²`;

/**
 * Monta o formulário (sem gravar nada). Recebe: cliente, conta e o que o assistente já sabe. Devolve: o formulário
 * com as plantas do prédio e os dados do corretor já guardados. Lança ErroRelatorio sem prédio ou sem cota.
 */
export async function montarFormularioRelatorio(db: M2Client, clienteId: string, args: z.output<typeof ENTRADA_FORMULARIO>, formularioId: string): Promise<Formulario> {
  const [b, perfil, cota] = await Promise.all([
    appraisalBuilding(db, args.predio_id),
    db.from("m2_clientes").select("nome, creci, creci_uf, telefone, quer_premium_em").eq("id", clienteId).maybeSingle(),
    cotaDoMes(db, clienteId),
  ]);
  if (!b) throw new ErroRelatorio(MENSAGENS_RELATORIO.predioNaoEncontrado);
  if (perfil.error) throw new Error(`Falha ao ler o perfil: ${perfil.error.message}`);
  if (cota.limite !== null && cota.usados >= cota.limite) throw new ErroRelatorio(MENSAGENS_RELATORIO.cotaEsgotada(cota.limite));
  const p = perfil.data;
  const plantas = b.plantas.filter((pl) => pl.area_privativa !== null && !pl.especial);
  const campos: Campo[] = [
    { tipo: "secao", nome: "s_imovel", rotulo: "O imóvel" },
    { tipo: "texto", nome: "unidade", rotulo: "Apartamento (opcional)", dica: "O número acha a planta certa, ex.: 94.", max: 20 },
    ...(plantas.length ? [{
      tipo: "select" as const, nome: "planta_id", rotulo: "Planta", vazio: "A mais comum do prédio",
      dica: "Usada quando o apartamento não é informado.",
      opcoes: plantas.map((pl) => ({ valor: pl.id, rotulo: `${formatarArea(pl.area_privativa!)}${pl.quartos ? ` · ${pl.quartos} quartos` : ""}`, dica: ROTULO_SELO[pl.selo as Selo] ?? pl.selo })),
    }] : []),
    { tipo: "radio", nome: "publico", rotulo: "Para quem é o relatório", obrigatorio: true, opcoes: [
      { valor: "comprador", rotulo: "Para quem vai comprar", dica: "preço provável e faixa" },
      { valor: "proprietario", rotulo: "Para quem vai vender", dica: "preço provável e preço de anúncio" },
    ] },
    { tipo: "numero", nome: "preco_pedido", rotulo: "Preço pedido (R$, opcional)", dica: "Compara com o preço provável.", min: 1 },
    { tipo: "texto", nome: "preparado_para", rotulo: "Preparado para (opcional)", dica: "Só o primeiro nome do cliente.", max: 40 },
    { tipo: "secao", nome: "s_capitulos", rotulo: "O que vai no relatório" },
    ...(Object.entries(CAPITULOS_RELATORIO).map(([nome, rotulo]) => ({ tipo: "marcar" as const, nome, rotulo }))),
    // Regra 11.29 (decisão do usuário, 19/12/2026): quem assina é opcional; o corretor preenche, quem gera para si deixa em branco.
    { tipo: "secao", nome: "s_corretor", rotulo: "Quem assina (opcional)" },
    { tipo: "texto", nome: "nome", rotulo: "Nome", dica: "Aparece no relatório. Em branco, o relatório sai sem assinatura.", max: 80 },
    { tipo: "texto", nome: "creci", rotulo: "CRECI (se for corretor)", dica: "Só o número, ex.: 123456 ou 12345-J.", max: 9 },
    { tipo: "select", nome: "creci_uf", rotulo: "Estado do CRECI", opcoes: UFS.map((u) => ({ valor: u, rotulo: u })) },
    { tipo: "telefone", nome: "telefone", rotulo: "Telefone com DDD (opcional)", dica: "Vira o botão de WhatsApp no relatório.", max: 20 },
    // 8.27: com o Premium aberto, a lista de espera não faz mais sentido.
    ...(premiumAberto() || currentContext().semVenda ? [] : [{ tipo: "marcar" as const, nome: "quer_premium", rotulo: "Quero saber quando o Premium abrir" }]),
  ];
  const valores = Object.fromEntries(Object.entries({
    unidade: args.unidade, publico: args.publico ?? "comprador", preco_pedido: args.preco_pedido === undefined ? undefined : String(Math.round(args.preco_pedido)),
    preparado_para: args.preparado_para, nome: p?.nome ?? undefined, creci: p?.creci ?? undefined, creci_uf: p?.creci_uf ?? "SP",
    telefone: p?.telefone ?? undefined, quer_premium: premiumAberto() || currentContext().semVenda ? undefined : !!p?.quer_premium_em,
    ...Object.fromEntries(Object.keys(CAPITULOS_RELATORIO).map((c) => [c, true])),
  }).filter(([, v]) => v !== undefined)) as Formulario["valores"];
  const restantes = cota.limite === null ? null : cota.limite - cota.usados;
  return {
    formulario_id: formularioId, acao: "relatorio", titulo: "Relatório do imóvel", campos, valores, botao: "Gerar relatório",
    fixos: { predio_id: b.predio.id },
    avisos: [
      `${titleCase(b.predio.endereco)}${b.predio.bairro ? ` · ${b.predio.bairro}` : ""}`,
      ...(restantes === null ? [] : [`Você ainda pode gerar ${restantes} ${restantes === 1 ? "relatório" : "relatórios"} este mês.`]),
    ],
  };
}

/** Prévia legível para o assistente sem formulário. Recebe: os dados normalizados. Devolve: o que o relatório vai levar. */
export function previaRelatorio(d: DadosRelatorio) {
  return {
    predio_id: d.predio_id, unidade: d.unidade ?? null, planta_id: d.planta_id ?? null,
    publico: d.publico === "comprador" ? "para quem vai comprar" : "para quem vai vender",
    preco_pedido: d.preco_pedido ?? null, preparado_para: d.preparado_para ?? null,
    quem_assina: d.nome || d.telefone ? { nome: d.nome ?? null, creci: d.creci ? `CRECI ${d.creci}/${d.creci_uf}` : null, telefone: d.telefone ?? null } : "ninguém (relatório sem assinatura)",
    ...(d.quer_premium === undefined ? {} : { quer_premium: d.quer_premium }),
    capitulos: ["Quanto vale", ...(Object.keys(CAPITULOS_RELATORIO) as Capitulo[]).filter((c) => d[c]).map((c) => CAPITULOS_RELATORIO[c])],
    fora: (Object.keys(CAPITULOS_RELATORIO) as Capitulo[]).filter((c) => !d[c]).map((c) => CAPITULOS_RELATORIO[c]),
  };
}

/** Link público do relatório. */
export const linkRelatorio = (codigo: string) => `${siteOrigin()}/r/${codigo}`;

/** Código do link (regra 11.29): base64url de 16 bytes aleatórios. */
/**
 * Código do relatório confirmado por uma prévia (regra 11.29): sai do token, então confirmar a mesma prévia de novo
 * cai no mesmo código e devolve o relatório já gerado, sem gravar outro nem gastar cota.
 * Recebe: o segredo da prévia e o token. Devolve: 22 caracteres base64url (16 bytes do HMAC).
 */
export function codigoDaPrevia(segredo: string, token: string): string {
  const codigo = createHmac("sha256", segredo).update(`fechouporquanto:relatorio:${token}`).digest().subarray(0, 16).toString("base64url");
  if (codigo.length !== RELATORIO_CODIGO_TAMANHO) throw new Error("Código do relatório com tamanho inesperado.");
  return codigo;
}

export function novoCodigo(): string {
  const codigo = randomBytes(16).toString("base64url");
  if (codigo.length !== RELATORIO_CODIGO_TAMANHO) throw new Error("Código do relatório com tamanho inesperado.");
  return codigo;
}

type ParaRelatorio = { vendas?: { data: string; unidade: string | null; valor_total: number; valor_corrigido?: number | null; area_privativa: number | null; selo_area: string; m2_privativo: number | null; m2_privativo_corrigido?: number | null; planta_id?: string | null; fora_da_curva?: boolean }[] };

/**
 * Foto dos dados (regra 11.29): a avaliação de hoje e as vendas do prédio, já com os rótulos dos selos. Recebe: cliente,
 * dados e contexto. Devolve: o JSON gravado em m2_relatorios.dados. Lança ErroRelatorio quando não dá para estimar.
 */
export async function fotoDosDados(db: M2Client, d: DadosRelatorio, ctx: ContextoMcp, agora = new Date()): Promise<Record<string, unknown>> {
  const b = await appraisalBuilding(db, d.predio_id);
  if (!b) throw new ErroRelatorio(MENSAGENS_RELATORIO.predioNaoEncontrado, "predio_id");
  const planta = d.planta_id ? b.plantas.find((pl) => pl.id === d.planta_id) : undefined;
  if (d.planta_id && !planta) throw new ErroRelatorio(MENSAGEM_CAMPO.planta_id!, "planta_id");
  const [aval, vendasPredio] = await Promise.all([
    runTool(db, "avaliar_apartamento", { predio_id: d.predio_id, unidade: d.unidade, area_privativa: d.unidade ? undefined : planta?.area_privativa ?? undefined, preco_pedido: d.preco_pedido }, ctx),
    runTool(db, "vendas_predio", { predio_id: d.predio_id, meses: MCP_VENDAS_MESES_PADRAO }, ctx),
  ]);
  if (!aval.avaliacao) throw new ErroRelatorio(MENSAGENS_RELATORIO.semAvaliacao);
  const doPredio = ((vendasPredio as ParaRelatorio).vendas ?? []).filter((v) => !v.fora_da_curva);
  // Regra 11.29: só vendas de tamanho parecido com o avaliado (área privativa dentro de RELATORIO_VENDAS_TOLERANCIA_AREA);
  // sem a área da avaliação, todas. As de outro tamanho (e as sem área) só entram na contagem.
  const areaAvaliada = (aval.avaliacao as { area_privativa?: number }).area_privativa;
  const faixa = areaAvaliada ? { de: areaAvaliada * (1 - RELATORIO_VENDAS_TOLERANCIA_AREA), ate: areaAvaliada * (1 + RELATORIO_VENDAS_TOLERANCIA_AREA) } : null;
  const vendas = faixa ? doPredio.filter((v) => v.area_privativa !== null && v.area_privativa >= faixa.de && v.area_privativa <= faixa.ate) : doPredio;
  // A planta da avaliação: a escolhida, senão a de mesma área que a avaliação usou (a da unidade ou a mais comum).
  const areaUsada = (aval.planta as { area_privativa?: number } | undefined)?.area_privativa;
  const plantaUsada = d.planta_id ?? b.plantas.find((pl) => pl.area_privativa !== null && pl.area_privativa === areaUsada)?.id ?? null;
  // Regra 11.29: da mesma planta primeiro (quando conhecida), depois as outras do prédio; cada grupo da mais recente.
  const ordenadas = [...vendas].sort((x, y) => Number(y.planta_id === plantaUsada && !!plantaUsada) - Number(x.planta_id === plantaUsada && !!plantaUsada) || y.data.localeCompare(x.data));
  const { resumo_whatsapp: _w, calibracao: _c, vendas_base: _v, historia, liquidez, entorno, vizinhanca, ocorrencias, conferido, ...nucleo } = aval as Record<string, unknown> & {
    historia?: { texto?: string } & Record<string, unknown>; entorno?: { texto?: string }; vizinhanca?: { texto?: string }; ocorrencias?: { texto?: string };
    conferido?: { autoria: string; anos: string };
  };
  // A história do MCP termina com os parágrafos do entorno, da vizinhança e das ocorrências; no relatório eles são
  // capítulos próprios, então saem da história aqui (e um capítulo desmarcado não sobra escondido nela).
  let textoHistoria = historia?.texto ?? "";
  for (const trecho of [entorno?.texto, vizinhanca?.texto, ocorrencias?.texto]) if (trecho) textoHistoria = textoHistoria.replace(trecho, "");
  // Capítulos desmarcados não entram na foto (regra 11.29).
  const avaliacao = {
    ...nucleo,
    ...(d.incluir_predio && historia ? { historia: { ...historia, texto: textoHistoria.replace(/\s+/g, " ").trim() } } : {}),
    ...(d.incluir_predio && liquidez ? { liquidez } : {}),
    ...(d.incluir_moradores && entorno ? { entorno } : {}),
    ...(d.incluir_escolas_comercio && vizinhanca ? { vizinhanca } : {}),
    ...(d.incluir_ocorrencias && ocorrencias ? { ocorrencias } : {}),
  };
  return withSealLabels({
    gerado_em: agora.toISOString(),
    // 11.32: com o prédio conferido, o ano da obra e a autoria valem no lugar do ano do IPTU, que vai ao lado.
    imovel: {
      predio_id: b.predio.id, endereco: titleCase(b.predio.endereco), bairro: b.predio.bairro, nome: aval.nome ?? null,
      ano_construcao: (aval.ano_construcao as number | undefined) ?? b.predio.ano_construcao, pavimentos: b.predio.qtd_pavimentos, unidades: b.predio.total_unidades,
      ...(conferido ? { autoria: conferido.autoria, anos: conferido.anos, ano_iptu: b.predio.ano_construcao } : {}),
    },
    avaliacao,
    vendas_predio: !d.incluir_vendas ? null : {
      meses: MCP_VENDAS_MESES_PADRAO, total: vendas.length, mediana: (vendasPredio as { mediana?: unknown }).mediana ?? null,
      ...(faixa ? { area_de: Math.round(faixa.de), area_ate: Math.round(faixa.ate), outros_tamanhos: doPredio.length - vendas.length } : {}),
      lista: ordenadas.slice(0, RELATORIO_VENDAS_LISTADAS).map(({ planta_id, ...v }) => ({ ...v, mesma_planta: !!plantaUsada && planta_id === plantaUsada })),
    },
    aviso: MENSAGENS_RELATORIO.aviso,
  }) as Record<string, unknown>;
}

/** Resposta de relatório pronto: resumo com a cota, link e texto para WhatsApp. */
function prontoParaEnviar(codigo: string, endereco: string, preparadoPara: string | null | undefined, usados: number, limite: number | null) {
  const url = linkRelatorio(codigo);
  const ola = preparadoPara ? `Oi, ${preparadoPara}! ` : "";
  return {
    ok: true as const, codigo, resumo: MENSAGENS_RELATORIO.pronto(endereco, usados, limite), link: { rotulo: "Abrir relatório", url },
    texto_whatsapp: `${ola}Preparei um relatório do apartamento em ${endereco}, com as vendas registradas na Prefeitura e o preço provável: ${url}`,
  };
}

/**
 * Gera o relatório (regra 11.29). Com `codigo` (prévia confirmada), se esse relatório já existe, devolve ele e não grava nada.
 * Senão: tira a foto dos dados (sem avaliação, para aqui sem gravar nada), grava com a cota no banco e, aceito, guarda os dados do corretor.
 * Recebe: cliente, conta, dados validados, contexto e, opcional, o código. Devolve: a resposta do salvar (com o link) e o texto para WhatsApp.
 */
export async function gerarRelatorio(db: M2Client, clienteId: string, d: DadosRelatorio, ctx: ContextoMcp, codigoFixo?: string): Promise<RespostaSalvar & { ok: true; codigo: string; texto_whatsapp: string }> {
  if (codigoFixo) {
    const ja = await db.rpc("m2_relatorio_por_codigo", { p_codigo: codigoFixo });
    if (ja.error) throw new Error(`Falha ao ler o relatório: ${ja.error.message}`);
    const linha = ja.data?.[0];
    if (linha) {
      const cota = await cotaDoMes(db, clienteId);
      return prontoParaEnviar(codigoFixo, String((linha.dados as { imovel?: { endereco?: string } })?.imovel?.endereco ?? ""), linha.preparado_para, cota.usados, cota.limite);
    }
  }
  const dados = await fotoDosDados(db, d, ctx);
  const codigo = codigoFixo ?? novoCodigo();
  const { data, error } = await db.rpc("m2_cria_relatorio", {
    p_cliente_id: clienteId, p_codigo: codigo, p_predio_id: d.predio_id, p_planta_id: d.planta_id ?? (null as unknown as string), p_unidade: d.unidade ?? (null as unknown as string),
    p_publico: d.publico, p_preco_pedido: d.preco_pedido ?? (null as unknown as number), p_preparado_para: d.preparado_para ?? (null as unknown as string),
    p_corretor: { nome: d.nome ?? null, creci: d.creci ?? null, creci_uf: d.creci_uf ?? null, telefone: d.telefone ?? null }, p_dados: dados as never,
    p_limite_basico: RELATORIO_POR_MES_BASICO, p_limite_pro: RELATORIO_POR_MES_PRO,
  });
  // 23505: o código da prévia já foi usado por um relatório que depois foi apagado; não se gera outro com a mesma prévia.
  if (error?.code === "23505") throw new ErroRelatorio(MENSAGENS_RELATORIO.previaInvalida);
  if (error) throw new Error(`Falha ao gravar o relatório: ${error.message}`);
  const r = data?.[0];
  if (!r?.permitido) throw new ErroRelatorio(MENSAGENS_RELATORIO.cotaEsgotada(r?.limite ?? RELATORIO_POR_MES_BASICO));
  // Perfil de quem assina só depois de o relatório entrar na cota: recusado, nada é gravado (regra 11.29). Campo em
  // branco grava vazio (o próximo formulário vem como a pessoa deixou). Sem a pergunta do Premium (já aberto), a
  // lista de espera fica como estava. O relatório já está gravado, então uma falha aqui só vai para o log.
  const querPremium = d.quer_premium ?? await esperaPremiumAtual(db, clienteId);
  if (querPremium !== null) {
    const nulo = null as unknown as string;
    const salvo = await db.rpc("m2_salva_corretor", { p_cliente_id: clienteId, p_nome: d.nome ?? nulo, p_creci: d.creci ?? nulo, p_creci_uf: d.creci_uf ?? nulo, p_telefone: d.telefone ?? nulo, p_quer_premium: querPremium });
    if (salvo.error) console.error("erro_salva_corretor", salvo.error.message);
  }
  return prontoParaEnviar(codigo, (dados.imovel as { endereco: string }).endereco, d.preparado_para, r.usados, r.limite);
}

/**
 * Se a conta está na lista de espera do Premium (8.27: com ele aberto, o formulário não pergunta mais).
 * Recebe: cliente e conta. Devolve: verdadeiro se pediu aviso, ou nulo se não deu para ler (aí o perfil não é gravado).
 */
async function esperaPremiumAtual(db: M2Client, clienteId: string): Promise<boolean | null> {
  const { data, error } = await db.from("m2_clientes").select("quer_premium_em").eq("id", clienteId).maybeSingle();
  if (error) { console.error("erro_le_espera_premium", error.message); return null; }
  return !!data?.quer_premium_em;
}

/** meus_relatorios. Recebe: cliente e conta. Devolve: os últimos relatórios (com link) e a cota do mês. */
export async function meusRelatorios(db: M2Client, clienteId: string) {
  const [lista, cota] = await Promise.all([
    db.rpc("m2_relatorios_do_cliente", { p_cliente_id: clienteId, p_limite: RELATORIO_LISTADOS }),
    cotaDoMes(db, clienteId),
  ]);
  if (lista.error) throw new Error(`Falha ao ler os relatórios: ${lista.error.message}`);
  return {
    relatorios: (lista.data ?? []).map((r) => ({ ...r, url: linkRelatorio(r.codigo) })),
    cota_do_mes: cota,
  };
}

/** apagar_relatorio. Recebe: cliente, conta e o código (ou o link). Devolve: a mensagem; lança ErroRelatorio se não é da conta. */
export async function apagarRelatorio(db: M2Client, clienteId: string, codigoOuLink: string): Promise<string> {
  const codigo = codigoOuLink.trim().split("/").pop()!.split("?")[0]!;
  const { data, error } = await db.rpc("m2_apaga_relatorio", { p_cliente_id: clienteId, p_codigo: codigo });
  if (error) throw new Error(`Falha ao apagar o relatório: ${error.message}`);
  if (!data) throw new ErroRelatorio(MENSAGENS_RELATORIO.naoEncontrado);
  return MENSAGENS_RELATORIO.apagado;
}
