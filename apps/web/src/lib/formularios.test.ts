// Épico 8.26: contrato do formulário do chat e o estado do formulário (ui/formulario/state.ts).
import { describe, expect, it } from "vitest";
import { errosLocais, inicial, reduzir } from "../../ui/formulario/state";
import { campoVisivel, valoresVisiveis, type Campo, type Formulario } from "./formularios";

const campos: Campo[] = [
  { tipo: "secao", nome: "s", rotulo: "Seção" },
  { tipo: "radio", nome: "publico", rotulo: "Para quem", obrigatorio: true, opcoes: [{ valor: "comprador", rotulo: "C" }, { valor: "proprietario", rotulo: "P" }] },
  { tipo: "numero", nome: "preco", rotulo: "Preço", obrigatorio: true, mostrarSe: [{ campo: "publico", igual: "proprietario" }] },
  { tipo: "texto", nome: "nome", rotulo: "Nome", obrigatorio: true },
];
const form: Formulario = { formulario_id: "f", acao: "relatorio", titulo: "T", campos, valores: { publico: "comprador" }, botao: "Gerar" };

describe("formulário do chat (8.26)", () => {
  it("campo condicional e valores só dos campos visíveis (seção não manda valor)", () => {
    expect(campoVisivel(campos[2]!, { publico: "comprador" })).toBe(false);
    expect(valoresVisiveis(campos, { publico: "comprador", preco: "10", nome: "Ana", s: "x" })).toEqual({ publico: "comprador", nome: "Ana" });
  });
  it("obrigatório escondido não bloqueia; visível e vazio sim", () => {
    expect(errosLocais(campos, { publico: "comprador" }, "Preencha")).toEqual({ nome: "Preencha" });
    expect(errosLocais(campos, { publico: "proprietario", nome: "Ana" }, "Preencha")).toEqual({ preco: "Preencha" });
  });
  it("salvar: erros do servidor voltam aos campos; sucesso trava (sem segundo relatório no segundo clique)", () => {
    let s = reduzir(inicial(), { tipo: "formulario", form });
    s = reduzir(s, { tipo: "valor", nome: "nome", valor: "Ana" });
    s = reduzir(s, { tipo: "salvar_inicio", erros: {} });
    expect(s.fase).toBe("salvando");
    s = reduzir(s, { tipo: "salvar_fim", resposta: { ok: false, erros: [{ campo: "nome", mensagem: "x" }, { campo: null, mensagem: "geral" }] } });
    expect([s.fase, s.erros, s.erroGeral]).toEqual(["pronto", { nome: "x" }, "geral"]);
    s = reduzir(reduzir(s, { tipo: "salvar_inicio", erros: {} }), { tipo: "salvar_fim", resposta: { ok: true, resumo: "ok", link: { rotulo: "Abrir", url: "u" } } });
    expect(s.fase).toBe("sucesso");
    expect(reduzir(s, { tipo: "salvar_inicio", erros: {} })).toBe(s);
    expect(reduzir(s, { tipo: "cancelar" })).toBe(s);
  });
});
