// Estado puro da calculadora de venda (épico 8.38), testável sem navegador:
// carregando → onde ⇄ escolha → dados → resultado → (dados | onde). `ocupado` trava a tela durante uma chamada.
import { COPY_CALCULADORA, type Abertura, type Cota, type Local, type Opcao, type Recusa, type RespostaBusca, type RespostaCalculo, type Resultado } from "../../src/lib/calculadora";

export type Etapa = "carregando" | "indisponivel" | "onde" | "escolha" | "dados" | "resultado";
/** Valor da lista de tamanhos para "Outro tamanho". */
export const OUTRA_AREA = "outra";
export type Valores = { endereco: string; bairro: string; unidade: string; planta: string; area: string; preco: string };
export type Estado = {
  etapa: Etapa; ocupado: boolean; id: string | null; bairros: Abertura["bairros"];
  local: Local | null; opcoes: Opcao[]; valores: Valores; aviso: string | null;
  /** Erros por campo da tela e a mensagem geral. */
  erros: Partial<Record<keyof Valores, string>>; geral: string | null;
  cota: Cota | null; resultado: Resultado | null;
};
export type Lembranca = { local: Local; valores: Valores; resultado: Resultado; cota: Cota };
export type Evento =
  | { tipo: "abrir"; resposta: Abertura | Recusa }
  | { tipo: "lembrar"; lembranca: Lembranca }
  | { tipo: "valor"; campo: keyof Valores; valor: string }
  | { tipo: "enviar" }
  | { tipo: "esperar" }
  | { tipo: "busca"; resposta: RespostaBusca }
  | { tipo: "calculo"; resposta: RespostaCalculo }
  | { tipo: "ir"; etapa: "onde" | "dados" };

const VAZIO: Valores = { endereco: "", bairro: "", unidade: "", planta: "", area: "", preco: "" };
export const inicial = (): Estado => ({
  etapa: "carregando", ocupado: false, id: null, bairros: [], local: null, opcoes: [], valores: VAZIO, aviso: null, erros: {}, geral: null, cota: null, resultado: null,
});

/** Nome do campo no servidor → campo da tela. */
const CAMPOS: Record<string, keyof Valores> = { endereco: "endereco", bairro: "bairro", unidade: "unidade", planta_id: "planta", area_privativa: "area", preco_pedido: "preco" };
const ETAPA_DO_CAMPO: Record<keyof Valores, Etapa> = { endereco: "onde", bairro: "onde", unidade: "dados", planta: "dados", area: "dados", preco: "dados" };

/** Passo que corresponde ao que a busca achou. */
const passo = (b: { local: Local | null; opcoes: Opcao[] }): Etapa => (b.local ? "dados" : b.opcoes.length ? "escolha" : "onde");

/**
 * Tamanho ao trocar de lugar: no prédio, a área já digitada vira a planta dela, se existir, ou "Outro tamanho"; prédio sem
 * planta com área pede a área. Fora do prédio, a planta some e a área vale sozinha (a da planta escolhida, se havia).
 */
function tamanho(local: Local | null, v: Valores, antes: Local | null): Pick<Valores, "planta" | "area"> {
  const escolhida = antes?.plantas.find((p) => p.planta_id === v.planta);
  const area = escolhida ? String(escolhida.area_privativa).replace(".", ",") : v.area;
  if (local?.tipo !== "predio") return { planta: "", area };
  const igual = area && local.plantas.find((p) => p.area_privativa === Number(area.replace(",", ".")));
  if (igual) return { planta: igual.planta_id, area: "" };
  return area || !local.plantas.length ? { planta: OUTRA_AREA, area } : { planta: "", area: "" };
}

/** Mostra a recusa no campo dela, se ele está na tela; senão, como mensagem geral. */
function comErros(s: Estado, r: Recusa): Estado {
  const erros: Estado["erros"] = {};
  const gerais: string[] = [];
  let valores = s.valores;
  for (const e of r.erros) {
    const campo = e.campo ? CAMPOS[e.campo] : undefined;
    if (campo && ETAPA_DO_CAMPO[campo] === s.etapa) erros[campo] = e.mensagem;
    else gerais.push(e.mensagem);
    // No prédio, o campo de área só aparece com "Outro tamanho".
    if (campo === "area" && s.local?.tipo === "predio") valores = { ...valores, planta: OUTRA_AREA };
  }
  return { ...s, ocupado: false, valores, erros, geral: gerais.join(" ") || null };
}

