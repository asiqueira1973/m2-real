/**
 * Limiares e parâmetros das regras de negócio do Fechou por Quanto.
 *
 * Seção 18.2 do spec: todo número de regra (3%, 12%, 60%, 8 plantas, 150 prédios,
 * 90 dias…) fica aqui, um por constante, com o número da regra no comentário.
 * Nenhum número mágico espalhado pelo código.
 *
 * As constantes entram épico a épico, conforme cada regra é implementada.
 */

/**
 * Rotinas agendadas da seção 4.4. A CLI (`tsx src/cli.ts <rotina>`) e a rota
 * `/api/execucoes/disparar` (seção 13.1) só aceitam estes nomes.
 */
export const ROTINAS = [
  "ingestao-itbi",
  "ingestao-iptu",
  "coleta-anuncios",
  "coleta-leiloes",
  "calibracao",
  // Épico 8.20 (regra 11.24): fila de calibração sob demanda, de hora em hora.
  "coleta-fila",
] as const;

export type Rotina = (typeof ROTINAS)[number];

// ---------------------------------------------------------------------------
// Regra 11.5 — busca de endereço (função m2_buscar_predio_por_endereco).
// Os defaults da função SQL espelham estes valores; o MCP (8.9) passa estas
// constantes explicitamente. Um teste confere que a migration bate com elas.
// ---------------------------------------------------------------------------

/** Regra 11.5: similaridade trigram mínima do logradouro para aceitar um prédio. */
export const BUSCA_SIMILARIDADE_MINIMA = 0.4;

/** Regra 11.5: quantos prédios a busca devolve no máximo ("até 5 prédios", 7.4). */
export const BUSCA_LIMITE_RESULTADOS = 5;

/**
 * Regra 11.5 (decisão do usuário, 19/12/2026): a busca também acha o prédio pelo endereço com que as vendas
 * do ITBI foram declaradas (esquina ou mais de uma entrada; caso do Conjunto Nacional: IPTU na Rua Augusta,
 * vendas na Av. Paulista), desde que ele apareça em pelo menos este número de guias ligadas ao prédio.
 */
export const BUSCA_ENDERECO_VENDAS_MIN_GUIAS = 2;

// ---------------------------------------------------------------------------
// Regras 11.3, 11.4, 11.6 e 11.7 — montagem de prédios, unidades e plantas (IPTU).
// ---------------------------------------------------------------------------

/** Regra 11.3: uso IPTU que começa com este texto (sem acento, maiúsculas) → apartamento. */
export const USO_APARTAMENTO_PREFIXO = "APARTAMENTO EM CONDOMINIO";

/** Regra 11.3: uso IPTU que contém este texto (sem acento, maiúsculas) → vaga. */
export const USO_VAGA_CONTEM = "GARAGEM";

/** Regra 11.4: só vira prédio o grupo (setor, quadra, condomínio) com pelo menos 4 apartamentos. */
export const PREDIO_MIN_APARTAMENTOS = 4;

/**
 * Regra 11.7 (andar inferido): só números de complemento com até 4 dígitos são número de
 * apartamento (o maior exemplo do spec é "APTO 1201"). Números maiores são matrícula ou
 * código ("VG M.98063") e não geram andar. Limite técnico de interpretação, plans/8.2-iptu.md.
 */
export const ANDAR_MAX_DIGITOS_NUMERO = 4;

/**
 * Regra 11.7: abre uma planta nova quando a área construída se afasta mais que 3%
 * da mediana da planta corrente. O mesmo limiar casa plantas entre cargas do IPTU,
 * para preservar calibração e confirmação (regra 11.11; plans/8.2-iptu.md).
 */
export const PLANTA_TOLERANCIA_AREA = 0.03;

// ---------------------------------------------------------------------------
// Seção 12 — máquina de estados das execuções.
// ---------------------------------------------------------------------------

/** Seção 12: execução em_andamento há mais de 6 horas é marcada falhou ("tempo esgotado"). */
export const EXECUCAO_TEMPO_ESGOTADO_HORAS = 6;

// ---------------------------------------------------------------------------
// Observabilidade das cargas (acréscimo pedido pelo usuário em 21/11/2026;
// plans/8.2-iptu.md, O2). Valores aprovados pelo usuário como ponto de partida.
// ---------------------------------------------------------------------------

/**
 * Atraso máximo, em dias, desde a última execução concluída de cada rotina. `null` = rotina sob demanda
 * (épico 8.20): sem cobrança de atraso nem de volume, só de falha e de execução travada.
 */
export const SAUDE_ATRASO_MAXIMO_DIAS: Readonly<Record<Rotina, number | null>> = {
  "ingestao-itbi": 35,
  "ingestao-iptu": 400,
  // 8.20: a coleta de anúncios virou manual; a calibração roda depois de cada ITBI (mensal) e da fila.
  "coleta-anuncios": null,
  "coleta-leiloes": 8,
  calibracao: 35,
  "coleta-fila": null,
};

/** Volume anômalo: linhas gravadas abaixo desta fração da mediana das execuções anteriores. */
export const SAUDE_VOLUME_FRACAO_MINIMA = 0.5;

/** Quantas execuções concluídas anteriores da mesma rotina formam a mediana de volume. */
export const SAUDE_VOLUME_JANELA_EXECUCOES = 3;

/** Queda de cobertura (pontos percentuais) de um bairro entre duas calibrações que gera alerta. */
export const SAUDE_QUEDA_COBERTURA_PONTOS = 5;

