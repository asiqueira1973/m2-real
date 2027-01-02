// Calculadora de venda do chat (épico 8.38; regra 11.34; MCP Apps): rua ou bairro, apartamento e resultado na mesma tela.
// Sem rede própria: tudo passa por callServerTool, e quem calcula e confere a cota é o servidor.
import type { App } from "@modelcontextprotocol/ext-apps";
import { agruparMilhares, area, COPY_CALCULADORA, mesAno, reais, type Abertura, type Opcao, type PlantaCalculadora, type Recusa, type Resultado } from "../../src/lib/calculadora";
import { $, criarFormulario, el } from "../shared/app";
import { storageDaPagina } from "../shared/memoria";
import { argumentos, inicial, OUTRA_AREA, reduzir, regua, type Estado, type Evento, type Lembranca, type Valores } from "./state";

const t = COPY_CALCULADORA;
const storage = storageDaPagina();
const chave = (id: string) => `fechouporquanto:calculadora:${id}`;
const ref: { app?: App } = {};
let s: Estado = inicial();

function despachar(e: Evento): void {
  const antes = s;
  s = reduzir(s, e);
  // Digitar não redesenha a tela (o foco se perderia); só trocar o tamanho mostra ou esconde o campo de área.
  if (e.tipo === "valor" && e.campo !== "planta") {
    if (antes.erros[e.campo]) limparErro(e.campo);
    return;
  }
  desenhar();
  if (e.tipo === "valor") $("campo-planta")?.focus();
  else if (antes.etapa !== "carregando") focar(antes);
}

function limparErro(campo: keyof Valores): void {
  $(`erro-${campo}`)?.remove();
  $(`campo-${campo}`)?.removeAttribute("aria-invalid");
}

/** Depois de um passo ou de um erro, o foco vai para o que mudou (leitor de tela e teclado). */
function focar(antes: Estado): void {
  const comErro = Object.keys(s.erros)[0];
  if (comErro) $(`campo-${comErro}`)?.focus();
  else if (antes.etapa !== s.etapa) document.querySelector<HTMLElement>("[data-foco]")?.focus();
}

/** Chama uma ferramenta do servidor. Devolve: a resposta estruturada; falha de rede vira a recusa genérica. */
async function chamar<T>(name: string, args: Record<string, unknown>): Promise<T | Recusa> {
  const falha: Recusa = { ok: false, erros: [{ campo: null, mensagem: t.inesperado }] };
  try {
    const r = await ref.app!.callServerTool({ name, arguments: args });
    return (r.structuredContent as T | undefined) ?? falha;
  } catch {
    return falha;
  }
}

/** Busca o que foi digitado (confere o campo antes) ou um lugar já escolhido. */
async function buscar(args: Record<string, unknown>, digitado = false): Promise<void> {
  if (s.ocupado) return;
  despachar({ tipo: digitado ? "enviar" : "esperar" });
  if (s.ocupado) despachar({ tipo: "busca", resposta: await chamar("calculadora_buscar_local", args) });
}

async function calcular(): Promise<void> {
  if (s.ocupado) return;
  despachar({ tipo: "enviar" });
  if (!s.ocupado) return;
  despachar({ tipo: "calculo", resposta: await chamar("calcular_venda", argumentos(s)) });
  if (s.etapa !== "resultado" || !s.resultado) return;
  guardar();
  void ref.app?.updateModelContext({ content: [{ type: "text", text: t.modelo(s.resultado.resumo) }] }).catch(() => undefined);
}

/** O host remonta a tela com a resposta original quando a pessoa volta à conversa: o último resultado fica guardado. */
function guardar(): void {
  if (!s.id || !s.local || !s.resultado || !s.cota) return;
  const l: Lembranca = { local: s.local, valores: s.valores, resultado: s.resultado, cota: s.cota };
  try { storage?.setItem(chave(s.id), JSON.stringify(l)); } catch { /* armazenamento bloqueado: segue sem memória */ }
}
function lembranca(id: string): Lembranca | null {
  try {
    const l = JSON.parse(storage?.getItem(chave(id)) ?? "null") as Lembranca | null;
    return l?.resultado && l.local && l.valores && l.cota ? l : null;
  } catch {
    return null;
  }
}

// --- Desenho -----------------------------------------------------------------

const botao = (texto: string, className: string, aoClicar?: () => void) => {
  const b = el("button", { type: aoClicar ? "button" : "submit", className, disabled: s.ocupado }, texto);
  if (aoClicar) b.addEventListener("click", aoClicar);
  return b;
};

