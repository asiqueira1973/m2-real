/**
 * Contrato entre o servidor MCP e a calculadora de venda do chat (épico 8.38; regra 11.34; MCP Apps), com os textos e
 * os formatos dela. Sem zod e sem "server-only": a tela (ui/calculadora, no navegador) importa este arquivo.
 */
import type { ErroDeCampo } from "./formularios";

/** Uma planta do prédio, com a área privativa e o selo dela (princípio 1). */
export type PlantaCalculadora = { planta_id: string; area_privativa: number; selo: string; quartos: number | null };
/** O que identifica um lugar no servidor: o prédio, a rua num bairro ou só o bairro. */
export type Lugar = { predio_id: string } | { logradouro: string; bairro: string } | { bairro: string };
/** Lugar parecido com o que foi digitado, para a pessoa escolher. */
export type Opcao = { lugar: Lugar; rotulo: string; detalhe: string };
/**
 * O lugar da conta. Só bairro ou rua: a estimativa é geral e pede o tamanho. Na rua, `predios` deixa a pessoa dizer o
 * prédio, se souber; no prédio, `plantas` são os tamanhos dele e `rua` é o caminho de volta para a conta geral.
 */
export type Local = Opcao & { tipo: "bairro" | "rua" | "predio"; predios: { predio_id: string; rotulo: string }[]; plantas: PlantaCalculadora[]; rua: Lugar | null };
/** Cota do mês (11.34); limite nulo na conta Admin. */
export type Cota = { usados: number; limite: number | null };
export type Recusa = { ok: false; erros: ErroDeCampo[] };

/** Resposta da busca: o lugar (um só casou) ou as opções; `aviso` diz quando a busca ficou mais geral do que o digitado. */
export type RespostaBusca = { ok: true; local: Local | null; opcoes: Opcao[]; aviso: string | null } | Recusa;
/** O que abrir_calculadora_venda devolve: a tela já no passo certo. */
export type Abertura = {
  ok: true; calculadora_id: string; bairros: { slug: string; nome: string }[]; local: Local | null; opcoes: Opcao[]; aviso: string | null; cota: Cota;
  valores: { endereco: string; bairro: string; unidade: string; area: string; preco: string };
};

/** `endereco`: só nas contas da rua e do bairro, em que cada venda é de um prédio. */
export type VendaCalculadora = { data: string; endereco?: string; valor_total: number; area_privativa: number | null; selo_area: string; m2_privativo_corrigido: number | null };
export type Resultado = {
  endereco: string; bairro: string | null; nome: string | null;
  preco_provavel: number; faixa_min: number; faixa_max: number;
  area_privativa: number; selo_area: string; m2_privativo: number;
  nivel: "mesma_planta" | "mesmo_predio" | "comparaveis_bairro" | "mesma_rua" | "mesmo_bairro"; n_vendas: number;
  confianca: "alta" | "media" | "baixa"; motivo_confianca: string;
  preco_pedido: number | null; diferenca_pedido_pct: number | null; posicao_pedido: "acima_da_faixa" | "abaixo_da_faixa" | "dentro_da_faixa" | null;
  preco_anuncio_sugerido: number | null;
  /** Sem prédio informado: o prédio que tem mais da metade das vendas da conta, se houver. */
  predio_dominante: { endereco: string; vendas: number } | null;
  /** O que a pessoa precisa saber da conta (ex.: apartamento não achado, área ainda estimada). */
  notas: string[];
  vendas: VendaCalculadora[]; ipca_referencia: string | null; aviso: string; resumo: string;
};
export type RespostaCalculo = { ok: true; resultado: Resultado; cota: Cota } | Recusa;

const inteiro = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const umaCasa = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** 1500000 → "R$ 1.500.000". */
export const reais = (v: number) => `R$ ${inteiro.format(v)}`;
/** 72.5 → "72,5 m²". */
export const area = (v: number) => `${umaCasa.format(v)} m²`;
/** "2026-03-14" → "mar/2026". */
export const mesAno = (d: string) => `${MESES[Number(d.slice(5, 7)) - 1]}/${d.slice(0, 4)}`;
/** Agrupa os milhares do preço digitado ("1500000" → "1.500.000"); o que não é só dígito fica como está. */
export function agruparMilhares(t: string): string {
  const limpo = t.replace(/r\$|\s|\./gi, "");
  return /^\d+$/.test(limpo) ? inteiro.format(Number(limpo)) : t;
}