// ---------------------------------------------------------------------------
// Regra 11.2 — bairro por votação (guias do ITBI no 8.3; prédios do IPTU no 8.2,
// por decisão do usuário em 21/11/2026, plans/8.2-iptu.md).
// ---------------------------------------------------------------------------

/** Regra 11.2: o bairro vencedor da votação precisa de pelo menos 60% dos votos. */
export const BAIRRO_VOTO_FRACAO_MINIMA = 0.6;

/** Regra 11.2: e de pelo menos 2 votos. */
export const BAIRRO_VOTO_MINIMO = 2;

// ---------------------------------------------------------------------------
// Épico 8.3 — ITBI (regras 11.1, 11.14 e assunção A2).
// ---------------------------------------------------------------------------

/** Assunção A2: histórico do ITBI a partir de 2021. */
export const ITBI_ANO_INICIAL = 2021;

/** Seção 7.2 (eh_compra_venda): natureza que começa com "1." é compra e venda. */
export const NATUREZA_COMPRA_VENDA_PREFIXO = "1.";

/**
 * Regra 11.14: complemento que indica unidade dentro de um SQL sem cadastro próprio.
 * Aplicado ao complemento normalizado (maiúsculas, sem acento).
 */
export const UNIDADE_SEM_CADASTRO_REGEX = /\b(AP|APTO|APART|UNID|TORRE|T\s?\d|BL|CJ|SALA)\b/;

/** Regra 11.14: fração ideal a partir da qual a guia é do lote inteiro (ou nula). */
export const UNIDADE_SEM_CADASTRO_FRACAO_MINIMA = 1;

/** Regra 11.19: naturezas do ITBI que apontam leilão (usadas no 8.5.1). */
export const NATUREZAS_LEILAO_PREFIXOS = ["4.", "17."] as const;

// ---------------------------------------------------------------------------
// Épico 8.4 — consolidação de vendas (regras 11.15 e 11.16).
// ---------------------------------------------------------------------------

/** Regra 11.15: no máximo 3 guias de vaga agregadas a uma venda de apartamento. */
export const VAGAS_MAX_POR_VENDA = 3;

/** Regra 11.16: com pelo menos 3 vendas do prédio na janela, usa a mediana do prédio. */
export const FORA_CURVA_MIN_VENDAS_PREDIO = 3;

/** Regra 11.16: janela de 36 meses (terminando na data da venda, plans/8.4-consolidacao.md). */
export const FORA_CURVA_JANELA_MESES = 36;

/** Regra 11.16: fora da curva se m2_privativo < 0,6 × a mediana de referência. */
export const FORA_CURVA_FATOR_MIN = 0.6;

/** Regra 11.16: fora da curva se m2_privativo > 1,6 × a mediana de referência. */
export const FORA_CURVA_FATOR_MAX = 1.6;

/** Regra 11.16: fora da curva se valor_declarado < 0,5 × o valor venal de referência. */
export const FORA_CURVA_VENAL_FRACAO = 0.5;

// ---------------------------------------------------------------------------
// Épico 8.5 — coleta de anúncios (regras 11.8, 11.13; seções 12 e 17; assunção A4).
// ---------------------------------------------------------------------------

/** Regra 11.24 (épico 8.20): prédios da fila de calibração coletados por execução da rotina coleta-fila. */
export const FILA_MAX_PREDIOS_EXECUCAO = 30;

/** Regra 11.24: créditos do Firecrawl da fila nas últimas 24 h (~20 prédios a ~7 créditos; até ~4.500 por mês, dentro do Hobby). */
export const FILA_MAX_CREDITOS_DIA = 150;

/** Regra 11.24: prédios novos que uma conta põe na fila nas últimas 24 h (contra abuso). */
export const FILA_MAX_PREDIOS_CONTA_DIA = 10;

/**
 * Regra 11.24: minutos depois dos quais um prédio em "coletando" é considerado de uma execução que morreu
 * (timeout de 45 min do workflow, runner cancelado) e volta para a fila no início da execução seguinte.
 */
export const FILA_COLETANDO_EXPIRA_MIN = 60;

/** Regra 11.24: prazo, em horas, dito na resposta do MCP para o prédio que entrou na fila (rotina de hora em hora). */
export const FILA_PRAZO_HORAS = 2;

/** Regra 11.13: coletar no máximo os 150 prédios de maior prioridade por rodada. */
export const COLETA_MAX_PREDIOS = 150;

/** Regra 11.13: prédio coletado não é recoletado antes de 90 dias. */
export const COLETA_RECOLETA_DIAS = 90;

/** Regra 11.13: vendas de compra e venda dos últimos 24 meses entram na prioridade. */
export const PRIORIDADE_JANELA_MESES = 24;

/** Regra 11.13: peso do pior selo das plantas do prédio na prioridade de coleta. */
export const PRIORIDADE_PESO_SELO = {
  sem_dado: 4,
  estimada: 3,
  indicativa: 2,
  calibrada: 0,
  confirmada: 0,
} as const;

/**
 * Épico 8.16 / regra 11.13 (partida): enquanto o prédio não tem fator de referência no seu grupo
 * (11.10), prédios com até 2 plantas não especiais têm a prioridade multiplicada pelo bônus. Neles o
 * casamento (11.8) não depende de fator: 1 planta casa direto e 2 plantas casam a faixa.
 */
export const PARTIDA_MAX_PLANTAS = 2;

/** Épico 8.16 / regra 11.13 (partida): multiplicador da prioridade dos prédios pequenos. */
export const PRIORIDADE_BONUS_PARTIDA = 10;

