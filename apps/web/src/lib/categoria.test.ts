import { describe, expect, it } from "vitest";
import { CATEGORIAS_PAINEL, categoriaDoCorpo, ROTULO_CATEGORIA } from "./categoria";

describe("8.18: categoria de conta pelo painel (seção 5; regra 11.22)", () => {
  it("aceita só Básico e Pro; Admin e lixo são recusados", () => {
    expect(categoriaDoCorpo({ categoria: "basico" })).toBe("basico");
    expect(categoriaDoCorpo({ categoria: "pro" })).toBe("pro");
    expect(categoriaDoCorpo({ categoria: "admin" })).toBeNull();
    expect(categoriaDoCorpo({ categoria: "PRO" })).toBeNull();
    expect(categoriaDoCorpo({})).toBeNull();
    expect(categoriaDoCorpo(null)).toBeNull();
  });
  it("o seletor oferece Básico e Pro, com os rótulos de exibição", () => {
    expect(CATEGORIAS_PAINEL).toEqual(["basico", "pro"]);
    expect(ROTULO_CATEGORIA).toEqual({ basico: "Básico", pro: "Pro", admin: "Admin" });
  });
});
