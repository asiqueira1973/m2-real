// Épico 8.23 (regra 11.27): leitura do Censo Escolar e dos Estabelecimentos da Receita e localização pelo CNEFE.
// Épico 8.25: nome fantasia do comércio, sem o de firma de uma pessoa só (natureza jurídica das Empresas).
import { Readable } from "node:stream";
import { describe, expect, it } from "vitest";
import { classifyEstablishment, readCompanies, readEstablishments, readSchools, splitReceitaLine, tradeName, type ComercioReceita, type EscolaInep, type LeituraEmpresas, type LeituraReceita } from "./leitor.js";
import { checkCompaniesRead, commerceName, countLocated, nameStatus, findNeighborhoodFiles, locate, receitaReference } from "./rotina.js";

const fluxo = (linhas: string[]) => Readable.from([Buffer.from(linhas.join("\r\n") + "\r\n", "latin1")]);

const CAB_INEP = "NU_ANO_CENSO;CO_MUNICIPIO;CO_ENTIDADE;NO_ENTIDADE;TP_DEPENDENCIA;TP_SITUACAO_FUNCIONAMENTO;IN_REGULAR;IN_INF;IN_FUND;IN_MED;DS_ENDERECO;NU_ENDERECO;DS_COMPLEMENTO;CO_CEP;NO_BAIRRO";

describe("11.27: Censo Escolar", () => {
  it("lê pelo nome da coluna só as escolas de São Paulo em atividade e de ensino regular", async () => {
    const escolas: EscolaInep[] = [];
    const n = await readSchools(fluxo([
      CAB_INEP,
      "2024;3550308;35001387;THEODORO DE MORAES PROFESSOR;2;1;1;0;1;0;REGENTE FEIJO;586;AVENIDA;3342000;VILA",
      "2024;3550308;35900001;EMEI ANTÔNIO BRANCO LEFÈVRE PROF;3;1;1;1;0;0;RUA OSCAR FREIRE;S/N;;05409010;JARDINS",
      "2024;3550308;35900002;COLEGIO PARTICULAR;4;1;1;0;1;1;DR ARNALDO;10;BLOCO A;01246000;PACAEMBU",
      "2024;3550308;35900003;PARALISADA;4;2;1;0;1;1;RUA X;1;;01246000;X",
      "2024;3550308;35900004;SO EJA;4;1;0;0;0;0;RUA X;1;;01246000;X",
      "2024;3304557;33000001;RIO;2;1;1;0;1;0;RUA X;1;;20000000;X",
    ]), (e) => escolas.push(e));
    expect(n).toBe(3);
    expect(escolas[0]).toEqual({
      co_entidade: 35001387, nome: "THEODORO DE MORAES PROFESSOR", rede: "estadual", infantil: false, fundamental: true, medio: false,
      cep: "03342000", numero: 586, logradouro: "AVENIDA REGENTE FEIJO",
    });
    // Nome como o INEP publica, "S/N" vira número nulo, tipo do logradouro já no endereço.
    expect(escolas[1]).toMatchObject({ nome: "EMEI ANTÔNIO BRANCO LEFÈVRE PROF", rede: "municipal", numero: null, logradouro: "RUA OSCAR FREIRE" });
    // Complemento que não é tipo de logradouro não entra no logradouro.
    expect(escolas[2]).toMatchObject({ rede: "particular", logradouro: "DOUTOR ARNALDO", medio: true });
  });

  it("falha com o nome da coluna que faltou (o INEP mudou o layout)", async () => {
    await expect(readSchools(fluxo(["CO_MUNICIPIO;CO_ENTIDADE", "3550308;1"]), () => {})).rejects.toThrow(/NO_ENTIDADE/);
  });
});

/** Linha da Receita com as 30 colunas; só as posições da allowlist têm valor de verdade. */
function linhaReceita(c: { cnpj?: string; fantasia?: string; situacao?: string; cnae?: string; tipo?: string; logradouro?: string; numero?: string; complemento?: string; cep?: string; municipio?: string }): string {
  const campos = Array.from({ length: 30 }, () => "");
  campos[0] = c.cnpj ?? "12345678";
  campos[4] = c.fantasia ?? "PADARIA BELLA VISTA";
  campos[5] = c.situacao ?? "02";
  campos[11] = c.cnae ?? "4721102";
  campos[13] = c.tipo ?? "RUA";
  campos[14] = c.logradouro ?? "CAMBURIU";
  campos[15] = c.numero ?? "100";
  campos[16] = c.complemento ?? "";
  campos[18] = c.cep ?? "05058020";
  campos[19] = "SP";
  campos[20] = c.municipio ?? "7107";
  return campos.map((x) => `"${x}"`).join(";");
}