/**
 * Épico 8.16 / regra 11.13: no máximo 50 buscas pelo nome do condomínio por rodada (uma por prédio
 * com planta indicativa, para achar a 2ª evidência que calibra a planta).
 */
export const COLETA_MAX_BUSCAS_NOME = 50;

/** Limite técnico: ids por chamada com .in() (vai na URL do PostgREST; acima de ~100 dá "URI too long"). */
export const LOTE_IN_IDS = 100;

/**
 * Épico 8.16 / seção 8.5: trechos de URL de páginas de busca/listagem, descartadas antes do scrape. Comparados com
 * host + caminho (sem "www."), então um trecho pode valer só para um domínio: as listagens da Attria (bairro e
 * condomínios do bairro) entraram em 01/12/2026; a página de condomínio da Lopes ("/condominios/sp/…") continua passando.
 */
export const ANUNCIO_PATHS_LISTAGEM = ["/busca/", "attria.com.br/condominios/", "attria.com.br/venda/", "attria.com.br/aluguel/"] as const;

/** Épico 8.5: até 5 resultados da busca são raspados por prédio. */
export const COLETA_RESULTADOS_POR_PREDIO = 5;

/**
 * Assunção A4: domínios da allowlist de anúncios e páginas de condomínio (seção 20: sai daqui se pedir para parar).
 * O QuintoAndar saiu em 01/12/2026 (decisão do usuário): nas rodadas de 30/11 foram 406 das 854 páginas e só 4 deram
 * área exata casada a uma planta (as páginas de condomínio dele trazem só faixa de área). A Attria entrou no mesmo dia:
 * no teste com 4 prédios, a página de condomínio e a do imóvel trazem endereço com número e área útil exata.
 */
export const ANUNCIO_DOMINIOS = ["lopes.com.br", "loft.com.br", "attria.com.br"] as const;

/** Regra 11.8: similaridade mínima do logradouro para casar anúncio com prédio. */
export const CASAMENTO_SIMILARIDADE_MINIMA = 0.6;

/** Regra 11.8: a planta escolhida tem área IPTU a até 12% da área IPTU estimada pelo anúncio. */
export const CASAMENTO_TOLERANCIA_PLANTA = 0.12;

/** Seção 12: em 429/5xx do Firecrawl, até 3 tentativas com espera de 10, 30 e 90 s. */
export const FIRECRAWL_ESPERAS_S = [10, 30, 90] as const;

/**
 * Teto padrão de créditos do Firecrawl por execução (FIRECRAWL_MAX_CREDITOS_EXECUCAO; seção 17).
 * O spec diz 600; o usuário decidiu 100 em 22/11/2026: plano grátis do Firecrawl (1.000/mês)
 * dividido com outros apps dele. Vale para anúncios (8.5) e editais (8.5.1); ~4 prédios por rodada.
 */
export const FIRECRAWL_MAX_CREDITOS_PADRAO = 100;

/** Custo previsto de uma busca (créditos), só para decidir se cabe no teto; a conta usa o creditsUsed real. */
export const FIRECRAWL_CUSTO_BUSCA = 2;

/** Custo previsto de um scrape com extração JSON (créditos), idem. */
export const FIRECRAWL_CUSTO_SCRAPE = 5;

/** Épico 8.15: custo previsto de um scrape só com markdown (créditos), idem. A extração sai do Claude. */
export const FIRECRAWL_CUSTO_SCRAPE_MARKDOWN = 1;

/**
 * Épico 8.15: teto padrão de páginas de anúncio lidas pelo Claude por execução
 * (ANUNCIO_MAX_PAGINAS_EXECUCAO; seção 17). Separado do teto de PDFs de leilão a pedido do usuário
 * (27/11/2026): os PDFs usam o Sonnet e custam mais.
 */
export const ANUNCIO_MAX_PAGINAS_PADRAO = 150;

/** Épico 8.15 / 13.3: o markdown do anúncio enviado ao Claude é cortado neste tamanho (limita tokens e custo). */
export const ANUNCIO_MARKDOWN_MAX_CARACTERES = 12_000;

/** Limite técnico: tokens de saída da extração do anúncio (a resposta é só o JSON da 13.3). */
export const ANUNCIO_MAX_TOKENS_RESPOSTA = 1024;

/** Épico 8.15 / seção 4.2: extração dos anúncios com o Haiku (texto curto, campos simples). */
export const MODELO_EXTRACAO_ANUNCIO = "claude-haiku-4-5";

// ---------------------------------------------------------------------------
// Épico 8.5.1 — editais de leilão (regras 11.19 e 11.20; seções 4.2, 17 e 18.4; assunção A10).
// ---------------------------------------------------------------------------

/** Regra 11.19 (a): guias de arrematação/consolidação fiduciária dos últimos 36 meses apontam alvos. */
export const LEILAO_ALVOS_JANELA_MESES = 36;

/** Regra 11.19 (b): os 100 prédios de maior prioridade_coleta sem planta confirmada. */
export const LEILAO_ALVOS_MAX_PRIORIDADE = 100;

/** Regra 11.19: cada prédio é buscado em leilões no máximo uma vez a cada 180 dias. */
export const LEILAO_RECOLETA_DIAS = 180;

/** Épico 8.5.1 / seção 18.4: teto padrão de alvos por execução (LEILAO_MAX_ALVOS_EXECUCAO). */
export const LEILAO_MAX_ALVOS_PADRAO = 100;

