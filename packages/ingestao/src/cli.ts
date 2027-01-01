/**
 * Ponto de entrada da ingestão: `tsx src/cli.ts <rotina> [argumentos]` (seção 18.3).
 *
 * Valida o nome da rotina contra a seção 4.4 e despacha. Ligadas: 8.2 (iptu), 8.3 (itbi), 8.4 e 8.6 (calibracao), 8.5 (anuncios), 8.5.1 (leiloes)
 * a vigia (observabilidade O3), o ipca (8.21; regra 11.25), que também roda ao fim da carga do ITBI, o censo (8.22; regra 11.26), carga avulsa do Censo 2022, a vizinhanca (8.23; regra 11.27), escolas e comércio, todo mês, as ocorrencias (8.24; regra 11.28), roubos e furtos registrados pela SSP-SP, todo mês, e o tombamento (8.35; regra 11.33), pela camada de bens tombados do GeoSampa, todo mês.
 * Variáveis de ambiente: .env.local na raiz (carregado pelo script "cli"), seção 18.4.
 */
import { appendFileSync } from "node:fs";
import { resolve } from "node:path";
import { createServiceClient } from "@m2-real/db/server";
import { ROTINAS, type Rotina } from "./config/regras.js";

/**
 * Nomes curtos aceitos na linha de comando, como no exemplo da seção 18.5
 * (`npm run ingestao -- itbi 2025`), mapeados para as rotinas da seção 4.4.
 */
const ALIASES: Readonly<Record<string, Rotina>> = {
  itbi: "ingestao-itbi",
  iptu: "ingestao-iptu",
  anuncios: "coleta-anuncios",
  leiloes: "coleta-leiloes",
  fila: "coleta-fila",
};

/**
 * Interpreta os argumentos da linha de comando.
 * Recebe: os argumentos depois do nome do script (ex.: ["itbi", "2025"] ou
 * ["ingestao-itbi", "2025"]).
 * Devolve: a rotina validada (nome da seção 4.4) e os argumentos restantes;
 * lança erro com a lista de rotinas válidas se o nome não existir.
 */
export function parseArgs(argv: readonly string[]): { rotina: Rotina; args: string[] } {
  const [nome, ...args] = argv;
  const rotina = nome ? (ALIASES[nome] ?? nome) : undefined;
  if (!rotina || !(ROTINAS as readonly string[]).includes(rotina)) {
    throw new Error(`Rotina inválida: "${nome ?? ""}". Use uma de: ${ROTINAS.join(", ")}.`);
  }
  return { rotina: rotina as Rotina, args };
}

/**
 * Teto lido de variável de ambiente (seção 17). Recebe: o texto da variável. Devolve: o número, ou
 * undefined (vale o padrão de regras.ts) se vier vazio, não numérico ou ≤ 0. Um NaN desligaria o teto.
 */