describe("11.27: Estabelecimentos da Receita", () => {
  it("8.31: classifica os grupos novos pelo CNAE principal; creche e hospital ficam de fora", () => {
    const c = (cnae: string) => { const r = classifyEstablishment(splitReceitaLine(linhaReceita({ cnae }))!); return r && r !== "apartamento" ? r.grupo : null; };
    expect(c("4761003")).toBe("papelaria");
    expect(c("4761002")).toBe("banca_jornal");
    expect(c("4722901")).toBe("acougue");
    expect(c("4789004")).toBe("pet_shop");
    expect(c("9609208")).toBe("pet_shop");
    expect(c("7500100")).toBe("veterinario");
    expect(c("9601701")).toBe("lavanderia");
    expect(c("9602501")).toBe("salao_beleza");
    expect(c("9529102")).toBe("chaveiro");
    expect(c("8630504")).toBe("clinica");
    expect(c("8640202")).toBe("laboratorio");
    expect(c("4731800")).toBe("posto_combustivel");
    expect(c("6422100")).toBe("banco");
    expect(c("8511200")).toBeNull(); // creche: já vem do Censo Escolar
    expect(c("8610101")).toBeNull(); // hospital: saiu (25/12/2026), o CNAE também é de firma de médico
  });

  it("quebra a linha nas 30 colunas e recusa a linha com aspas dentro de um campo", () => {
    expect(splitReceitaLine(linhaReceita({}))).toHaveLength(30);
    expect(splitReceitaLine(linhaReceita({}) + "\r")).toHaveLength(30);
    expect(splitReceitaLine(linhaReceita({ logradouro: 'A";"B' }))).toBeNull();
  });

  it("fica com as ativas de São Paulo nos cinco grupos, pelo CNAE principal, com grupo, endereço e nome fantasia", () => {
    const c = (o: Parameters<typeof linhaReceita>[0]) => classifyEstablishment(splitReceitaLine(linhaReceita(o))!);
    expect(c({})).toEqual({ grupo: "padaria", cnpj_basico: "12345678", nome_fantasia: "PADARIA BELLA VISTA", cep: "05058020", numero: 100, logradouro: "RUA CAMBURIU" });
    expect(c({ cnae: "4711302" })).toMatchObject({ grupo: "mercado" });
    expect(c({ cnae: "4771701" })).toMatchObject({ grupo: "farmacia" });
    expect(c({ cnae: "5611201" })).toMatchObject({ grupo: "restaurante_bar" });
    expect(c({ cnae: "9313100" })).toMatchObject({ grupo: "academia" });
    expect(c({ cnae: "4399103" })).toBeNull(); // fora dos grupos
    expect(c({ situacao: "08" })).toBeNull(); // baixada
    expect(c({ municipio: "7005" })).toBeNull(); // outro município
    expect(c({ numero: "S/N", cep: "5058020" })).toMatchObject({ numero: null, cep: "05058020" });
    // Allowlist (princípio 4): só o CNPJ básico (em memória, para cruzar com as Empresas), o nome fantasia,
    // o grupo e o endereço; nada de razão social, e-mail ou telefone.
    expect(Object.keys(c({}) as ComercioReceita).sort()).toEqual(["cep", "cnpj_basico", "grupo", "logradouro", "nome_fantasia", "numero"]);
    expect(c({ fantasia: "" })).toMatchObject({ nome_fantasia: null });
  });

  it("deixa de fora quem tem apartamento no complemento", () => {
    const c = (complemento: string) => classifyEstablishment(splitReceitaLine(linhaReceita({ complemento }))!);
    for (const ap of ["APTO 12", "AP 3", "APT 41 BL B", "APARTAMENTO 5", "Apto. 7"]) expect(c(ap)).toBe("apartamento");
    for (const loja of ["LOJA 2", "SALA 3", "TERREO", "CAPELA"]) expect(c(loja)).not.toBe("apartamento");
  });

  it("lê o arquivo em fluxo, com o pré-filtro do município, e soma as contagens", async () => {
    const achados: ComercioReceita[] = [];
    const conta: LeituraReceita = { linhas: 0, ativas_nos_grupos: 0, apartamento: 0, ilegiveis: 0 };
    await readEstablishments(fluxo([
      linhaReceita({}),
      linhaReceita({ complemento: "APTO 1" }),
      linhaReceita({ municipio: "7005" }),
      linhaReceita({ logradouro: 'X";"Y' }),
      linhaReceita({ cnae: "5611203" }),
    ]), (c) => achados.push(c), conta);
    expect(conta).toEqual({ linhas: 5, ativas_nos_grupos: 2, apartamento: 1, ilegiveis: 1 });
    expect(achados.map((a) => a.grupo)).toEqual(["padaria", "restaurante_bar"]);
  });
});