/** Seção 17: teto padrão de documentos lidos pela Claude API por execução (CLAUDE_MAX_DOCUMENTOS_EXECUCAO). */
export const CLAUDE_MAX_DOCUMENTOS_PADRAO = 150;

/** Épico 8.5.1: até 3 resultados da busca são raspados por alvo. */
export const LEILAO_RESULTADOS_POR_ALVO = 3;

/** Assunção A10: allowlist inicial de leilões (LEILAO_DOMINIOS substitui, seção 18.4). */
export const LEILAO_DOMINIOS_PADRAO = [
  "venda-imoveis.caixa.gov.br",
  "portalzuk.com.br",
  "megaleiloes.com.br",
  "sodresantoro.com.br",
  "frazaoleiloes.com.br",
  "biasileiloes.com.br",
  "lancejudicial.com.br",
] as const;

/**
 * Limite técnico: tamanho máximo do PDF enviado à Claude API. A requisição aceita 32 MB e o PDF
 * vai em base64 (+33%), então o PDF cru fica em 23 MB (24 MB em base64 já dá os 32 MB, sem folga para o resto).
 */
export const PDF_TAMANHO_MAXIMO_BYTES = 23 * 1024 * 1024;

/** Limite técnico: tokens de saída da leitura do PDF (a resposta é só o JSON da 13.4). */
export const PDF_MAX_TOKENS_RESPOSTA = 4096;

/** Limite técnico: guias lidas por matrícula no casamento da 11.20 (uma matrícula é de uma unidade). */
export const LEILAO_GUIAS_POR_MATRICULA = 100;

/** Seção 4.2: leitura de PDFs de leilão com o Sonnet da geração atual. */
export const MODELO_EXTRACAO_PDF = "claude-sonnet-5";

// ---------------------------------------------------------------------------
// Épico 8.6 — calibração (regras 11.9, 11.10 e 11.12; seção 8.6; D12; assunção A6).
// ---------------------------------------------------------------------------

/** Regra 11.9: evidências concordam para "calibrada" se ficam a até 3% da mediana delas. */
export const CALIBRADA_CONCORDANCIA = 0.03;

/** Regra 11.9: "calibrada" exige ≥ 2 evidências concordantes, de URLs distintas. */
export const CALIBRADA_MIN_EVIDENCIAS = 2;

/** Regra 11.9: ≥ 2 evidências que não concordam a 3% mas concordam a 8% → "indicativa". */
export const INDICATIVA_CONCORDANCIA = 0.08;

/** Regra 11.9: "indicativa" por concordância a 8% exige ≥ 2 evidências (com 1 só, é indicativa direto). */
export const INDICATIVA_MIN_EVIDENCIAS = 2;

/**
 * Regra 11.9 (decisão do usuário, 01/12/2026): a área privativa de um anúncio não pode passar de
 * ANUNCIO_FATOR_MAX × a área IPTU (construída) da planta casada; acima disso a evidência é desprezada.
 */
export const ANUNCIO_FATOR_MAX = 1;

/** Regra 11.9: 2+ editais na mesma planta valem pela mediana se concordam a 3%. */
export const EDITAIS_CONCORDANCIA = 0.03;

/** Seção 8.6: edital que diverge mais de 5% da área calibrada por anúncios → revisão edital_divergente. */
export const EDITAL_DIVERGENCIA_ANUNCIOS = 0.05;

/** Regra 11.10: usa o grupo de fator mais específico com pelo menos 8 plantas. */
export const FATOR_GRUPO_MIN_PLANTAS = 8;

/** Regra 11.12: cada fator deve ficar a até 10% do fator_predio. */
export const COERENCIA_FATOR_PREDIO = 0.1;

/** Regra 11.12: a coerência só se aplica a prédios com ≥ 2 plantas de selo ≥ indicativa. */
export const COERENCIA_MIN_PLANTAS = 2;

/** Regra 11.12: planta especial tem no máximo 2 unidades… */
export const ESPECIAL_MAX_UNIDADES = 2;

/** Regra 11.12: …e área ≥ 1,4 × a da planta seguinte. */
export const ESPECIAL_RAZAO_AREA = 1.4;

/** D12 / 7.2 (cobertura_bairros.vendas_24m): vendas consolidadas dos últimos 24 meses. */
export const COBERTURA_JANELA_MESES = 24;

// ---------------------------------------------------------------------------
// Épico 8.8 — rotina "vigia" (observabilidade O3, acréscimo pedido pelo usuário).
// ---------------------------------------------------------------------------

/** O3: sonda sintética — este endereço (prédio de teste do 8.1/8.2) precisa ser achado pela busca da 11.5. */
export const VIGIA_SONDA_ENDERECO = "Rua Joaquim Antunes, 577";

/**
 * O3: execuções mais recentes lidas POR ROTINA para avaliar a saúde (cobre a janela de volume, as várias
 * referências do ITBI e a última de cada rotina). Épico 8.20: era uma janela única de 200 de todas as
 * rotinas juntas, que a fila de calibração (de hora em hora) enchia em ~4 dias, escondendo IPTU e ITBI.
 */
export const VIGIA_EXECUCOES_LIDAS_POR_ROTINA = 50;

/** O3: fotos de cobertura mais recentes lidas (duas por bairro bastam para a queda de cobertura). */
export const VIGIA_COBERTURAS_LIDAS = 40;

// ---------------------------------------------------------------------------
// Épico 8.9 — servidor MCP (seção 13.2; regra 11.17; princípio 1).
// ---------------------------------------------------------------------------

