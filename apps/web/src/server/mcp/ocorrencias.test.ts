// Épico 8.24 (regra 11.28): ocorrências registradas perto do prédio (campo, texto, fonte e aviso).
import { describe, expect, it } from "vitest";
import { DESCRICOES, runTool } from "./ferramentas";
import { AVISO_OCORRENCIAS, occurrences, type OcorrenciasRpc } from "./ocorrencias";

// Resposta real de m2_ocorrencias_predio para um prédio de Pinheiros, carga local de 18/12/2026
// (planilhas da SSP-SP de 2025 e 2026, janela de nov/2025 a out/2026).
const PINHEIROS: OcorrenciasRpc = {
  referencia: "SSP-SP, boletins de ocorrência registrados de nov/2025 a out/2026",
  boletins: 224086,
  roubos: 272, furtos: 469, roubos_veiculo: 0, furtos_veiculo: 51, roubos_celular: 209, furtos_celular: 226,
  bairro: "Pinheiros",
  predios_bairro: 793,
  mediana_bairro: { roubos: 281, furtos: 879, roubos_veiculo: 1, furtos_veiculo: 31, roubos_celular: 204, furtos_celular: 487 },
};

describe("11.28: ocorrências perto do prédio", () => {
  it("contagens no raio, mediana do bairro, fonte, aviso e o texto", () => {
    const o = occurrences(PINHEIROS)!;
    expect(o).toMatchObject({ raio_m: 500, roubos: 272, furtos: 469, roubos_veiculo: 0, furtos_veiculo: 51, roubos_celular: 209, furtos_celular: 226 });
    expect(o.mediana_bairro).toEqual({ bairro: "Pinheiros", predios: 793, roubos: 281, furtos: 879, roubos_veiculo: 1, furtos_veiculo: 31, roubos_celular: 204, furtos_celular: 487 });
    expect(o.fonte).toContain("SSP-SP, boletins de ocorrência registrados de nov/2025 a out/2026");
    expect(o.aviso).toBe(AVISO_OCORRENCIAS);
    expect(o.texto).toBe(
      "A até 500 m do prédio, a SSP-SP tem 272 boletins de roubo e 469 boletins de furto, além de 0 de roubo e 51 de furto de veículo (de nov/2025 a out/2026). " +
      "Para comparar, a mediana dos 793 prédios de Pinheiros na base é de 281 roubos e 879 furtos no mesmo raio. " +
      "Na planilha de celulares, são 209 roubos e 226 furtos de celular no mesmo raio; o mesmo boletim pode estar nos números acima. " +
      AVISO_OCORRENCIAS,
    );
  });

  it("só número e fonte: nenhum adjetivo, nota ou ranking (pedido do usuário, 18/12/2026)", () => {
    const { texto } = occurrences(PINHEIROS)!;
    expect(texto).not.toMatch(/segur|perigos|violent|tranquil|calm|alto|baix|acima da|abaixo da|nota|ranking|melhor|pior/i);
  });

  it("singular, milhar e sem mediana quando o bairro tem um prédio só ou não é conhecido", () => {
    const um = occurrences({ ...PINHEIROS, roubos: 1, furtos: 1234, predios_bairro: 1 })!;
    expect(um.texto).toMatch(/^A até 500 m do prédio, a SSP-SP tem 1 boletim de roubo e 1\.234 boletins de furto/);
    expect(um.mediana_bairro).toBeUndefined();
    expect(um.texto).not.toContain("Para comparar");
    expect(occurrences({ ...PINHEIROS, bairro: null })!.mediana_bairro).toBeUndefined();
  });

  it("sem carga (ou com o prédio fora dela) não há ocorrências", () => {
    expect(occurrences(null)).toBeNull();
    expect(occurrences([] as never)).toBeNull();
  });
});

describe("11.28: ocorrências nas respostas do MCP", () => {
  it("as descrições de ficha_predio e avaliar_apartamento citam as ocorrências da SSP-SP", () => {
    expect(DESCRICOES.ficha_predio).toMatch(/ocorrências registradas pela SSP-SP a até 500 m/);
    expect(DESCRICOES.avaliar_apartamento).toMatch(/ocorrências registradas/);
  });

  const predio = {
    id: "p", logradouro: "RUA DOS PINHEIROS", numero: 100, numeros_imovel: [100], ano_construcao: 1990, qtd_pavimentos: 12, padrao_iptu: null,
    total_unidades_residenciais: 48, vagas_cadastro_proprio: false, fator_predio: null, bairro_id: 1, bairro: { nome: "Pinheiros", slug: "pinheiros" },
  };
  // Banco falso: as tabelas devolvem o prédio; a RPC das ocorrências, a resposta dada (ou um erro).
  function banco(ocorrencias: OcorrenciasRpc | null | Error) {
    const consulta = (tabela: string) => {
      const linhas = tabela === "m2_predios" ? [predio] : [];
      const q: Record<string, unknown> = {};
      for (const m of ["select", "eq", "gte", "lte", "in", "order", "range", "limit", "not", "is", "neq", "or", "lt", "gt", "filter"]) q[m] = () => q;
      q.maybeSingle = async () => ({ data: linhas[0] ?? null, error: null });
      q.single = q.maybeSingle;
      q.then = (ok: (v: unknown) => unknown) => ok({ data: linhas, error: null });
      return q;
    };
    const rpc = async (nome: string) => {
      if (nome !== "m2_ocorrencias_predio") return { data: [], error: null };
      return ocorrencias instanceof Error ? { data: null, error: { message: ocorrencias.message } } : { data: ocorrencias, error: null };
    };
    return { from: consulta, rpc } as never;
  }

  it("ficha_predio traz o campo ocorrencias e o parágrafo no fim da história", async () => {
    const r = await runTool(banco(PINHEIROS), "ficha_predio", { predio_id: "00000000-0000-0000-0000-000000000001" });
    expect((r.ocorrencias as { roubos: number }).roubos).toBe(272);
    expect((r.historia as { texto: string }).texto).toMatch(/não todas as que aconteceram\.$/);
  });

  it("sem carga ou com a RPC fora do ar, a ficha sai sem ocorrências (é acréscimo)", async () => {
    const sem = await runTool(banco(null), "ficha_predio", { predio_id: "00000000-0000-0000-0000-000000000001" });
    expect(sem.ocorrencias).toBeUndefined();
    const fora = await runTool(banco(new Error("function m2_ocorrencias_predio does not exist")), "ficha_predio", { predio_id: "00000000-0000-0000-0000-000000000001" });
    expect(fora.ocorrencias).toBeUndefined();
    expect((fora.historia as { texto: string }).texto).not.toContain("SSP");
  });
});