/** Linha do arquivo de Empresas: cnpj_basico, razão social, natureza, qualificação, capital, porte, ente. */
const linhaEmpresa = (cnpj: string, natureza: string, razao = "PADARIA BELLA VISTA LTDA") =>
  [cnpj, razao, natureza, "49", "10000,00", "01", ""].map((x) => `"${x}"`).join(";");

describe("8.25: nome fantasia do comércio, sem firma de uma pessoa só", () => {
  it("arruma os espaços e descarta nome vazio, sem letra ou com CPF/CNPJ colado", () => {
    expect(tradeName("  PADARIA   BELLA  VISTA ")).toBe("PADARIA BELLA VISTA");
    expect(tradeName("")).toBeNull();
    expect(tradeName("***")).toBeNull();
    expect(tradeName("12.345.678 00012345678")).toBeNull();
    expect(tradeName("MERCADO 123.456.789-01")).toBeNull();
    expect(tradeName("PADARIA 24 HORAS")).toBe("PADARIA 24 HORAS");
    // Verificação de 18/12/2026: CPF separado por espaços também é dado de pessoa.
    expect(tradeName("MERCADO 123 456 789 01")).toBeNull();
  });

  it("lê a natureza jurídica só dos CNPJs procurados, contando do fim (a razão social pode ter aspas)", async () => {
    const dePessoa = new Set<string>();
    const achados = new Set<string>();
    const conta: LeituraEmpresas = { linhas: 0, achadas: 0, ilegiveis: 0 };
    await readCompanies(fluxo([
      linhaEmpresa("11111111", "2062"), // Ltda
      linhaEmpresa("22222222", "2135", "MARIA DA SILVA 12345678901"), // MEI / empresário individual
      linhaEmpresa("33333333", "2305", 'JOAO ";" EIRELI'), // EIRELI, com aspas no nome
      linhaEmpresa("44444444", "2135"), // não procurado
      '"55555555";"QUEBRADA"',
    ]), new Set(["11111111", "22222222", "33333333", "55555555"]), dePessoa, achados, conta);
    expect(conta).toEqual({ linhas: 5, achadas: 3, ilegiveis: 1 });
    expect([...achados].sort()).toEqual(["11111111", "22222222", "33333333"]);
    expect([...dePessoa].sort()).toEqual(["22222222", "33333333"]);
  });

  it("não aceita natureza que não tem 4 dígitos: coluna nova no fim do layout fica ilegível, sem nome", async () => {
    const dePessoa = new Set<string>();
    const achados = new Set<string>();
    const conta: LeituraEmpresas = { linhas: 0, achadas: 0, ilegiveis: 0 };
    // Uma coluna a mais no fim desloca a leitura para a qualificação ("50"): não pode virar "não é de pessoa".
    await readCompanies(fluxo([linhaEmpresa("22222222", "2135") + ';"X"']), new Set(["22222222"]), dePessoa, achados, conta);
    expect(conta).toEqual({ linhas: 1, achadas: 0, ilegiveis: 1 });
    expect(achados.size).toBe(0);
  });

  it("para a carga se as Empresas não acharem quase todos os CNPJs do comércio (layout mudou)", () => {
    expect(() => checkCompaniesRead(1000, { linhas: 5000, achadas: 990, ilegiveis: 10 })).not.toThrow();
    expect(() => checkCompaniesRead(1000, { linhas: 5000, achadas: 10, ilegiveis: 990 })).toThrow(/Empresas/);
    expect(() => checkCompaniesRead(0, { linhas: 0, achadas: 0, ilegiveis: 0 })).not.toThrow();
  });

  it("separa no resumo quem ficou sem nome por não ter a empresa achada", () => {
    const achados = new Set(["11111111", "22222222"]);
    const dePessoa = new Set(["22222222"]);
    expect(nameStatus({ cnpj_basico: "11111111", nome_fantasia: "PADARIA" }, dePessoa, achados)).toBe("com_nome");
    expect(nameStatus({ cnpj_basico: "22222222", nome_fantasia: "DOCES" }, dePessoa, achados)).toBe("de_pessoa");
    expect(nameStatus({ cnpj_basico: "99999999", nome_fantasia: "X" }, dePessoa, achados)).toBe("sem_empresa");
    expect(nameStatus({ cnpj_basico: "11111111", nome_fantasia: null }, dePessoa, achados)).toBe("sem_nome");
  });

  it("grava o nome só de empresa achada que não é firma de uma pessoa só", () => {
    const achados = new Set(["11111111", "22222222"]);
    const dePessoa = new Set(["22222222"]);
    expect(commerceName({ cnpj_basico: "11111111", nome_fantasia: "PADARIA BELLA VISTA" }, dePessoa, achados)).toBe("PADARIA BELLA VISTA");
    expect(commerceName({ cnpj_basico: "22222222", nome_fantasia: "DOCES DA MARIA" }, dePessoa, achados)).toBeNull();
    expect(commerceName({ cnpj_basico: "99999999", nome_fantasia: "SEM NATUREZA" }, dePessoa, achados)).toBeNull(); // na dúvida, sem nome
    expect(commerceName({ cnpj_basico: "11111111", nome_fantasia: null }, dePessoa, achados)).toBeNull();
  });
});

