// Formulário genérico do chat (épico 8.26; MCP Apps), portado do Reuna. Desenha o formulário que
// abrir_formulario_* descreveu, mostra e esconde campos pelas condições, valida o básico e chama
// salvar_<acao>. Quem grava é o clique da pessoa. Sem rede própria: tudo passa por callServerTool.
import type { App } from "@modelcontextprotocol/ext-apps";
import { COPY_FORMULARIO } from "../../src/lib/copy-formulario";
import { campoVisivel, valoresVisiveis, type Campo, type Formulario, type RespostaSalvar, type Valor } from "../../src/lib/formularios";
import { $, criarFormulario, el } from "../shared/app";
import { lembrar, lerLembranca, storageDaPagina } from "../shared/memoria";
import { errosLocais, inicial, reduzir, type Estado, type Evento } from "./state";

const t = COPY_FORMULARIO;
const storage = storageDaPagina();
let estado: Estado = inicial();
const ref: { app?: App } = {};
// Campos já montados (montados uma vez; depois só se atualiza o que muda, sem perder o foco).
const montados = new Map<string, { bloco: HTMLElement; erro: HTMLElement }>();

function despachar(e: Evento): void {
  estado = reduzir(estado, e);
  desenhar();
}

/** Monta um campo. Recebe: o campo e o valor inicial. */
function montarCampo(c: Campo, inicial: Valor | undefined): HTMLElement {
  const id = `campo-${c.nome}`;
  const erro = el("p", { id: `erro-${c.nome}`, className: "erro", hidden: true });
  const dica = c.dica ? el("p", { className: "rodape" }, c.dica) : null;
  let bloco: HTMLElement;

  if (c.tipo === "secao") {
    bloco = el("p", { className: "secao" }, c.rotulo);
  } else if (c.tipo === "texto" || c.tipo === "telefone" || c.tipo === "numero") {
    const input = el("input", {
      id, type: c.tipo === "telefone" ? "tel" : "text", autocomplete: "off",
      inputmode: c.tipo === "numero" ? "numeric" : c.tipo === "telefone" ? "tel" : undefined,
      value: typeof inicial === "string" ? inicial : "", "aria-describedby": erro.id,
    });
    if ("max" in c && c.tipo !== "numero" && c.max) input.maxLength = c.max;
    input.addEventListener("input", () => despachar({ tipo: "valor", nome: c.nome, valor: input.value }));
    bloco = el("div", { className: "campo" }, el("label", { for: id }, c.rotulo), input, ...(dica ? [dica] : []), erro);
  } else if (c.tipo === "select") {
    const select = el("select", { id, "aria-describedby": erro.id },
      el("option", { value: "" }, c.vazio ?? t.escolha),
      ...c.opcoes.map((o) => el("option", { value: o.valor, selected: o.valor === inicial }, o.dica ? `${o.rotulo} · ${o.dica}` : o.rotulo)));
    select.addEventListener("change", () => despachar({ tipo: "valor", nome: c.nome, valor: select.value }));
    bloco = el("div", { className: "campo" }, el("label", { for: id }, c.rotulo), select, ...(dica ? [dica] : []), erro);
  } else if (c.tipo === "radio") {
    const itens = c.opcoes.map((o) => {
      const input = el("input", { type: "radio", name: id, value: o.valor, checked: o.valor === inicial });
      input.addEventListener("change", () => despachar({ tipo: "valor", nome: c.nome, valor: o.valor }));
      return el("label", {}, input, el("span", {}, o.rotulo, ...(o.dica ? [" ", el("span", { className: "dica-opcao" }, o.dica)] : [])));
    });
    bloco = el("div", { className: "campo" }, el("fieldset", { className: "opcoes" }, el("legend", {}, c.rotulo), ...itens), ...(dica ? [dica] : []), erro);
  } else {
    const input = el("input", { id, type: "checkbox", checked: inicial === true });
    input.addEventListener("change", () => despachar({ tipo: "valor", nome: c.nome, valor: input.checked }));
    bloco = el("div", { className: "campo" }, el("label", { className: "marcar", for: id }, input, c.rotulo), ...(dica ? [dica] : []), erro);
  }
  montados.set(c.nome, { bloco, erro });
  return bloco;
}

function montar(form: Formulario): void {
  $("titulo").textContent = form.titulo;
  const avisos = $("avisos");
  avisos.replaceChildren(...(form.avisos ?? []).map((a) => el("p", {}, a)));
  avisos.hidden = !form.avisos?.length;
  const geral = el("p", { id: "erro-geral", className: "erro geral", role: "alert", hidden: true });
  const cancelar = el("button", { type: "button", id: "cancelar", className: "texto" }, t.cancelar);
  const salvar = el("button", { type: "submit", id: "salvar", className: "primario" }, form.botao);
  cancelar.addEventListener("click", cancelarFormulario);
  $<HTMLFormElement>("form").append(...form.campos.map((c) => montarCampo(c, form.valores[c.nome])), geral, el("div", { className: "acoes" }, cancelar, salvar));
}

