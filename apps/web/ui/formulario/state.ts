// Estado puro do formulário do chat (épico 8.26), portado do Reuna e testável sem navegador:
// pronto ⇄ salvando → sucesso | (erro → pronto); cancelado. Sucesso e cancelado travam: não há segundo
// clique (evita gerar dois relatórios).
import { campoVisivel, type Campo, type ErroDeCampo, type Formulario, type RespostaSalvar, type Valores } from "../../src/lib/formularios";

export type Fase = "carregando" | "pronto" | "salvando" | "sucesso" | "cancelado";
export type Estado = {
  fase: Fase;
  form: Formulario | null;
  valores: Valores;
  erros: Record<string, string>;
  erroGeral: string | null;
  resposta: (RespostaSalvar & { ok: true }) | null;
};

export const inicial = (): Estado => ({ fase: "carregando", form: null, valores: {}, erros: {}, erroGeral: null, resposta: null });

export type Evento =
  | { tipo: "formulario"; form: Formulario }
  | { tipo: "valor"; nome: string; valor: Valores[string] }
  | { tipo: "salvar_inicio"; erros: Record<string, string> }
  | { tipo: "salvar_fim"; resposta: RespostaSalvar }
  | { tipo: "cancelar" }
  | { tipo: "lembranca"; fase: "sucesso" | "cancelado"; resposta?: RespostaSalvar & { ok: true } };

/** Recebe: estado e evento. Devolve: o estado seguinte. */
export function reduzir(s: Estado, e: Evento): Estado {
  if (s.fase === "sucesso" || s.fase === "cancelado") return s;
  switch (e.tipo) {
    case "formulario":
      return { ...s, form: e.form, valores: { ...e.form.valores }, fase: "pronto" };
    case "valor": {
      if (s.fase !== "pronto") return s;
      const erros = Object.fromEntries(Object.entries(s.erros).filter(([k]) => k !== e.nome));
      return { ...s, valores: { ...s.valores, [e.nome]: e.valor }, erros, erroGeral: null };
    }
    case "salvar_inicio":
      if (s.fase !== "pronto") return s;
      return Object.keys(e.erros).length ? { ...s, erros: e.erros } : { ...s, fase: "salvando", erros: {}, erroGeral: null };
    case "salvar_fim":
      if (s.fase !== "salvando") return s;
      if (e.resposta.ok) return { ...s, fase: "sucesso", resposta: e.resposta };
      return { ...s, fase: "pronto", ...espalharErros(e.resposta.erros) };
    case "cancelar":
      return s.fase === "salvando" ? s : { ...s, fase: "cancelado" };
    case "lembranca":
      return { ...s, fase: e.fase, resposta: e.resposta ?? null };
  }
}

/** Erros do servidor: os de campo vão para baixo do campo; o resto vira a mensagem geral. */
function espalharErros(lista: ErroDeCampo[]): Pick<Estado, "erros" | "erroGeral"> {
  const erros: Record<string, string> = {};
  const gerais: string[] = [];
  for (const e of lista) {
    if (e.campo) erros[e.campo] = e.mensagem;
    else gerais.push(e.mensagem);
  }
  return { erros, erroGeral: gerais.join(" ") || null };
}

/** Validação local (conveniência; o servidor revalida tudo): obrigatórios visíveis. Devolve: erros por campo. */
export function errosLocais(campos: Campo[], valores: Valores, mensagem: string): Record<string, string> {
  const erros: Record<string, string> = {};
  for (const c of campos) {
    if (c.tipo === "secao" || !c.obrigatorio || !campoVisivel(c, valores)) continue;
    const v = valores[c.nome];
    if (v === undefined || v === "" || v === false) erros[c.nome] = mensagem;
  }
  return erros;
}