/** 13.2 vendas_predio: janela padrão e máxima, em meses. */
export const MCP_VENDAS_MESES_PADRAO = 36;
export const MCP_VENDAS_MESES_MAX = 120;

/** 13.2 m2_bairro: janela padrão e máxima, em meses (11.17: "padrão 24 meses"). */
export const MCP_BAIRRO_MESES_PADRAO = 24;
export const MCP_BAIRRO_MESES_MAX = 60;

/** 13.2 comparaveis: janela padrão (meses), limite padrão e máximo de vendas. */
export const MCP_COMPARAVEIS_MESES_PADRAO = 24;
export const MCP_COMPARAVEIS_LIMITE_PADRAO = 10;
export const MCP_COMPARAVEIS_LIMITE_MAX = 30;

/** 13.2 comparaveis: área privativa a ±20% da informada (ou da planta mais comum do prédio). */
export const MCP_COMPARAVEIS_FAIXA_AREA = 0.2;

/** 13.2 comparaveis: década de construção a ±1. */
export const MCP_COMPARAVEIS_DECADAS = 1;

/** 13.2 buscar_predio: endereço com 3 a 200 caracteres. */
export const MCP_ENDERECO_MIN = 3;
export const MCP_ENDERECO_MAX = 200;

/** Regra 11.17: selos que entram nas medianas (≥ estimada; sem_dado fica de fora). */
export const MEDIANA_SELOS = ["estimada", "indicativa", "calibrada", "confirmada"] as const;

/** O5: a avaliação de saúde é guardada por 5 minutos em cada instância do servidor MCP. */
export const MCP_SAUDE_CACHE_MS = 5 * 60 * 1000;

// ---------------------------------------------------------------------------
// Épico 8.10 — OAuth do MCP e contas de cliente (seções 6.3 e 6.5; regras 11.21 e 11.22).
// ---------------------------------------------------------------------------

/** Regra 11.21: contas de cliente novas aceitas nas últimas 24 h (quem já tem conta entra sempre). */
export const CLIENTES_NOVOS_POR_DIA = 50;

/**
 * Regra 11.22: chamadas ao MCP por conta Básico (somando os tokens dela) no minuto corrente. Era 10 (8.17); passou a 30 em
 * 30/11/2026 (decisão do usuário) para que o teste do revisor do diretório de conectores não caia no limite numa rajada.
 */
export const MCP_CHAMADAS_POR_MINUTO = 30;

/** Regra 11.22: chamadas ao MCP por conta Básico (somando os tokens dela) nas últimas 24 h; ~20 perguntas (8.17, decisão de 30/11/2026). */
export const MCP_CHAMADAS_POR_DIA = 60;

/** Regra 11.22 e épico 8.18: chamadas ao MCP por conta Pro nas últimas 24 h (decisão do usuário, 30/11/2026). O Básico usa MCP_CHAMADAS_POR_DIA; o Admin não tem limite. */
export const MCP_PRO_CHAMADAS_POR_DIA = 600;

/** Regra 11.22 e épico 8.18: chamadas ao MCP por conta Pro no minuto corrente; igual ao Básico (decisão de 30/11/2026). */
export const MCP_PRO_CHAMADAS_POR_MINUTO = 30;

/** 6.5, passo 4: validade do código de autorização, em segundos (10 min). */
export const OAUTH_CODIGO_SEGUNDOS = 600;

/** 6.5, passo 3: máximo de redirect_uris por cliente registrado e tamanhos máximos. */
export const OAUTH_REDIRECT_URIS_MAX = 5;
export const OAUTH_REDIRECT_URI_MAX = 500;
export const OAUTH_CLIENTE_NOME_MAX = 100;

/** RFC 7636: tamanho do code_verifier do PKCE. */
export const PKCE_VERIFIER_MIN = 43;
export const PKCE_VERIFIER_MAX = 128;

/** 6.5, passo 2: validade do cookie do login com Google (state e PKCE), em segundos. */
export const LOGIN_GOOGLE_COOKIE_SEGUNDOS = 600;

/** 6.5: validade da sessão do cliente nas telas do OAuth, em dias. */
export const SESSAO_CLIENTE_DIAS = 30;

/** 6.5, passo 3: clientes OAuth registrados por hora (freio contra quem enche a tabela). */
export const OAUTH_REGISTROS_POR_HORA = 200;

/** 6.5, passo 3: clientes OAuth que nunca autorizaram nada são apagados depois destes dias. */
export const OAUTH_CLIENTE_SEM_USO_DIAS = 30;

/** 6.5, passo 2: tempo máximo da troca do código com o Google, em ms. */
export const GOOGLE_TOKEN_TIMEOUT_MS = 5000;

/** Seção 15 / regra 11.22: a partir deste tempo de espera (s), a mensagem fala em minutos. */
export const LIMITE_MENSAGEM_MINUTOS_S = 120;

/** Seção 16: contas conectadas por página na tela Chaves de API (abaixo do corte de 1.000 do PostgREST). */
export const CONTAS_CONECTADAS_POR_PAGINA = 50;

// ---------------------------------------------------------------------------
// Épico 8.11 — site público.
// ---------------------------------------------------------------------------

/** 8.11: o site relê a cobertura e a venda mais recente uma vez por dia (s). */
export const SITE_REVALIDAR_S = 86400;

// ---------------------------------------------------------------------------
// Épico 8.12 — eventos de produto no Visão de Produto (seção 21).
// ---------------------------------------------------------------------------

/** Seção 21: tempo máximo do envio de um evento ao Visão de Produto, em ms (nunca atrasa a resposta). */
export const VISAO_TIMEOUT_MS = 4000;