export function limitFromEnv(v: string | undefined): number | undefined {
  const n = v ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/**
 * Lê "--opcao valor" dos argumentos restantes.
 * Recebe: argumentos e o nome da opção (sem "--"). Devolve: o valor ou undefined.
 */
export function option(args: readonly string[], nome: string): string | undefined {
  const i = args.indexOf(`--${nome}`);
  return i >= 0 ? args[i + 1] : undefined;
}

/**
 * Caminho informado pelo usuário, relativo à pasta onde ele rodou o comando
 * (npm muda o cwd para o workspace; INIT_CWD guarda a pasta original).
 */
function userPath(p: string): string {
  return resolve(process.env.INIT_CWD ?? process.cwd(), p);
}

/**
 * Executa a rotina pedida.
 * Recebe: argumentos da linha de comando. Devolve: código de saída do processo
 * (0 sucesso, 1 erro — o GitHub Actions avisa por e-mail quando é ≠ 0; observabilidade O1).
 */
export async function main(argv: readonly string[]): Promise<number> {
  try {
    // O3: a "vigia" não é rotina da 4.4 (não grava execução); fica fora de ROTINAS.
    if (argv[0] === "vigia") {
      const { runWatch } = await import("./observabilidade/vigia.js");
      const { codigo, linhas } = await runWatch(createServiceClient());
      for (const l of linhas) console.log(l);
      return codigo;
    }
    // 8.21 (11.25): o IPCA também não é rotina da 4.4. `npm run ingestao -- ipca` recarrega a série inteira.
    if (argv[0] === "ipca") {
      const { refreshIpca } = await import("./shared/ipca.js");
      const r = await refreshIpca(createServiceClient());
      console.log(r.ok ? `IPCA: ${r.meses} meses gravados, até ${r.ultimo_mes}.` : `IPCA: ${r.erro}`);
      return r.ok ? 0 : 1;
    }
    // 8.22 (11.26): o Censo 2022 também não é rotina da 4.4 (carga avulsa). Uso: censo <pasta com os arquivos do IBGE>.
    if (argv[0] === "censo") {
      if (!argv[1]) throw new Error("Informe a pasta com os arquivos do IBGE: npm run ingestao -- censo <pasta>");
      const { runCensus } = await import("./censo/rotina.js");
      const r = await runCensus(createServiceClient(), userPath(argv[1]));
      const m = r.por_metodo;
      console.log(`Censo 2022: ${r.setores} setores gravados (${r.setores_sem_centro} sem endereço com coordenada no CNEFE: contam na cidade, fora de qualquer raio), ${r.enderecos_lidos} endereços lidos.`);
      console.log(`Prédios: ${r.predios}; endereço ${m.endereco}, número vizinho ${m.numero_vizinho}, logradouro ${m.logradouro}, CEP ${m.cep}, sem setor ${m.sem_setor}.`);
      return 0;
    }
    // 8.23 (11.27): escolas e comércio perto do prédio, fora da 4.4 (workflow mensal). Uso: vizinhanca <pasta> <AAAA-MM da Receita>.
    if (argv[0] === "vizinhanca") {
      if (!argv[1] || !argv[2]) throw new Error("Informe a pasta e o mês da Receita: npm run ingestao -- vizinhanca <pasta> <AAAA-MM>");
      const { runNeighborhood } = await import("./vizinhanca/rotina.js");
      const r = await runNeighborhood(createServiceClient(), userPath(argv[1]), argv[2]);
      const e = r.escolas, c = r.comercio;
      const metodos = (m: typeof e.por_metodo) => `endereço ${m.endereco}, número vizinho ${m.numero_vizinho}, logradouro ${m.logradouro}, CEP ${m.cep}, não localizadas ${m.nao_localizado}`;
      console.log(`${e.referencia}: ${e.lidas} escolas lidas, ${e.gravadas} gravadas (${metodos(e.por_metodo)}). Por rede: ${JSON.stringify(e.por_rede)}.`);
      console.log(`${c.referencia}: ${c.arquivos} arquivos, ${c.leitura.linhas} linhas, ${c.leitura.ativas_nos_grupos} ativas nos grupos, ${c.leitura.apartamento} fora por apartamento, ${c.leitura.ilegiveis} ilegíveis.`);
      console.log(`Comércio gravado: ${c.gravados} (${metodos(c.por_metodo)}). Por grupo: ${JSON.stringify(c.por_grupo)}.`);
      console.log(`Empresas (8.25): ${c.empresas.linhas} linhas, ${c.empresas.achadas} do comércio achadas, ${c.empresas.ilegiveis} ilegíveis. Nomes: ${c.nomes.com_nome} com nome fantasia, ${c.nomes.de_pessoa} sem nome por ser firma de uma pessoa, ${c.nomes.sem_empresa} sem nome por não achar a empresa, ${c.nomes.sem_nome} sem nome fantasia.`);
      return 0;
    }
    // 8.24 (11.28): ocorrências registradas perto do prédio, fora da 4.4 (workflow mensal). Uso: ocorrencias <pasta>.
    if (argv[0] === "ocorrencias") {
      if (!argv[1]) throw new Error("Informe a pasta com as planilhas da SSP: npm run ingestao -- ocorrencias <pasta>");
      const { runOccurrences } = await import("./ocorrencias/rotina.js");
      const r = await runOccurrences(createServiceClient(), userPath(argv[1]));
      for (const [nome, l] of Object.entries(r.leitura)) {
        console.log(`${nome}: ${l.linhas} linhas, ${l.nos_grupos} de roubo ou furto, ${l.sem_posicao} sem posição, ${l.fora_da_caixa} longe dos prédios, ${l.repetidas} repetidas, ${l.ocorrencias} usadas.`);
      }
      console.log(`${r.referencia}: ${r.na_janela} ocorrências na janela. Por grupo: ${JSON.stringify(r.por_grupo)}.`);
      if (r.sem_celular_no_ultimo_mes) console.log("Aviso: a planilha de celulares ainda não tem o último mês da de crimes.");
      console.log(`Prédios: ${r.predios}, gravados ${r.gravados}. Mediana por prédio: ${JSON.stringify(r.mediana_por_predio)}.`);
      return 0;
    }
    // 8.35 (11.33): tombamento por prédio, pela camada de bens tombados do GeoSampa, fora da 4.4 (workflow mensal). Uso: tombamento <arquivo.json>.
    if (argv[0] === "tombamento") {
      if (!argv[1]) throw new Error("Informe o GeoJSON da camada de bens tombados do GeoSampa: npm run ingestao -- tombamento <arquivo.json>");
      const { runHeritage } = await import("./tombamento/rotina.js");
      const r = await runHeritage(createServiceClient(), userPath(argv[1]));
      console.log(`${r.referencia}: ${r.registros} registros (${r.sem_situacao} sem situação, fora).`);
      console.log(`Prédios: ${r.predios}; ${r.linhas} registros casaram, ${r.predios_tombados} prédios tombados e ${r.predios_em_processo} com processo aberto.`);
      return 0;
    }
    // 8.37: medição de bairro novo no IPTU, sem gravar nada (workflow medicao-iptu). Uso: medir-iptu <ano> <prefixos,separados> <padrão do nome>.
    if (argv[0] === "medir-iptu") {
      const ano = Number(argv[1]);
      const prefixos = (argv[2] ?? "").split(",").map((p) => p.replace(/\D/g, "")).filter(Boolean);
      if (!Number.isInteger(ano) || !prefixos.length || !argv[3]) throw new Error("Uso: npm run ingestao -- medir-iptu 2026 012,050 '^PACAEMBU$'");
      const padrao = new RegExp(argv[3]);
      const { obtainSource } = await import("./iptu/rotina.js");
      const { openIptuFile, readIptuRows } = await import("./iptu/leitor.js");
      const { formatMeasure, measurePrefixes, toAnnotations } = await import("./iptu/medicao.js");
      const db = createServiceClient();
      const fonte = await obtainSource(db, { ano });
      const lidas = await readIptuRows(await openIptuFile(fonte.buffer, fonte.nome), prefixos);
      const linhas = [`${fonte.nome}: ${lidas.linhasLidas} linhas, ${lidas.rows.length} nos prefixos ${prefixos.join(", ")}; padrão ${padrao.source}.`, ...measurePrefixes(lidas.rows, padrao).map(formatMeasure)];
      for (const l of linhas) console.log(l);
      for (const a of toAnnotations(linhas, `Medicao IPTU ${ano}`)) console.log(a);
      return 0;
    }
    const { rotina, args } = parseArgs(argv);
    switch (rotina) {
      case "ingestao-iptu": {
        // Uso: iptu <ano> [--arquivo IPTU_<ano>.zip]; sem arquivo, usa IPTU_ARQUIVO_URL ou o Storage.
        const ano = Number(args[0]);
        if (!Number.isInteger(ano) || ano < 2000) throw new Error("Informe o ano do IPTU: npm run ingestao -- iptu 2026 [--arquivo IPTU_2026.zip]");
        const arquivo = option(args, "arquivo");
        const { runIptu } = await import("./iptu/rotina.js");
        await runIptu(createServiceClient(), {
          ano,
          arquivo: arquivo ? userPath(arquivo) : undefined,
          url: process.env.IPTU_ARQUIVO_URL || undefined,
        });
        return 0;
      }
      case "ingestao-itbi": {
        // Uso: itbi [ano] [--arquivo planilha.xlsx] [--forcar]; sem arquivo, baixa da página ITBI_PAGINA_URL.
        // --forcar (8.14): reprocessa com o hash igual e reatribui o bairro das guias já gravadas.
        const ano = args[0] && !args[0].startsWith("--") ? Number(args[0]) : undefined;
        if (ano !== undefined && !Number.isInteger(ano)) throw new Error("Ano inválido: npm run ingestao -- itbi [2025] [--arquivo planilha.xlsx]");
        const arquivo = option(args, "arquivo");
        const { githubOutputLine, itbiChanged, runItbi } = await import("./itbi/rotina.js");
        const resumo = await runItbi(createServiceClient(), {
          ano,
          arquivo: arquivo ? userPath(arquivo) : undefined,
          paginaUrl: process.env.ITBI_PAGINA_URL || undefined,
          forcar: args.includes("--forcar"),
        });
        // 8.21 (11.25): a série do IPCA é atualizada junto, uma vez por mês. Uma falha só vira aviso no log.
        const { refreshIpca } = await import("./shared/ipca.js");
        const ipca = await refreshIpca(createServiceClient());
        console.log(ipca.ok ? `IPCA atualizado até ${ipca.ultimo_mes}.` : `Aviso: IPCA não atualizado (${ipca.erro}).`);
        // Seção 9.2: sem planilha nova, a calibração não roda — o workflow lê "calibrar".
        if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, githubOutputLine("calibrar", itbiChanged(resumo)));
        return 0;
      }
      case "coleta-anuncios": {
        // Uso: anuncios [--predio <chave_predio>]; tetos próprios da coleta de anúncios em
        // ANUNCIO_MAX_CREDITOS_EXECUCAO (sem ela, FIRECRAWL_MAX_CREDITOS_EXECUCAO) e
        // ANUNCIO_MAX_PAGINAS_EXECUCAO (seção 17). Épico 8.15: separados dos leilões (plano Hobby).
        const apiKey = process.env.FIRECRAWL_API_KEY;
        if (!apiKey) throw new Error("FIRECRAWL_API_KEY não definida (seção 18.4).");
        if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY não definida (seção 18.4).");
        const { runAdsCollection } = await import("./anuncios/rotina.js");
        await runAdsCollection(createServiceClient(), {
          apiKey,
          anthropicApiKey: process.env.ANTHROPIC_API_KEY,
          maxCreditos: limitFromEnv(process.env.ANUNCIO_MAX_CREDITOS_EXECUCAO) ?? limitFromEnv(process.env.FIRECRAWL_MAX_CREDITOS_EXECUCAO),
          maxDocumentos: limitFromEnv(process.env.ANUNCIO_MAX_PAGINAS_EXECUCAO),
          predio: option(args, "predio"),
        });
        return 0;
      }
      case "coleta-fila": {
        // Épico 8.20 (regra 11.24): fila de calibração sob demanda, de hora em hora. Mesmos tetos por
        // execução da coleta de anúncios, mais o teto do dia da fila (FILA_MAX_CREDITOS_DIA).
        const apiKey = process.env.FIRECRAWL_API_KEY;
        if (!apiKey) throw new Error("FIRECRAWL_API_KEY não definida (seção 18.4).");
        if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY não definida (seção 18.4).");
        const { runQueueCollection } = await import("./anuncios/fila.js");
        const r = await runQueueCollection(createServiceClient(), {
          apiKey,
          anthropicApiKey: process.env.ANTHROPIC_API_KEY,
          maxCreditos: limitFromEnv(process.env.ANUNCIO_MAX_CREDITOS_EXECUCAO) ?? limitFromEnv(process.env.FIRECRAWL_MAX_CREDITOS_EXECUCAO),
          maxDocumentos: limitFromEnv(process.env.ANUNCIO_MAX_PAGINAS_EXECUCAO),
        });
        // 11.24: a calibração só roda se a fila gravou algum anúncio — o workflow lê "calibrar".
        if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `calibrar=${r.gravados > 0}\n`);
        return 0;
      }
      case "coleta-leiloes": {
        // Uso: leiloes [--predio <chave_predio>]; tetos em FIRECRAWL_MAX_CREDITOS_EXECUCAO,
        // LEILAO_MAX_ALVOS_EXECUCAO e CLAUDE_MAX_DOCUMENTOS_EXECUCAO; allowlist em LEILAO_DOMINIOS (18.4).
        const firecrawlApiKey = process.env.FIRECRAWL_API_KEY;
        if (!firecrawlApiKey) throw new Error("FIRECRAWL_API_KEY não definida (seção 18.4).");
        if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY não definida (seção 18.4).");
        const dominios = process.env.LEILAO_DOMINIOS?.split(",").map((d) => d.trim()).filter(Boolean);
        const { runAuctionCollection } = await import("./leiloes/rotina.js");
        await runAuctionCollection(createServiceClient(), {
          firecrawlApiKey,
          anthropicApiKey: process.env.ANTHROPIC_API_KEY,
          maxCreditos: limitFromEnv(process.env.FIRECRAWL_MAX_CREDITOS_EXECUCAO),
          maxAlvos: limitFromEnv(process.env.LEILAO_MAX_ALVOS_EXECUCAO),
          maxDocumentos: limitFromEnv(process.env.CLAUDE_MAX_DOCUMENTOS_EXECUCAO),
          dominios: dominios?.length ? dominios : undefined,
          predio: option(args, "predio"),
        });
        return 0;
      }
      case "calibracao": {
        // Uso: calibracao. Ligação tardia (9.2), recasamento, selos e fatores (8.6), vendas consolidadas (8.4) e cobertura.
        const { runCalibration } = await import("./calibracao/rotina.js");
        await runCalibration(createServiceClient());
        return 0;
      }
      default:
        console.error(`Rotina "${rotina}" ainda não implementada.`);
        return 1;
    }
  } catch (erro) {
    console.error((erro as Error).message);
    return 1;
  }
}

// Executa só quando chamado direto pela linha de comando (não nos testes).
if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2)).then((codigo) => process.exit(codigo));
}
