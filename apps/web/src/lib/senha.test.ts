// Bug de 30/11/2026: a troca de senha recusada por "same_password" mostrava "Peça um link novo.",
// e a pessoa achava que o link estava quebrado. A mensagem tem de dizer o motivo (seção 15).
import { describe, expect, it } from "vitest";
import { mensagemErroTrocaSenha } from "./senha";

describe("seção 6.1: mensagem da troca de senha", () => {
  it("senha igual à atual: diz que precisa ser diferente, sem pedir link novo", () => {
    const m = mensagemErroTrocaSenha({ code: "same_password" });
    expect(m).toBe("A senha nova precisa ser diferente da atual.");
  });
  it("senha fraca: pede uma senha mais forte", () => {
    expect(mensagemErroTrocaSenha({ code: "weak_password" })).toBe("Senha fraca. Use uma senha mais longa, com letras e números.");
  });
  it("sessão do link vencida ou ausente: pede link novo", () => {
    expect(mensagemErroTrocaSenha({ code: "session_not_found" })).toBe("O link expirou. Peça um link novo.");
    expect(mensagemErroTrocaSenha({ code: undefined })).toBe("Não foi possível trocar a senha. Peça um link novo.");
  });
});