// ---------------------------------------------------------------------------
// Épico 8.13 — "Teste aqui" no site (regra 11.23).
// ---------------------------------------------------------------------------

/** Regra 11.23: uma busca por IP a cada tantos dias (o hash do IP é apagado depois). */
export const SITE_TESTE_JANELA_DIAS = 30;

/** Regra 11.23: vendas mostradas na amostra do site (as mais recentes). */
export const SITE_TESTE_VENDAS = 3;

/** Regra 11.23: janela das vendas da amostra, em meses. */
export const SITE_TESTE_MESES = 36;

/** 8.13: tempo máximo da conferência do Turnstile, em ms. */
export const TURNSTILE_TIMEOUT_MS = 5000;

// ---------------------------------------------------------------------------
// Épico 8.14 — bairros da zona sul.
// ---------------------------------------------------------------------------

/** 8.14: guias por chamada de m2_itbi_reatribuir_bairros na carga forçada do ITBI (abaixo do corte de 1.000). */
export const REATRIBUIR_LOTE = 500;

/**
 * Seção 9.2 (8.17): a ligação tardia das guias olha só as unidades criadas desde o início da última
 * calibração concluída menos esta margem, em horas.
 */
export const LIGACAO_MARGEM_HORAS = 24;

// ---------------------------------------------------------------------------
// Épico 8.21 — avaliação do apartamento, IPCA, liquidez, pedido x fechado e história do prédio (regra 11.25).
// ---------------------------------------------------------------------------

/** Regra 11.25: janela das vendas da avaliação, em meses (decisão do usuário, 11/12/2026), com valores corrigidos pelo IPCA. */
export const AVALIACAO_MESES = 36;

/** Regra 11.25, nível 1: vendas mínimas da mesma planta. */
export const AVALIACAO_MIN_VENDAS_PLANTA = 3;

/** Regra 11.25, nível 2: vendas mínimas do mesmo prédio com área privativa a ±20% da planta. */
export const AVALIACAO_MIN_VENDAS_PREDIO = 3;

/** Regra 11.25, nível 3: comparáveis mínimas do bairro (área ±20%, década ±1, como em comparaveis). */
export const AVALIACAO_MIN_VENDAS_BAIRRO = 5;

/** Regra 11.25: vendas mínimas para a confiança alta ou média (fora da mesma planta). */
export const AVALIACAO_CONFIANCA_MIN_VENDAS = 5;

/** Regra 11.25: variação (p75 − p25) ÷ mediana máxima da confiança alta. */
export const AVALIACAO_DISPERSAO_ALTA = 0.15;

/** Regra 11.25: variação (p75 − p25) ÷ mediana máxima da confiança média. */
export const AVALIACAO_DISPERSAO_MEDIA = 0.3;

/** Regra 11.25: o preço provável, a faixa e o preço de anúncio sugerido saem arredondados a este valor, em reais. */
export const AVALIACAO_ARREDONDAMENTO = 1000;

/** Regra 11.25: vendas da base devolvidas na resposta da avaliação. */
export const AVALIACAO_VENDAS_RESPOSTA = 10;

/** Regra 11.25 (antecipa 28.6): anúncios de venda considerados na margem pedido x fechado, em dias. */
export const MARGEM_ANUNCIOS_DIAS = 180;

/** Regra 11.25: pares anúncio × vendas da planta mínimos para mostrar a margem do prédio. */
export const MARGEM_MIN_PARES_PREDIO = 3;

/** Regra 11.25: pares mínimos para mostrar a margem do bairro, quando o prédio não tem amostra. */
export const MARGEM_MIN_PARES_BAIRRO = 20;

/** Regra 11.25: vendas mínimas da planta (na janela da avaliação) para o m² fechado de um par da margem. */
export const MARGEM_MIN_VENDAS_PLANTA = 3;

/** Regra 11.25: janela da liquidez do prédio (vendas de compra e venda), em meses. */
export const LIQUIDEZ_MESES = 12;

/** Regra 11.25: a liquidez do bairro sai das vendas de 24 meses da cobertura (m2_cobertura_bairros), em meses. */
export const LIQUIDEZ_BAIRRO_MESES = 24;

/** História do prédio (8.21): vendas mínimas no primeiro ano e nos últimos 12 meses para mostrar a valorização do m². */
export const HISTORIA_MIN_VENDAS_PERIODO = 3;

/** 8.21: primeiro mês da série do IPCA (as vendas da base começam em 2021, D1). */
export const IPCA_INICIO = "2021-01-01";

/** 8.21: tempo-limite da consulta ao Banco Central (SGS 433); um BCB parado não pode prender a carga do ITBI. */
export const IPCA_TEMPO_LIMITE_MS = 30_000;

// ---------------------------------------------------------------------------
// Épico 8.22 — entorno do prédio pelo Censo 2022 (regra 11.26).
// ---------------------------------------------------------------------------

/** Regra 11.26: raio do entorno, em metros; somam-se os setores cujo centro fica até esta distância do prédio (decisão do usuário, 17/12/2026). */
export const CENSO_RAIO_ENTORNO_M = 500;

/** Regra 11.26, método `numero_vizinho`: distância máxima entre o número do prédio e o do endereço do CNEFE no mesmo CEP. */
export const CENSO_NUMERO_VIZINHO_MAX = 30;

/** Regra 11.26: moradores mínimos no raio para o entorno ser mostrado (abaixo disso, a soma fala de poucos quarteirões). */
export const CENSO_MIN_MORADORES_ENTORNO = 1_000;

