/** Verificação de domínio da OpenAI: a resposta precisa ser só o código, em texto puro. */
import { describe, expect, it } from "vitest";
import { GET } from "./route";

describe("GET /.well-known/openai-apps-challenge", () => {
  it("devolve só o código, sem espaço, quebra de linha nem JSON", async () => {
    const r = GET();
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(await r.text()).toBe("LNdQkY81VodyvHQIr0L4pmD_fvgPx4fsjPM7cq4xM4s");
  });
});
