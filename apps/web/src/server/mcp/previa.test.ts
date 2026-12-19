// Épico 8.26: token HMAC da prévia do assistente sem formulário.
import { describe, expect, it } from "vitest";
import { PREVIA_SEGUNDOS } from "@m2-real/ingestao/regras";
import { conferirTokenDePrevia, emitirTokenDePrevia, jsonCanonico, segredoDaPrevia } from "./previa";

const S = "x".repeat(40);
const dados = { b: 1, a: { d: [1, 2], c: "ok" } };

describe("token da prévia (8.26)", () => {
  it("vale para o mesmo token, ação e dados (a ordem das chaves não importa)", () => {
    const t = emitirTokenDePrevia(S, "tok", "registrar_relatorio", dados, 1000);
    expect(conferirTokenDePrevia(S, "tok", "registrar_relatorio", { a: { c: "ok", d: [1, 2] }, b: 1 }, t, 1001)).toBe("ok");
  });
  it("dado, ação ou token OAuth diferentes: divergente; depois do prazo: vencido; texto qualquer: malformado", () => {
    const t = emitirTokenDePrevia(S, "tok", "registrar_relatorio", dados, 1000);
    expect(conferirTokenDePrevia(S, "tok", "registrar_relatorio", { ...dados, b: 2 }, t, 1001)).toBe("divergente");
    expect(conferirTokenDePrevia(S, "outro", "registrar_relatorio", dados, t, 1001)).toBe("divergente");
    expect(conferirTokenDePrevia(S, "tok", "registrar_relatorio", dados, t, 1000 + PREVIA_SEGUNDOS)).toBe("vencido");
    expect(conferirTokenDePrevia(S, "tok", "registrar_relatorio", dados, "abc", 1001)).toBe("malformado");
    expect(conferirTokenDePrevia(S, "tok", "registrar_relatorio", dados, undefined, 1001)).toBe("malformado");
  });
  it("campo indefinido não muda o texto canônico (o zod omite opcionais vazios)", () => {
    expect(jsonCanonico({ a: 1, b: undefined })).toBe(jsonCanonico({ a: 1 }));
  });
  it("segredo: o próprio com 32+ caracteres; senão derivado da chave de serviço; sem nenhum, erro", () => {
    expect(segredoDaPrevia({ MCP_PREVIEW_SECRET: S } as unknown as NodeJS.ProcessEnv)).toBe(S);
    const derivado = segredoDaPrevia({ MCP_PREVIEW_SECRET: "curto", SUPABASE_SERVICE_ROLE_KEY: "chave" } as unknown as NodeJS.ProcessEnv);
    expect(derivado).toMatch(/^[0-9a-f]{64}$/);
    expect(derivado).not.toContain("chave");
    expect(() => segredoDaPrevia({} as unknown as NodeJS.ProcessEnv)).toThrow();
  });
});
