/**
 * Pagamentos do Premium por mês, para emitir as notas fiscais à mão (regra 11.30; decisão do usuário, 19/12/2026:
 * "eu emito nota manualmente na Contabilizei"). SÓ SERVIDOR: lê a API do Asaas com ASAAS_API_KEY.
 * A fonte é o Asaas (valor, data e pagador como ele registrou), não o nosso banco: m2_eventos_asaas não guarda valor
 * nem pagador. Só entram as cobranças das assinaturas do Premium (m2_assinaturas.asaas_assinatura_id), porque a conta
 * do Asaas é da empresa e pode ter outras cobranças.
 */
import type { M2Client } from "@m2-real/db";
import { createServiceClient } from "@m2-real/db/server";
import type { ConfigAsaas } from "./asaas";
import { configAsaas, ErroAsaas } from "./asaas";

/** Tamanho máximo da página da API do Asaas (limite da própria API, não regra do produto). */
const PAGINA_ASAAS = 100;
/** Trava contra laço sem fim se a API insistir em hasMore: 50 páginas = 5.000 cobranças num mês. */
const PAGINAS_MAX = 50;

/** Situações do Asaas que contam como pagas; estornadas aparecem, mas fora do total. */
const SITUACAO: Record<string, { rotulo: string; conta: boolean }> = {
  CONFIRMED: { rotulo: "Pago (cartão, crédito a cair)", conta: true },
  RECEIVED: { rotulo: "Recebido", conta: true },
  RECEIVED_IN_CASH: { rotulo: "Recebido em dinheiro", conta: true },
  REFUND_REQUESTED: { rotulo: "Estorno pedido", conta: false },
  REFUND_IN_PROGRESS: { rotulo: "Estornando", conta: false },
  REFUNDED: { rotulo: "Estornado", conta: false },
  CHARGEBACK_REQUESTED: { rotulo: "Contestado", conta: false },
  CHARGEBACK_DISPUTE: { rotulo: "Em disputa", conta: false },
};

export interface LinhaPagamento {
  /** Dia do pagamento (AAAA-MM-DD), como o Asaas registrou. */
  data: string;
  valor: number;
  /** Valor depois das taxas do Asaas (nulo se a API não informou). */
  liquido: number | null;
  situacao: string;
  /** Falso para estornos e contestações: não somam e, em geral, não levam nota. */
  conta: boolean;
  nome: string | null;
  cpfCnpj: string | null;
  email: string | null;
  cobranca: string;
  fatura: string | null;
}

/**
 * Primeiro e último dia de um mês. Recebe: "AAAA-MM". Devolve: { de, ate } em AAAA-MM-DD, ou nulo se o texto não é um mês.
 */
export function intervaloDoMes(mes: string): { de: string; ate: string } | null {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(mes);
  if (!m) return null;
  const ultimo = new Date(Date.UTC(Number(m[1]), Number(m[2]), 0)).getUTCDate();
  return { de: `${mes}-01`, ate: `${mes}-${String(ultimo).padStart(2, "0")}` };
}

/** Mês corrente em São Paulo ("AAAA-MM"). Recebe: o instante. */
export function mesAtual(agora = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit" }).format(agora).slice(0, 7);
}

