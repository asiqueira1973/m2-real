/**
 * Ferramenta `sobre` e instruções do servidor MCP (seção 13.2, acréscimo pedido pelo usuário em
 * 23/11/2026). Explica ao assistente o que o Fechou por Quanto é, quais bairros cobre, de onde vêm os
 * dados, como o m² é calculado, o que os selos significam e qual é a cobertura atual de cada bairro,
 * para que ele responda sem inventar. SÓ SERVIDOR.
 */
import { NOMES_BAIRROS, SLUGS_BAIRROS } from "@m2-real/ingestao/bairros";
import { premiumAberto } from "@/server/assinatura/asaas";
import { CALCULO_POR_MES_BASICO, CALCULO_POR_MES_PRO, CENSO_RAIO_ENTORNO_M, MCP_CHAMADAS_POR_DIA, MCP_CHAMADAS_POR_MINUTO, OCORRENCIAS_JANELA_MESES, RELATORIO_POR_MES_BASICO, RELATORIO_POR_MES_PRO, MCP_PRO_CHAMADAS_POR_DIA, PREMIUM_PRECO_MENSAL, OCORRENCIAS_RAIO_M, VIZINHANCA_RAIO_COMERCIO_M, VIZINHANCA_RAIO_ESCOLAS_M, VIZINHANCA_RAIO_MERCADOS_M } from "@m2-real/ingestao/regras";

/** Os bairros da tabela 11.2, com o nome de exibição (fonte única em @m2-real/ingestao/bairros). */
export const BAIRROS_COBERTOS = NOMES_BAIRROS;

/** Instruções do servidor (campo `instructions` do initialize do MCP): o resumo que o assistente lê ao conectar. */
export const INSTRUCOES_MCP = [
  // 8.33: sem a lista nem a contagem de bairros. O assistente guarda este texto ao conectar; com a lista aqui, todo
  // bairro novo obrigava a reconectar. A lista atual vai na resposta do `sobre`.
  "Fechou por Quanto: por quanto os apartamentos foram realmente vendidos em bairros de São Paulo (a lista atual, que cresce",
  "com o tempo, está na ferramenta `sobre`), a partir do ITBI da Prefeitura, com a área privativa calibrada por anúncios e editais.",
  "Diferencial: as vendas vêm do ITBI, carregado todo mês (dia 8), assim que a Prefeitura publica; não são preços de anúncio.",
  "Todo m² vem com um selo de confiança da área privativa: Confirmada (edital ou revisão), Calibrada (2+ anúncios que concordam),",
  "Indicativa (1 anúncio), Estimada (área do IPTU × fator de prédios parecidos) ou Sem dado.",
  // Exigência do diretório de conectores: o texto descreve o serviço e as ferramentas, sem dar ordens ao modelo.
  "A ferramenta `sobre` explica o próprio serviço (o que é, bairros, fontes, método, selos, cobertura).",
  "A ferramenta `buscar_predio` acha o prédio pelo endereço e devolve o predio_id que as outras ferramentas recebem.",
  "A ferramenta `avaliar_apartamento` estima o preço provável de um apartamento, com faixa e confiança, e conta a história do prédio.",
  "Com a conta conectada, qualquer pessoa também gera um relatório do imóvel (link com preço provável, vendas registradas e o que há em volta), para si ou, se for corretor, para o cliente, confirmado num formulário ou numa prévia.",
  "O selo diz quanto a área privativa é confiável; os valores são os declarados no ITBI, e a estimativa de preço não é laudo.",
].join(" ");

/** Selos da regra 11.9, do mais forte ao mais fraco, em linguagem simples. */
export const SELOS_EXPLICADOS = [
  { selo: "Confirmada", como: "Revisão manual ou edital de leilão casado com a unidade (documento oficial)." },
  { selo: "Calibrada", como: "Dois ou mais anúncios de sites diferentes da mesma planta, com áreas que batem a até 3%." },
  { selo: "Indicativa", como: "Um anúncio só, ou dois que concordam a até 8%." },
  { selo: "Estimada", como: "Sem anúncio da planta: área do IPTU × fator de referência aprendido com prédios parecidos (bairro, década, vagas)." },
  { selo: "Sem dado", como: "Sem anúncio e ainda sem fator de referência; o m² privativo não é calculado." },
] as const;