/** Atualiza visibilidade, erros, travas e telas finais conforme o estado. */
function desenhar(): void {
  const s = estado;
  document.querySelector("main")!.setAttribute("aria-busy", String(s.fase === "carregando"));
  if (!s.form) return;
  const travado = s.fase !== "pronto";
  for (const c of s.form.campos) {
    const m = montados.get(c.nome);
    if (!m) continue;
    m.bloco.hidden = !campoVisivel(c, s.valores);
    const msg = s.erros[c.nome];
    m.erro.textContent = msg ?? "";
    m.erro.hidden = !msg;
    m.bloco.querySelectorAll("input, select").forEach((x) => {
      (x as HTMLInputElement).disabled = travado;
      x.setAttribute("aria-invalid", String(!!msg));
    });
  }
  const geral = document.getElementById("erro-geral");
  if (geral) {
    geral.textContent = s.erroGeral ?? "";
    geral.hidden = !s.erroGeral;
  }
  const salvar = document.getElementById("salvar") as HTMLButtonElement | null;
  if (salvar) {
    salvar.disabled = travado;
    salvar.textContent = s.fase === "salvando" ? t.salvando : s.form.botao;
  }
  $("form").hidden = s.fase === "sucesso" || s.fase === "cancelado";
  $("cancelado").hidden = s.fase !== "cancelado";
  $("cancelado").textContent = t.cancelado;
  $("sucesso").hidden = s.fase !== "sucesso";
  if (s.fase === "sucesso" && s.resposta) {
    $("sucesso-titulo").textContent = t.salvo;
    $("sucesso-resumo").textContent = s.resposta.resumo;
    const link = s.resposta.link;
    $("sucesso-link").hidden = !link;
    if (link) {
      $("abrir-link").textContent = link.rotulo;
      $("link-texto").textContent = link.url;
    }
  }
}

function cancelarFormulario(): void {
  if (estado.fase === "salvando") return;
  despachar({ tipo: "cancelar" });
  const id = estado.form?.formulario_id;
  if (id) lembrar(storage, id, { fase: "cancelado" });
  const app = ref.app;
  void app?.updateModelContext({ content: [{ type: "text", text: t.canceladoModelo(estado.form?.titulo ?? "") }] }).catch(() => undefined);
  void app?.requestTeardown().catch(() => undefined);
}

$("abrir-link").addEventListener("click", () => {
  const url = estado.resposta?.link?.url;
  if (url) void ref.app?.openLink({ url }).catch(() => undefined);
});

$<HTMLFormElement>("form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const form = estado.form;
  const app = ref.app;
  if (!form || estado.fase !== "pronto" || !app) return;
  despachar({ tipo: "salvar_inicio", erros: errosLocais(form.campos, estado.valores, t.obrigatorio) });
  if ((estado.fase as string) !== "salvando") return;
  let resposta: RespostaSalvar;
  try {
    const r = await app.callServerTool({ name: `salvar_${form.acao}`, arguments: { ...form.fixos, ...valoresVisiveis(form.campos, estado.valores) } });
    resposta = (r.structuredContent as RespostaSalvar | undefined) ?? { ok: false, erros: [{ campo: null, mensagem: t.inesperado }] };
  } catch {
    resposta = { ok: false, erros: [{ campo: null, mensagem: t.inesperado }] };
  }
  despachar({ tipo: "salvar_fim", resposta });
  if (resposta.ok) {
    lembrar(storage, form.formulario_id, { fase: "sucesso", resposta });
    const texto = resposta.link ? `${t.salvoModelo(resposta.resumo)} Link: ${resposta.link.url}` : t.salvoModelo(resposta.resumo);
    void app.updateModelContext({ content: [{ type: "text", text: texto }] }).catch(() => undefined);
  }
});

ref.app = criarFormulario((r) => {
  const form = r.structuredContent as Formulario | undefined;
  if (!form?.campos || estado.form) return;
  const l = lerLembranca(storage, form.formulario_id);
  despachar({ tipo: "formulario", form });
  montar(form);
  if (l) despachar(l.fase === "sucesso" ? { tipo: "lembranca", fase: "sucesso", resposta: l.resposta } : { tipo: "lembranca", fase: "cancelado" });
  desenhar();
});

desenhar();