/** Campo de texto com rótulo, dica e erro. */
function campo(nome: keyof Valores, rotulo: string, o: { dica?: string; exemplo?: string; modo?: string; max?: number; foco?: boolean; aoSair?: (v: string) => string } = {}): HTMLElement {
  const erro = s.erros[nome];
  const input = el("input", {
    id: `campo-${nome}`, type: "text", autocomplete: "off", inputmode: o.modo, value: s.valores[nome], placeholder: o.exemplo ?? "", disabled: s.ocupado,
    "aria-invalid": erro ? "true" : undefined, "aria-describedby": erro ? `erro-${nome}` : undefined, "data-foco": o.foco ? "1" : undefined,
  });
  if (o.max) input.maxLength = o.max;
  input.addEventListener("input", () => despachar({ tipo: "valor", campo: nome, valor: input.value }));
  if (o.aoSair) input.addEventListener("blur", () => { input.value = o.aoSair!(input.value); s = { ...s, valores: { ...s.valores, [nome]: input.value } }; });
  return el("div", { className: "campo" }, el("label", { for: input.id }, rotulo), input, ...(o.dica ? [el("p", { className: "rodape" }, o.dica)] : []),
    ...(erro ? [el("p", { id: `erro-${nome}`, className: "erro", role: "alert" }, erro)] : []));
}

const geral = () => (s.geral ? [el("p", { className: "erro geral", role: "alert" }, s.geral)] : []);
const restam = () => { const m = s.cota && t.restam(s.cota); return m ? [el("p", { className: "rodape" }, m)] : []; };
function formulario(aoEnviar: () => void, ...filhos: HTMLElement[]): HTMLElement {
  const f = el("form", { noValidate: true }, ...filhos);
  f.addEventListener("submit", (ev) => { ev.preventDefault(); aoEnviar(); });
  return f;
}

/** Lista com rótulo e dica. Recebe: id, rótulo, opções [valor, texto], valor atual e o que fazer na troca. */
function lista(id: string, rotulo: string, opcoes: [string, string][], valor: string, aoTrocar: (v: string) => void, dica?: string, erro?: string): HTMLElement {
  const select = el("select", { id, disabled: s.ocupado, "aria-invalid": erro ? "true" : undefined }, ...opcoes.map(([v, texto]) => el("option", { value: v }, texto)));
  select.value = valor;
  select.addEventListener("change", () => aoTrocar(select.value));
  return el("div", { className: "campo" }, el("label", { for: id }, rotulo), select, ...(dica ? [el("p", { className: "rodape" }, dica)] : []), ...(erro ? [el("p", { className: "erro", role: "alert" }, erro)] : []));
}

function telaOnde(): HTMLElement[] {
  return [formulario(() => void buscar({ endereco: s.valores.endereco, bairro: s.valores.bairro }, true),
    campo("endereco", t.endereco, { exemplo: t.enderecoExemplo, dica: t.enderecoDica, max: 200, foco: true }),
    lista("campo-bairro", t.bairro, [["", t.bairroVazio], ...s.bairros.map((b): [string, string] => [b.slug, b.nome])], s.valores.bairro, (valor) => despachar({ tipo: "valor", campo: "bairro", valor }), undefined, s.erros.bairro),
    ...geral(), botao(s.ocupado ? t.buscando : t.continuar, "primario largo"), ...restam())];
}

function telaEscolha(): HTMLElement[] {
  const opcao = (o: Opcao) => {
    const b = botao("", "opcao", () => void buscar({ ...o.lugar }));
    b.append(o.rotulo, el("small", {}, o.detalhe));
    return b;
  };
  return [el("p", { className: "pergunta", tabIndex: -1, "data-foco": "1" }, t.escolha), el("div", { className: "lista" }, ...s.opcoes.map(opcao)), ...geral(),
    botao(t.procurarOutro, "texto", () => despachar({ tipo: "ir", etapa: "onde" }))];
}

const textoPlanta = (p: PlantaCalculadora) => `${area(p.area_privativa)}${p.quartos ? ` · ${p.quartos} ${p.quartos === 1 ? "quarto" : "quartos"}` : ""} · ${p.selo}`;

function telaDados(): HTMLElement[] {
  const l = s.local!;
  const noPredio = l.tipo === "predio";
  const campoArea = (foco: boolean) => campo("area", t.area, { dica: t.areaDica, modo: "decimal", max: 10, foco });
  return [formulario(() => void calcular(),
    el("div", { className: "predio" }, el("div", {}, l.rotulo, el("small", {}, l.detalhe)),
      el("div", { className: "trocas" }, ...(l.rua ? [botao(t.soRua, "texto", () => void buscar({ ...l.rua }))] : []), botao(t.outroEndereco, "texto", () => despachar({ tipo: "ir", etapa: "onde" })))),
    ...(s.aviso ? [el("div", { className: "avisos" }, el("p", {}, s.aviso))] : []),
    ...(noPredio ? [
      campo("unidade", t.unidade, { dica: t.unidadeDica, max: 20, foco: true }),
      ...(l.plantas.length ? [lista("campo-planta", t.planta, [["", t.plantaPadrao], ...l.plantas.map((p): [string, string] => [p.planta_id, textoPlanta(p)]), [OUTRA_AREA, t.outraArea]],
        s.valores.planta, (valor) => despachar({ tipo: "valor", campo: "planta", valor }), t.plantaDica, s.erros.planta)] : []),
      ...(s.valores.planta === OUTRA_AREA ? [campoArea(false)] : []),
    ] : [
      campoArea(true),
      ...(l.predios.length ? [lista("campo-predio", t.predio, [["", t.predioVazio], ...l.predios.map((p): [string, string] => [p.predio_id, p.rotulo])], "", (predio_id) => { if (predio_id) void buscar({ predio_id }); }, t.predioDica)] : []),
    ]),
    campo("preco", t.preco, { dica: t.precoDica, modo: "numeric", max: 20, aoSair: agruparMilhares }),
    ...geral(), botao(s.ocupado ? t.calculando : t.calcular, "primario largo"), ...restam())];
}