/** Textos da tela (seção 15). */
export const COPY_CALCULADORA = {
  titulo: "Calculadora de venda",
  subtitulo: "Quanto vale o apartamento, pelas vendas registradas na Prefeitura.",
  endereco: "Rua",
  enderecoDica: "Com o número do prédio, se souber. Em branco, a conta é do bairro todo.",
  enderecoExemplo: "Ex.: Alameda Jauaperi",
  bairro: "Bairro",
  bairroVazio: "Não sei ou tanto faz",
  continuar: "Continuar",
  buscando: "Buscando…",
  escolha: "Qual destes é o lugar?",
  outroEndereco: "Trocar",
  procurarOutro: "Procurar outro endereço",
  predio: "Prédio (opcional)",
  predioDica: "Se souber o número, a conta usa as vendas do próprio prédio.",
  predioVazio: "Não sei o prédio",
  soRua: "Usar só a rua",
  unidade: "Número do apartamento (opcional)",
  unidadeDica: "Com o número, a conta usa a planta certa.",
  planta: "Tamanho do apartamento",
  plantaDica: "Usado quando o número não é informado ou não é achado.",
  plantaPadrao: "O mais comum do prédio",
  outraArea: "Outro tamanho",
  area: "Área privativa (m²)",
  areaDica: "A área do anúncio ou da matrícula, sem a parte comum.",
  preco: "Preço pedido (opcional)",
  precoDica: "Para comparar com o preço provável.",
  calcular: "Calcular preço",
  calculando: "Calculando…",
  provavel: "Preço provável de venda",
  faixa: (min: number, max: number) => `Faixa: de ${reais(min)} a ${reais(max)}`,
  confianca: { alta: "Confiança alta", media: "Confiança média", baixa: "Confiança baixa" },
  pedido: (pedido: number, pct: number) => `Pedido de ${reais(pedido)}: ${pct === 0 ? "igual ao preço provável" : `${umaCasa.format(Math.abs(pct))}% ${pct > 0 ? "acima" : "abaixo"} do preço provável`}.`,
  anuncio: (v: number) => `Para anunciar: cerca de ${reais(v)}, pela diferença média entre pedido e fechado.`,
  vendas: { mesma_planta: "Vendas da mesma planta", mesmo_predio: "Vendas do mesmo prédio, de tamanho parecido", comparaveis_bairro: "Vendas de prédios parecidos do bairro", mesma_rua: "Vendas na mesma rua, de tamanho parecido", mesmo_bairro: "Vendas no bairro, de tamanho parecido" },
  quantas: (mostradas: number, total: number) => (mostradas < total ? `As ${mostradas} mais recentes de ${total} usadas na conta.` : `As ${total} usadas na conta.`),
  corrigido: (mes: string | null) => (mes ? `O valor é o declarado na venda; o m² está corrigido pelo IPCA até ${mesAno(`${mes}-01`)}.` : "O valor é o declarado na venda."),
  mudar: "Mudar os dados",
  informarPredio: "Informar o prédio",
  geral: "Estimativa geral, com prédios de idades e padrões diferentes. Com o prédio, a conta fica mais precisa.",
  dominante: (p: { endereco: string; vendas: number }, total: number) =>
    `${p.vendas === total ? `As ${total}` : `${p.vendas} das ${total}`} vendas são do mesmo prédio: ${p.endereco}. Se o seu for outro, informe o prédio para uma conta mais precisa.`,
  nova: "Calcular outro",
  restam: (c: Cota) => {
    if (c.limite === null) return null;
    const n = Math.max(0, c.limite - c.usados);
    return n === 0 ? "Você usou todos os cálculos deste mês." : `Você ainda pode calcular ${n} ${n === 1 ? "preço" : "preços"} este mês.`;
  },
  obrigatorioEndereco: "Digite a rua ou escolha o bairro.",
  obrigatorioArea: "Escreva a área em m².",
  inesperado: "Não foi possível concluir agora. Tente de novo.",
  modelo: (resumo: string) => `A pessoa calculou na calculadora de venda do Fechou por Quanto. Resultado:\n${resumo}`,
} as const;