/** Os últimos `n` meses, do atual para trás ("AAAA-MM"). */
export function ultimosMeses(n: number, agora = new Date()): string[] {
  const [a, m] = mesAtual(agora).split("-").map(Number) as [number, number];
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(a, m - 1 - i, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}

async function getAsaas(cfg: ConfigAsaas, caminho: string, fazerFetch: typeof fetch): Promise<Record<string, unknown>> {
  const resp = await fazerFetch(`${cfg.api}${caminho}`, { headers: { access_token: cfg.chave, "User-Agent": "fechouporquanto" } });
  const texto = await resp.text();
  if (!resp.ok) throw new ErroAsaas(`Asaas recusou GET ${caminho.split("?")[0]} (HTTP ${resp.status}): ${texto.slice(0, 300)}`);
  return JSON.parse(texto) as Record<string, unknown>;
}

const texto = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const numero = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/**
 * Pagamentos do Premium num mês, com o pagador. Recebe: configuração do Asaas, o mês ("AAAA-MM"), os ids das
 * assinaturas do Premium no Asaas e, nos testes, um fetch falso. Devolve: as linhas por data (mais antiga primeiro)
 * e o total do que conta. Lança ErroAsaas se o Asaas recusar.
 */
export async function pagamentosDoMes(cfg: ConfigAsaas, mes: string, assinaturasPremium: ReadonlySet<string>, fazerFetch: typeof fetch = fetch): Promise<{ linhas: LinhaPagamento[]; total: number; liquido: number }> {
  const intervalo = intervaloDoMes(mes);
  if (!intervalo) throw new ErroAsaas(`Mês inválido: ${mes}`);
  const cobrancas: Record<string, unknown>[] = [];
  for (let pagina = 0; pagina < PAGINAS_MAX; pagina++) {
    const q = new URLSearchParams({ "paymentDate[ge]": intervalo.de, "paymentDate[le]": intervalo.ate, limit: String(PAGINA_ASAAS), offset: String(pagina * PAGINA_ASAAS) });
    const r = await getAsaas(cfg, `/payments?${q}`, fazerFetch);
    const dados = Array.isArray(r.data) ? (r.data as Record<string, unknown>[]) : [];
    cobrancas.push(...dados);
    if (!r.hasMore || dados.length === 0) break;
  }
  const doPremium = cobrancas.filter((c) => typeof c.subscription === "string" && assinaturasPremium.has(c.subscription));
  // Um pedido por pagador (não por cobrança): o mesmo assinante paga todo mês.
  const ids = [...new Set(doPremium.map((c) => texto(c.customer)).filter((x): x is string => !!x))];
  const pagadores = new Map(await Promise.all(ids.map(async (id) => [id, await getAsaas(cfg, `/customers/${encodeURIComponent(id)}`, fazerFetch)] as const)));
  const linhas = doPremium.map((c): LinhaPagamento => {
    const p = pagadores.get(texto(c.customer) ?? "");
    const s = SITUACAO[String(c.status)] ?? { rotulo: String(c.status), conta: false };
    return {
      data: texto(c.paymentDate) ?? texto(c.clientPaymentDate) ?? "",
      valor: numero(c.value) ?? 0, liquido: numero(c.netValue), situacao: s.rotulo, conta: s.conta,
      nome: texto(p?.name), cpfCnpj: texto(p?.cpfCnpj), email: texto(p?.email),
      cobranca: String(c.id), fatura: texto(c.invoiceUrl),
    };
  }).sort((a, b) => a.data.localeCompare(b.data) || a.cobranca.localeCompare(b.cobranca));
  const contam = linhas.filter((l) => l.conta);
  const soma = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) * 100) / 100;
  return { linhas, total: soma(contam.map((l) => l.valor)), liquido: soma(contam.map((l) => l.liquido ?? 0)) };
}

/** Campo de CSV (separador ";", como o Excel em português abre). Aspas quando precisa. */
const campo = (v: string | number | null) => {
  const t = v === null ? "" : typeof v === "number" ? v.toFixed(2).replace(".", ",") : v;
  return /[;"\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

/** Planilha dos pagamentos (CSV com ";" e BOM para o Excel ler os acentos). Recebe: as linhas. Devolve: o texto. */
export function csvDosPagamentos(linhas: LinhaPagamento[]): string {
  const cab = ["Data", "Valor", "Líquido", "Situação", "Nome", "CPF/CNPJ", "E-mail", "Cobrança no Asaas"];
  const corpo = linhas.map((l) => [l.data, l.valor, l.liquido, l.situacao, l.nome, l.cpfCnpj, l.email, l.cobranca].map(campo).join(";"));
  return `\uFEFF${[cab.join(";"), ...corpo].join("\r\n")}\r\n`;
}

/** Linhas por leitura de m2_assinaturas: abaixo do max_rows de 1.000 do PostgREST, que corta em silêncio. */
const ASSINATURAS_POR_LEITURA = 500;

/**
 * Tela do painel (admin): pagamentos do Premium no mês. Recebe: o mês ("AAAA-MM") e, nos testes, o banco e o fetch.
 * Devolve: as linhas, os totais e o CSV; ou { sem_asaas: true } quando ASAAS_API_KEY não está configurada.
 */
export async function carregarPagamentosDoMes(mes: string, db?: M2Client, cfg: ConfigAsaas | null = configAsaas(), fazerFetch: typeof fetch = fetch) {
  if (!cfg) return { sem_asaas: true as const };
  const banco = db ?? createServiceClient();
  const ids = new Set<string>();
  for (let de = 0; ; de += ASSINATURAS_POR_LEITURA) {
    const { data, error } = await banco.from("m2_assinaturas").select("asaas_assinatura_id")
      .not("asaas_assinatura_id", "is", null).order("id").range(de, de + ASSINATURAS_POR_LEITURA - 1);
    if (error) throw new Error(`Falha ao ler as assinaturas: ${error.message}`);
    for (const a of data ?? []) if (a.asaas_assinatura_id) ids.add(a.asaas_assinatura_id);
    if ((data?.length ?? 0) < ASSINATURAS_POR_LEITURA) break;
  }
  const r = await pagamentosDoMes(cfg, mes, ids, fazerFetch);
  return { sem_asaas: false as const, ...r, csv: csvDosPagamentos(r.linhas), producao: cfg.api.includes("api.asaas.com") };
}