/** Regra 11.26: código IBGE do município de São Paulo; os setores e o CNEFE são filtrados por ele. */
export const CENSO_MUNICIPIO_SP = "3550308";

// ---------------------------------------------------------------------------
// Épico 8.23 — escolas e comércio perto do prédio (regra 11.27).
// ---------------------------------------------------------------------------

/** Regra 11.27: raio das escolas, em metros (decisão do usuário, 17/12/2026). */
export const VIZINHANCA_RAIO_ESCOLAS_M = 1_000;

/** Regra 11.27: raio do comércio, em metros (decisão do usuário, 18/12/2026: "o raio de 500m esta grande...pode ser 300"; era 500 no 8.23). */
export const VIZINHANCA_RAIO_COMERCIO_M = 300;

/** Regra 11.27: raio dos mercados, em metros (decisão do usuário, 21/12/2026: "pode colocar 500 m só pro mercado. O restante pode continuar com 300"). */
export const VIZINHANCA_RAIO_MERCADOS_M = 500;

/** Regra 11.27, passo 4: estabelecimentos mais próximos listados com nome fantasia, por grupo (épico 8.25). */
export const VIZINHANCA_COMERCIOS_LISTADOS = 3;

/** Regra 11.27, passo 4: escolas mais próximas listadas com nome, rede, etapas e distância (decisão do usuário, 17/12/2026). */
export const VIZINHANCA_ESCOLAS_LISTADAS = 5;

/** Regra 11.27: código do município de São Paulo na tabela de municípios da Receita (não é o código IBGE). */
export const RECEITA_MUNICIPIO_SP = "7107";

/** Regra 11.27: situação cadastral "ativa" no arquivo de Estabelecimentos da Receita. */
export const RECEITA_SITUACAO_ATIVA = "02";

/**
 * Regra 11.27, passo 4 (épico 8.25): naturezas jurídicas (tabela da Receita, arquivo Empresas) de firma
 * de uma pessoa só, cujo nome fantasia não é gravado (princípio 4: o nome costuma ser o da pessoa):
 * 2135 Empresário (Individual), que inclui todo MEI, e 2305 Empresa Individual de Responsabilidade
 * Limitada (EIRELI). O estabelecimento continua na contagem, só sem nome.
 */
export const RECEITA_NATUREZAS_SEM_NOME: readonly string[] = ["2135", "2305"];

/**
 * Regra 11.27, passo 3: CNAE principal (7 dígitos, sem pontuação) de cada grupo do comércio. Os cinco primeiros
 * vêm do 8.23; os outros, do 8.31 (lista aprovada pelo usuário, 25/12/2026; creche fica de fora porque já sai
 * do Censo Escolar). Hospital saiu no mesmo dia (decisão do usuário, 25/12/2026: "tira o hospital"): o CNAE
 * 8610-1/01 também é usado por firmas de médicos, e a contagem não separava hospital de consultório.
 */
export const VIZINHANCA_CNAES = {
  mercado: ["4711301", "4711302", "4712100", "4724500"],
  padaria: ["1091102", "4721102"],
  farmacia: ["4771701", "4771702", "4771703"],
  restaurante_bar: ["5611201", "5611203", "5611204", "5611205"],
  academia: ["9313100"],
  papelaria: ["4761003"],
  banca_jornal: ["4761002"],
  acougue: ["4722901"],
  pet_shop: ["4789004", "9609208"],
  veterinario: ["7500100"],
  lavanderia: ["9601701", "9601702"],
  salao_beleza: ["9602501", "9602502"],
  chaveiro: ["9529102"],
  clinica: ["8630501", "8630502", "8630503", "8630504"],
  laboratorio: ["8640202"],
  posto_combustivel: ["4731800"],
  banco: ["6421200", "6422100"],
} as const;

/** Regra 11.27, passo 3: complemento que indica apartamento ("AP", "APTO", "APT", "APARTAMENTO"); a empresa fica de fora. */
export const VIZINHANCA_COMPLEMENTO_APARTAMENTO = /\bAP(TO|T|ARTAMENTO)?\b/;

// ---------------------------------------------------------------------------
// Épico 8.24 — ocorrências registradas perto do prédio (regra 11.28).
// ---------------------------------------------------------------------------

/** Regra 11.28: raio das ocorrências em volta do prédio, em metros (proposta aprovada pelo usuário, 18/12/2026). */
export const OCORRENCIAS_RAIO_M = 500;

/** Regra 11.28: meses publicados somados (os 12 últimos meses de registro da planilha mais recente). */
export const OCORRENCIAS_JANELA_MESES = 12;

/** Regra 11.28: prédios do mesmo bairro na base para mostrar a mediana (com um só, ela seria o próprio prédio). */
export const OCORRENCIAS_MIN_PREDIOS_BAIRRO = 2;

/**
 * Regra 11.28, passo 2: natureza apurada (SPDadosCriminais da SSP-SP) de cada contagem. Ficam de fora roubo
 * e furto de carga (não são de rua) e as demais naturezas.
 */
export const OCORRENCIAS_NATUREZAS = {
  roubos: "ROUBO - OUTROS",
  furtos: "FURTO - OUTROS",
  roubos_veiculo: "ROUBO DE VEÍCULO",
  furtos_veiculo: "FURTO DE VEÍCULO",
} as const;

/**
 * Regra 11.28, passo 2: rubrica dos boletins de celular (CelularesSubtraidos). Perda e extravio, estelionato
 * e as outras rubricas ficam de fora.
 */