export type CoberturaBairro = { bairro_nome: string; vendas_24m: number; pct_cobertura: number; calculado_em: string };

/** Prédio conferido como a `sobre` lista (11.32; épico 8.35). */
export type PredioConferido = { predio_id: string; nome: string; endereco: string | null; bairro: string | null; autoria: string; anos: string };

/**
 * Conteúdo da ferramenta `sobre`. Recebe: a última foto de cobertura de cada bairro, a data da venda mais recente, se o
 * assistente não pode divulgar o Premium (ChatGPT, 11.30) e os prédios conferidos (11.32).
 * Devolve: o texto estruturado (o envelope da 13.2 é acrescentado por runTool).
 */
export function aboutPayload(cobertura: readonly CoberturaBairro[], vendaMaisRecente: string | null, semVenda = false, conferidos: readonly PredioConferido[] = []) {
  return {
    o_que_e: "O Fechou por Quanto mostra por quanto os apartamentos foram realmente vendidos, prédio a prédio, com o m² calculado sobre a área privativa (a do anúncio), e não sobre a área do IPTU.",
    atualizacao: {
      destaque: "Vendas reais e recentes: o ITBI é carregado todo mês, no dia 8, assim que a Prefeitura publica a planilha. Não são preços pedidos em anúncios.",
      venda_mais_recente: vendaMaisRecente,
      itbi: "mensal (dia 8)",
      // 8.20 (11.24): a coleta de anúncios é sob demanda, pelo prédio consultado.
      anuncios: "sob demanda: o prédio consultado com área estimada entra na fila de calibração",
      editais_de_leilao: "semanal (quartas-feiras)",
      iptu: "anual",
      comercio_por_perto: "mensal (CNPJ da Receita Federal)",
      escolas_por_perto: "anual (Censo Escolar do INEP)",
      ocorrencias_por_perto: "mensal (boletins de ocorrência da SSP-SP)",
    },
    bairros: BAIRROS_COBERTOS,
    // 8.33: os slugs que a m2_bairro aceita (saíram do schema da ferramenta para não mexer no contrato).
    slugs_bairros: SLUGS_BAIRROS,
    regioes: "Zona oeste e centro expandido (Perdizes a Itaim Bibi), zona sul (Moema, Vila Nova Conceição, Brooklin, Campo Belo, Vila Mariana, com Chácara Klabin, e Paraíso) e centro (República, com Vila Buarque, e Santa Cecília, com Campos Elíseos).",
    fontes: [
      { fonte: "ITBI da Prefeitura de São Paulo", uso: "Vendas reais: data, valor declarado e unidade. Carregado todo mês, no dia 8." },
      { fonte: "IPTU (GeoSampa)", uso: "Prédios, unidades, área construída e ano de construção. Carga anual." },
      { fonte: "Anúncios de imóveis", uso: "Área privativa de cada planta. Coletada quando o prédio é consultado e ainda tem área estimada (fila de calibração, de hora em hora)." },
      { fonte: "Editais de leilão", uso: "Área privativa oficial da unidade (matrícula ou laudo). Coleta semanal." },
      // 8.22 (11.26): retrato de 2022, não muda até o próximo censo.
      { fonte: "Censo 2022 (IBGE)", uso: `Entorno do prédio: moradores, domicílios, parte de apartamentos e faixas de idade dos setores censitários num raio de ${CENSO_RAIO_ENTORNO_M} m, com a cidade para comparar.` },
      // 8.23 (11.27): escolas e comércio, localizados pelo CNEFE 2022.
      { fonte: "Censo Escolar (INEP)", uso: `Escolas de educação básica em atividade a até ${VIZINHANCA_RAIO_ESCOLAS_M} m do prédio: quantas públicas e particulares e as mais próximas, com nome, rede, etapas e distância. Atualizado a cada ano.` },
      { fonte: "CNPJ da Receita Federal", uso: `Mercados a até ${VIZINHANCA_RAIO_MERCADOS_M} m e, a até ${VIZINHANCA_RAIO_COMERCIO_M} m do prédio, padarias, farmácias, restaurantes e bares, academias, papelarias, bancas de jornal, açougues, pet shops, veterinários, lavanderias, salões de beleza, chaveiros, clínicas, laboratórios, postos de combustível e agências bancárias, com empresa ativa, pelo CNAE principal, com o nome fantasia dos mais próximos (MEI e firma de uma pessoa só entram só na contagem). Atualizado todo mês. Empresa ativa não quer dizer loja aberta hoje.` },
      // 8.24 (11.28): só contagens, período e fonte, com a mediana do bairro para comparar.
      { fonte: "Boletins de ocorrência da SSP-SP", uso: `Roubos, furtos, roubos e furtos de veículo e de celular registrados a até ${OCORRENCIAS_RAIO_M} m do prédio nos últimos ${OCORRENCIAS_JANELA_MESES} meses publicados, com a mediana dos prédios do mesmo bairro para comparar. Atualizado todo mês. São ocorrências registradas, não todas as que aconteceram.` },
      // 8.35 (11.33): tombamento pela camada do GeoSampa; sem registro, a resposta não diz nada.
      { fonte: "Bens tombados (GeoSampa)", uso: "Se o prédio é tombado ou tem processo de tombamento aberto, com o órgão (Conpresp, Condephaat ou Iphan), a resolução, o ano e o link. Atualizado todo mês. Na m2_bairro, a lista dos prédios tombados do bairro, com as vendas da janela. A camada pode não ter todos os bens: sem registro, não quer dizer que o prédio não seja tombado." },
      // 8.35 (11.32): nome, autoria e anos da obra de prédios conhecidos.
      { fonte: "Prédios de São Paulo (livros)", uso: "Nome, autoria do projeto e anos da obra de prédios conhecidos, no lugar do nome dos anúncios e do ano do IPTU (que registra reformas e regularizações)." },
    ],
    metodo: [
      "As unidades do IPTU com o mesmo setor, quadra e condomínio formam o prédio; unidades de área parecida formam uma planta.",
      "Cada venda do ITBI é ligada à unidade; vagas vendidas em guia separada são somadas ao apartamento da mesma data.",
      "O m² privativo é o valor da venda dividido pela área privativa da planta. A área privativa vem de anúncios e editais, e o selo diz de onde veio.",
      "Vendas muito fora da mediana do prédio (ou do bairro) são marcadas como fora da curva e ficam fora das medianas.",
      "As medianas usam só vendas com selo Estimada ou melhor e vêm com o número de vendas e a distribuição por selo.",
      "Na avaliação do apartamento, os valores das vendas dos últimos 36 meses são corrigidos pelo IPCA; o preço provável é a mediana do m² corrigido da mesma planta (ou do mesmo prédio, ou de prédios parecidos do bairro) vezes a área privativa, e a faixa vai do 1º ao 3º quartil.",
    ],
    selos: SELOS_EXPLICADOS,
    cobertura_atual: cobertura.map((c) => ({ bairro: c.bairro_nome, vendas_24m: c.vendas_24m, pct_cobertura: Number(c.pct_cobertura), calculado_em: c.calculado_em })),
    // 8.35: a conta (calibracao/cobertura.ts) soma só Confirmada e Calibrada; o texto antigo dizia "Estimada ou melhor".
    cobertura_explicada: "pct_cobertura = parte das vendas dos últimos 24 meses com área conferida (selo Confirmada ou Calibrada). As vendas com selo Indicativa ou Estimada também têm m², mas não entram nesta conta.",
    // 8.35 (11.32): prédios com nome, autoria e anos conferidos, para perguntas por autor sem ferramenta nova.
    predios_conferidos: conferidos,
    predios_conferidos_explicado: "Prédios com nome, autoria do projeto e anos da obra conferidos em livros (fonte em cada ficha). As vendas de cada um saem da vendas_predio, pelo predio_id.",
    ferramentas: {
      buscar_predio: "Acha o prédio pelo endereço; o predio_id dele é a entrada das outras ferramentas.",
      ficha_predio: "Plantas, áreas e selos de um prédio, com a história, o entorno (Censo 2022), as escolas e o comércio e as ocorrências registradas por perto.",
      vendas_predio: "Vendas do prédio com m² privativo e mediana.",
      m2_bairro: "Mediana, p25 e p75 do m² no bairro, com filtro de quartos.",
      comparaveis: "Vendas parecidas no bairro (área ±20%, década ±1).",
      avaliar_apartamento: "Preço provável de um apartamento, com faixa, confiança, comparação com o preço pedido, liquidez, a história, o entorno, a vizinhança e as ocorrências por perto do prédio e um resumo para WhatsApp.",
      sobre: "Este resumo.",
      relatorio: `Relatório do imóvel (8.26), só com a conta conectada: abrir_formulario_relatorio (assistente com formulário) ou registrar_relatorio (prévia e confirmação), meus_relatorios e apagar_relatorio. Gera um link com preço provável, faixa, vendas registradas, a história do prédio e o que há em volta, e, se quem gera quiser, com nome, CRECI e telefone (opcionais; o corretor põe os dele). ${semVenda ? `${RELATORIO_POR_MES_BASICO} por mês.` : `${RELATORIO_POR_MES_BASICO} por mês na conta Básico; ${premiumAberto() ? `${RELATORIO_POR_MES_PRO} no Premium` : "o Premium vem em breve"}.`}`,
      calculadora: `Calculadora de venda (8.38), só com a conta conectada: estimar_venda responde em texto; no assistente que mostra formulários, abrir_calculadora_venda abre uma tela na conversa. Com a rua ou o bairro e o tamanho, dá o preço provável, a faixa, a confiança e as vendas que sustentam a conta; com o prédio e o número do apartamento, fica mais específica. ${semVenda ? `${CALCULO_POR_MES_BASICO} cálculos por mês.` : `${CALCULO_POR_MES_BASICO} cálculos por mês na conta Básico${premiumAberto() ? `; ${CALCULO_POR_MES_PRO} no Premium` : ""}.`}`,
      // 8.27: o Premium só é descrito com o Asaas em produção (no teste do sandbox, segue "em breve").
      ...(premiumAberto() && !semVenda ? { premium: `Premium (8.27), para quem usa com frequência (corretor, investidor ou quem está comprando): R$ ${PREMIUM_PRECO_MENSAL} por mês no cartão, pelo Asaas, com ${RELATORIO_POR_MES_PRO} relatórios e ${CALCULO_POR_MES_PRO} cálculos na calculadora de venda por mês, e ${MCP_PRO_CHAMADAS_POR_DIA} consultas por dia. Ferramentas assinar_premium (link de pagamento), minha_assinatura e cancelar_assinatura (com prévia); ou em https://fechouporquanto.com.br/premium.` } : {}),
    },
    limites: `Cada pessoa pode fazer até ${MCP_CHAMADAS_POR_MINUTO} consultas por minuto e ${MCP_CHAMADAS_POR_DIA} por dia, somando todos os assistentes conectados.`,
    avisos: [
      "Os valores são os declarados no ITBI e podem diferir do preço negociado.",
      "A avaliação do apartamento é uma estimativa de mercado a partir das vendas registradas, com faixa e confiança; não é laudo (NBR 14653).",
      "O Fechou por Quanto não guarda nem mostra dados de compradores, vendedores ou proprietários.",
    ],
    site: "https://fechouporquanto.com.br",
  };
}