describe("11.27: localização e arquivos", () => {
  const CAB_CNEFE = "COD_MUNICIPIO;COD_SETOR;CEP;NOM_TIPO_SEGLOGR;NOM_TITULO_SEGLOGR;NOM_SEGLOGR;NUM_ENDERECO;LATITUDE;LONGITUDE";
  const cnefe = () => fluxo([
    CAB_CNEFE,
    "3550308;355030848000166P;05058020;RUA;;CAMBURIU;100;-23.53;-46.70",
    "3550308;355030848000166P;05058020;RUA;;CAMBURIU;140;-23.54;-46.71",
    "3550308;355030848000167P;01310100;AVENIDA;;PAULISTA;1000;-23.56;-46.65",
  ]);

  it("localiza na ordem da 11.26 e marca a que não achou", async () => {
    const l = await locate([
      { cep: "05058020", numero: 100, logradouro: "RUA CAMBURIU" }, // exato
      { cep: "05058020", numero: 120, logradouro: "RUA CAMBURIU" }, // vizinho (100 e 140 a 20; empate, o menor)
      { cep: "01310999", numero: 1000, logradouro: "AVENIDA PAULISTA" }, // CEP diferente: logradouro
      { cep: "05058020", numero: null, logradouro: "RUA CAMBURIU" }, // sem número: centro do CEP
      { cep: "99999999", numero: 1, logradouro: "RUA NENHUMA" },
    ], cnefe());
    expect(l.map((x) => x.censo_metodo)).toEqual(["endereco", "numero_vizinho", "logradouro", "cep", null]);
    expect(l[1]).toMatchObject({ latitude: -23.53, longitude: -46.7 });
    expect(countLocated(l)).toEqual({ endereco: 1, numero_vizinho: 1, logradouro: 1, cep: 1, nao_localizado: 1 });
  });

  it("acha os arquivos, prefere o Censo Escolar mais recente e exige os 10 Estabelecimentos", () => {
    const est = Array.from({ length: 10 }, (_, i) => `Estabelecimentos${i}.zip`);
    const cnefe = "3550308_SAO_PAULO.zip";
    const emp = Array.from({ length: 10 }, (_, i) => `Empresas${i}.zip`);
    const r = findNeighborhoodFiles(["microdados_censo_escolar_2023.zip", "microdados_censo_escolar_2024.zip", ...est, ...emp, cnefe, "Socios0.zip"]);
    expect(r).toMatchObject({ inep: "microdados_censo_escolar_2024.zip", ano_inep: 2024, cnefe });
    expect(r.estabelecimentos).toHaveLength(10);
    expect(r.empresas).toHaveLength(10);
    expect(() => findNeighborhoodFiles(["microdados_censo_escolar_2024.zip", ...est.slice(1), ...emp, cnefe])).toThrow(/achados 9 de 10/);
    // 8.25: sem as 10 Empresas, a natureza jurídica faltaria para parte do comércio.
    expect(() => findNeighborhoodFiles(["microdados_censo_escolar_2024.zip", ...est, ...emp.slice(1), cnefe])).toThrow(/Empresas da Receita \(achadas 9 de 10\)/);
    expect(() => findNeighborhoodFiles([...est, ...emp, cnefe])).toThrow(/Censo Escolar/);
  });

  it("escreve a referência do mês da Receita", () => {
    expect(receitaReference("2026-12")).toBe("CNPJ da Receita Federal, dez/2026");
    expect(receitaReference("2027-03")).toBe("CNPJ da Receita Federal, mar/2027");
  });
});