export const OCORRENCIAS_RUBRICAS_CELULAR = {
  roubos_celular: /^Roubo \(art\. 157/,
  furtos_celular: /^Furto \(art\. 155/,
} as const;

/**
 * Regra 11.27, passo 4 (épico 8.25; verificação de 18/12/2026): fração mínima dos CNPJs do comércio que
 * precisa ser achada nas Empresas do mesmo mês, com natureza jurídica legível. Abaixo disso o layout mudou
 * ou faltou arquivo, e a carga para em vez de gravar nomes sem saber se a firma é de uma pessoa só.
 */
export const RECEITA_EMPRESAS_ACHADAS_MIN = 0.95;

// ---------------------------------------------------------------------------
// Épico 8.26 — Relatório do imóvel para o cliente (regra 11.29).
// ---------------------------------------------------------------------------

/** Regra 11.29: relatórios por mês (horário de São Paulo) numa conta Básico, durante o teaser do Premium (decisão do usuário, 19/12/2026). */
export const RELATORIO_POR_MES_BASICO = 3;

/** Regra 11.29: relatórios por mês numa conta Pro, o futuro Premium (decisão do usuário, 19/12/2026). A conta Admin não tem cota. */
export const RELATORIO_POR_MES_PRO = 30;

/** Regra 11.29: vendas registradas listadas no relatório (da mesma planta primeiro, depois do prédio). */
export const RELATORIO_VENDAS_LISTADAS = 10;

/**
 * Regra 11.29: o relatório lista só as vendas de tamanho parecido com o apartamento avaliado, com área privativa até
 * 25% acima ou abaixo da dele (decisão do usuário, 19/12/2026: estúdio de 24 m² não serve de comparação para 153 m²).
 */
export const RELATORIO_VENDAS_TOLERANCIA_AREA = 0.25;

/**
 * Regra 11.29: em "Escolas e comércio" do relatório, cada grupo (escolas, supermercados, farmácias, academias,
 * restaurantes e bares, outros) lista no máximo 5 lugares, do mais perto ao mais longe (decisão do usuário, 19/12/2026).
 */
export const RELATORIO_LUGARES_POR_GRUPO = 5;

/**
 * Regra 11.29: no quadro de ocorrências do relatório, o número do entorno do prédio conta como "perto da mediana do
 * bairro" quando fica até 10% acima ou abaixo dela; fora disso, "abaixo" (bom) ou "acima" (ruim). Decisão do usuário,
 * 19/12/2026: o quadro mostra num gráfico se o entorno é melhor ou pior que o bairro.
 */
export const RELATORIO_OCORRENCIAS_FAIXA_MEDIANA = 0.1;

/** Regra 11.29: tamanho do código do link /r/<código> (base64url de 16 bytes aleatórios, 128 bits). */
export const RELATORIO_CODIGO_TAMANHO = 22;

/** Épico 8.26: relatórios devolvidos por meus_relatorios. */
export const RELATORIO_LISTADOS = 20;

/** Épico 8.26: validade, em segundos, da prévia do assistente sem formulário (token HMAC, padrão do Reuna). */
export const PREVIA_SEGUNDOS = 600;

/** Épico 8.26: tamanho máximo do HTML do formulário do chat embutido no servidor (300 KB, padrão do Reuna). */
export const FORMULARIO_HTML_MAX_BYTES = 300 * 1024;

/** Regra 11.30 e épico 8.27: valor mensal do Pro (Premium), em reais, cobrado no cartão pelo Asaas (decisão do usuário, 19/12/2026). */
export const PREMIUM_PRECO_MENSAL = 50;

/** Regra 11.30: minutos que o link do checkout do Asaas vale (o Asaas aceita de 10 a 1.440). */
export const PREMIUM_CHECKOUT_MINUTOS = 60;

/** Regra 11.30: dias em que a conta continua Pro depois do fim do mês pago, enquanto o Asaas tenta cobrar o cartão de novo (decisão do usuário, 19/12/2026). Cancelada não tem carência. */
export const PREMIUM_CARENCIA_DIAS = 3;

/** Regra 11.32 e épico 8.35: anúncios que precisam concordar no nome do condomínio para ele virar o nome do prédio (um anúncio só já trouxe o nome de outro prédio, 26/12/2026). Nome conferido (m2_predios_conferidos) vale antes. */
export const NOME_PREDIO_MIN_ANUNCIOS = 2;

/** Regra 11.34 e épico 8.38: cálculos da calculadora de venda por mês (horário de São Paulo) numa conta Básico; o mesmo número do relatório (11.29). */
export const CALCULO_POR_MES_BASICO = 3;

/** Regra 11.34: cálculos da calculadora de venda por mês numa conta Pro (Premium). A conta Admin não tem cota. */
export const CALCULO_POR_MES_PRO = 30;

/** Regra 11.34: vendas registradas que a calculadora mostra embaixo do preço (a avaliação devolve até AVALIACAO_VENDAS_RESPOSTA). */
export const CALCULADORA_VENDAS_LISTADAS = 5;

/** Regra 11.34: acima desta fração das vendas num prédio só, a calculadora diz qual é, em vez de falar em prédios diferentes. */
export const CALCULADORA_FRACAO_PREDIO_DOMINANTE = 0.5;

/** Regra 11.34: menor e maior área privativa, em m², que a calculadora aceita digitada (pega erro de digitação, ex.: 72500). */
export const CALCULADORA_AREA_MIN = 10;
export const CALCULADORA_AREA_MAX = 2000;