/** Recebe: estado e evento. Devolve: o estado seguinte. */
export function reduzir(s: Estado, e: Evento): Estado {
  switch (e.tipo) {
    case "abrir": {
      if (s.etapa !== "carregando") return s;
      const r = e.resposta;
      if (!r.ok) return { ...s, etapa: "indisponivel", geral: r.erros.map((x) => x.mensagem).join(" ") };
      const valores = { ...VAZIO, ...r.valores };
      const etapa = passo(r);
      return {
        ...s, etapa, id: r.calculadora_id, bairros: r.bairros, local: r.local, opcoes: r.opcoes, cota: r.cota, valores: { ...valores, ...tamanho(r.local, valores, null) },
        aviso: etapa === "onde" ? null : r.aviso, erros: etapa === "onde" && r.aviso ? { endereco: r.aviso } : {},
      };
    }
    case "lembrar":
      return { ...s, ...e.lembranca, etapa: "resultado", aviso: null, erros: {}, geral: null };
    case "valor": {
      if (s.ocupado) return s;
      const { [e.campo]: _fora, ...erros } = s.erros;
      return { ...s, valores: { ...s.valores, [e.campo]: e.valor }, erros };
    }
    case "enviar": {
      if (s.ocupado) return s;
      const erros = errosLocais(s);
      return Object.keys(erros).length ? { ...s, erros, geral: null } : { ...s, ocupado: true, erros: {}, geral: null };
    }
    // Troca de lugar sem conferir os campos do passo (escolher o prédio na lista, voltar para a rua).
    case "esperar":
      return s.ocupado ? s : { ...s, ocupado: true, erros: {}, geral: null };
    case "busca": {
      if (!s.ocupado) return s;
      if (!e.resposta.ok) return comErros(s, e.resposta);
      const { local, opcoes, aviso } = e.resposta;
      return { ...s, ocupado: false, etapa: passo(e.resposta), local, opcoes, aviso, valores: { ...s.valores, ...tamanho(local, s.valores, s.local), ...(local?.tipo === "predio" ? {} : { unidade: "" }) } };
    }
    case "calculo":
      if (!s.ocupado) return s;
      if (!e.resposta.ok) return comErros(s, e.resposta);
      return { ...s, ocupado: false, etapa: "resultado", aviso: null, resultado: e.resposta.resultado, cota: e.resposta.cota };
    case "ir":
      if (s.ocupado) return s;
      if (e.etapa === "dados") return { ...s, etapa: "dados", erros: {}, geral: null };
      return { ...s, etapa: "onde", local: null, opcoes: [], resultado: null, aviso: null, erros: {}, geral: null, valores: VAZIO };
  }
}

/** Conferência local (o servidor revalida tudo): rua ou bairro; sem prédio ou com "Outro tamanho", a área. */
function errosLocais(s: Estado): Estado["erros"] {
  const v = s.valores;
  if (s.etapa === "onde" && !v.endereco.trim() && !v.bairro) return { endereco: COPY_CALCULADORA.obrigatorioEndereco };
  if (s.etapa === "dados" && !v.area.trim()) {
    const noPredio = s.local?.tipo === "predio";
    // No prédio, a área pode vir do número do apartamento.
    if (!noPredio || (v.planta === OUTRA_AREA && !v.unidade.trim())) return { area: COPY_CALCULADORA.obrigatorioArea };
  }
  return {};
}

/** Argumentos de calcular_venda. Recebe: o estado com o lugar. Devolve: só o que foi preenchido e está na tela. */
export function argumentos(s: Estado): Record<string, string> {
  const v = s.valores;
  const noPredio = s.local?.tipo === "predio";
  const comArea = !noPredio || v.planta === OUTRA_AREA;
  return Object.fromEntries(Object.entries({
    ...s.local?.lugar, unidade: noPredio ? v.unidade.trim() : "", planta_id: comArea ? "" : v.planta, area_privativa: comArea ? v.area.trim() : "", preco_pedido: v.preco.trim(),
  }).filter(([, x]) => x !== ""));
}

/** Posições (0 a 100) da régua do resultado. Recebe: o resultado. Devolve: início e fim da faixa, preço provável e pedido (nulo sem pedido). */
export function regua(r: Pick<Resultado, "faixa_min" | "faixa_max" | "preco_provavel" | "preco_pedido">) {
  const pontos = [r.faixa_min, r.faixa_max, r.preco_provavel, ...(r.preco_pedido === null ? [] : [r.preco_pedido])];
  const min = Math.min(...pontos);
  const vao = Math.max(...pontos) - min;
  // Uma folga de 10% em cada ponta, para a faixa não encostar nas bordas; sem variação, tudo no meio.
  const x = (v: number) => (vao === 0 ? 50 : 10 + ((v - min) / vao) * 80);
  return { de: x(r.faixa_min), ate: x(r.faixa_max), provavel: x(r.preco_provavel), pedido: r.preco_pedido === null ? null : x(r.preco_pedido) };
}
