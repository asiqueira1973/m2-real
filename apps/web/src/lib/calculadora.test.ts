// Épico 8.38 (regra 11.34): estado da tela da calculadora, do lugar ao resultado.
import { describe, expect, it } from "vitest";
import { argumentos, inicial, OUTRA_AREA, reduzir, regua, type Estado } from "../../ui/calculadora/state";
import type { Abertura, Local, Resultado } from "./calculadora";

const PLANTAS = [{ planta_id: "p98", area_privativa: 98, selo: "Calibrada", quartos: 3 }, { planta_id: "p40", area_privativa: 40.5, selo: "Estimada", quartos: 1 }];
const rua: Local = { tipo: "rua", lugar: { logradouro: "RUA A", bairro: "moema" }, rotulo: "Rua A", detalhe: "Moema", predios: [{ predio_id: "x", rotulo: "Número 1" }], plantas: [], rua: null };
const predio: Local = { tipo: "predio", lugar: { predio_id: "x" }, rotulo: "Rua A, 1", detalhe: "Moema", predios: [], plantas: PLANTAS, rua: rua.lugar };
const abertura = (o: Partial<Abertura> = {}): Abertura => ({
  ok: true, calculadora_id: "id", bairros: [], local: null, opcoes: [], aviso: null, cota: { usados: 0, limite: 3 },
  valores: { endereco: "", bairro: "", unidade: "", area: "", preco: "" }, ...o,
});
const abrir = (o: Partial<Abertura> = {}) => reduzir(inicial(), { tipo: "abrir", resposta: abertura(o) });
const valor = (s: Estado, campo: keyof Estado["valores"], v: string) => reduzir(s, { tipo: "valor", campo, valor: v });
const trocar = (s: Estado, local: Local) => reduzir(reduzir(s, { tipo: "esperar" }), { tipo: "busca", resposta: { ok: true, local, opcoes: [], aviso: null } });

describe("estado da calculadora (11.34)", () => {
  it("abre no passo certo: lugar, opções ou apartamento; sem cota, indisponível", () => {
    expect(abrir().etapa).toBe("onde");
    expect(abrir({ opcoes: [{ lugar: rua.lugar, rotulo: "", detalhe: "" }] }).etapa).toBe("escolha");
    expect(abrir({ local: rua }).etapa).toBe("dados");
    expect(abrir({ aviso: "não achamos" }).erros.endereco).toBe("não achamos");
    expect(reduzir(inicial(), { tipo: "abrir", resposta: { ok: false, erros: [{ campo: null, mensagem: "acabou" }] } })).toMatchObject({ etapa: "indisponivel", geral: "acabou" });
  });
  it("rua ou bairro: um dos dois basta", () => {
    expect(reduzir(abrir(), { tipo: "enviar" }).erros.endereco).toBeTruthy();
    expect(reduzir(valor(abrir(), "bairro", "moema"), { tipo: "enviar" }).ocupado).toBe(true);
    expect(reduzir(valor(abrir(), "endereco", "rua a"), { tipo: "enviar" }).ocupado).toBe(true);
  });
  it("na rua a área é obrigatória; no prédio não", () => {
    expect(reduzir(abrir({ local: rua }), { tipo: "enviar" }).erros.area).toBeTruthy();
    expect(reduzir(abrir({ local: predio }), { tipo: "enviar" }).ocupado).toBe(true);
  });
  it("informar o prédio aproveita a área digitada, e voltar para a rua aproveita a da planta", () => {
    const s = trocar(valor(abrir({ local: rua }), "area", "40,5"), predio);
    expect(s.valores).toMatchObject({ planta: "p40", area: "" });
    expect(trocar(valor(abrir({ local: rua }), "area", "77"), predio).valores).toMatchObject({ planta: OUTRA_AREA, area: "77" });
    expect(trocar(valor(s, "unidade", "12"), rua).valores).toMatchObject({ planta: "", area: "40,5", unidade: "" });
  });
  it("argumentos levam só o que está na tela", () => {
    expect(argumentos(valor(abrir({ local: rua }), "area", "80"))).toEqual({ logradouro: "RUA A", bairro: "moema", area_privativa: "80" });
    expect(argumentos(valor(abrir({ local: predio }), "unidade", "12"))).toEqual({ predio_id: "x", unidade: "12" });
  });
  it("pedido de área no prédio abre o campo; recusa não perde o que foi digitado", () => {
    const s = reduzir(reduzir(abrir({ local: predio }), { tipo: "enviar" }), { tipo: "calculo", resposta: { ok: false, erros: [{ campo: "area_privativa", mensagem: "escreva" }] } });
    expect(s).toMatchObject({ ocupado: false, etapa: "dados", erros: { area: "escreva" } });
    expect(s.valores.planta).toBe(OUTRA_AREA);
  });
  it("resposta com a tela livre é ignorada (clique dobrado não repete o cálculo)", () => {
    const s = abrir({ local: rua });
    expect(reduzir(s, { tipo: "calculo", resposta: { ok: true, resultado: {} as Resultado, cota: { usados: 1, limite: 3 } } })).toBe(s);
  });
  it("régua: dentro de 0 a 100, na ordem, e no meio quando não há variação", () => {
    const r = regua({ faixa_min: 100, preco_provavel: 120, faixa_max: 150, preco_pedido: 200 });
    expect(r.de).toBe(10);
    expect(r.provavel).toBeLessThan(r.ate);
    expect(r.pedido).toBe(90);
    expect(regua({ faixa_min: 5, preco_provavel: 5, faixa_max: 5, preco_pedido: null })).toEqual({ de: 50, ate: 50, provavel: 50, pedido: null });
  });
});