function desenhoRegua(r: Resultado): HTMLElement[] {
  const x = regua(r);
  const marca = (className: string, left: number, width?: number) => {
    const i = el("i", { className });
    i.style.left = `${left}%`;
    if (width !== undefined) i.style.width = `${width}%`;
    return i;
  };
  // O desenho repete o que o texto em volta já diz; o leitor de tela pula.
  return [el("div", { className: "regua", "aria-hidden": "true" }, marca("faixa", x.de, x.ate - x.de), marca("provavel", x.provavel), ...(x.pedido === null ? [] : [marca("pedido", x.pedido)]))];
}

function telaResultado(): HTMLElement[] {
  const r = s.resultado!;
  const geralSemPredio = s.local?.tipo !== "predio";
  const linha = (v: Resultado["vendas"][number]) => el("tr", {}, el("td", {}, mesAno(v.data), ...(v.endereco ? [el("small", {}, v.endereco)] : [])),
    el("td", {}, v.area_privativa === null ? "—" : area(v.area_privativa), el("small", {}, v.selo_area)),
    el("td", {}, reais(v.valor_total), ...(v.m2_privativo_corrigido === null ? [] : [el("small", {}, `${reais(v.m2_privativo_corrigido)}/m²`)])));
  return [
    el("div", { className: "predio" }, el("div", {}, r.nome ? `${r.nome} · ${r.endereco}` : r.endereco, el("small", {}, r.bairro ?? ""))),
    el("p", { className: "rotulo" }, t.provavel),
    el("p", { className: "preco", tabIndex: -1, "data-foco": "1" }, reais(r.preco_provavel)),
    el("p", { className: "linha" }, t.faixa(r.faixa_min, r.faixa_max)),
    ...desenhoRegua(r),
    ...(r.preco_pedido === null ? [] : [el("p", { className: "linha" }, t.pedido(r.preco_pedido, r.diferenca_pedido_pct ?? 0))]),
    ...(r.preco_anuncio_sugerido === null ? [] : [el("p", { className: "linha" }, t.anuncio(r.preco_anuncio_sugerido))]),
    el("p", { className: "linha" }, `${reais(r.m2_privativo)}/m², com ${area(r.area_privativa)} de área privativa (${r.selo_area}).`),
    el("p", { className: "linha" }, el("strong", {}, `${t.confianca[r.confianca]}.`), ` ${r.motivo_confianca}`),
    ...(geralSemPredio ? [el("p", { className: "linha" }, r.predio_dominante ? t.dominante(r.predio_dominante, r.n_vendas) : t.geral)] : []),
    ...(r.notas.length ? [el("div", { className: "avisos notas" }, ...r.notas.map((n) => el("p", {}, n)))] : []),
    ...(r.vendas.length ? [
      el("p", { className: "secao" }, t.vendas[r.nivel]),
      el("table", { className: "vendas" }, el("thead", {}, el("tr", {}, el("th", {}, "Data"), el("th", {}, "Área"), el("th", {}, "Valor"))), el("tbody", {}, ...r.vendas.map(linha))),
      el("p", { className: "miudo" }, `${t.quantas(r.vendas.length, r.n_vendas)} ${t.corrigido(r.ipca_referencia)}`),
    ] : []),
    el("p", { className: "miudo" }, r.aviso),
    el("div", { className: "fim" }, botao(s.local?.tipo === "rua" && s.local.predios.length ? t.informarPredio : t.mudar, "secundario", () => despachar({ tipo: "ir", etapa: "dados" })), botao(t.nova, "primario", () => despachar({ tipo: "ir", etapa: "onde" }))),
    ...restam(),
  ];
}

function desenhar(): void {
  document.querySelector("main")!.setAttribute("aria-busy", String(s.etapa === "carregando" || s.ocupado));
  const telas: Record<Estado["etapa"], () => HTMLElement[]> = {
    carregando: () => [], indisponivel: geral, onde: telaOnde, escolha: telaEscolha, dados: telaDados, resultado: telaResultado,
  };
  $("tela").replaceChildren(...telas[s.etapa]());
}

$("cabecalho").append(el("h1", {}, t.titulo), el("p", {}, t.subtitulo));
ref.app = criarFormulario((r) => {
  const resposta = r.structuredContent as Abertura | Recusa | undefined;
  if (!resposta || s.etapa !== "carregando") return;
  despachar({ tipo: "abrir", resposta });
  const l = s.id ? lembranca(s.id) : null;
  if (l) despachar({ tipo: "lembrar", lembranca: l });
});
desenhar();
