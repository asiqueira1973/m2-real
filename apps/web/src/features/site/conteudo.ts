/**
 * Texto do site público (épico 8.11), todo num lugar só para revisar. Linguagem de negócio, sem
 * jargão técnico. Os números do exemplo são vendas reais do ITBI (Rua João Ramalho, 586, Perdizes),
 * sem o número do apartamento.
 */

import { MCP_CHAMADAS_POR_DIA, MCP_CHAMADAS_POR_MINUTO } from "@m2-real/ingestao/regras";

/** Endereço do servidor MCP que a pessoa cola no assistente. */
export const ENDERECO_MCP = "https://fechouporquanto.com.br/mcp";

export const HERO = {
  selo: "A primeira plataforma de imóveis que roda na sua IA, via MCP",
  titulo: ["Por quanto o apartamento foi vendido.", "De verdade."],
  subtitulo:
    "Tem site que mostra o preço do anúncio. Tem site que mostra a média do bairro. O Fechou por Quanto é o primeiro que funciona dentro do seu assistente de IA: você pergunta do seu jeito e recebe as vendas reais, prédio a prédio, com a área certa e o grau de confiança de cada número. E ele responde também o que há em volta do apartamento: escolas, comércio, padarias e restaurantes por perto, e as ocorrências registradas pela SSP-SP.",
  acaoPrincipal: "Conectar ao meu assistente",
  acaoSecundaria: "Ver perguntas de exemplo",
  assistentes: "Funciona no Claude, no ChatGPT, no Grok e no Muse. No Claude, já está no diretório oficial de conectores.",
};

/**
 * "Por que é diferente" (decisão do usuário, 19/12/2026: "vários apps/sites fazem coisas parecidas, mas só
 * a gente tem MCP"). Compara com os sites de preço em geral, sem citar nenhum.
 */
/** Para quem é (pedido do usuário, 19/12/2026): corretor, quem vai comprar e investidor, com o que cada um ganha. */
export const PARA_QUEM = {
  rotulo: "Para quem é",
  titulo: "Para quem precisa do preço de verdade.",
  itens: [
    { titulo: "Quem vai comprar", texto: "Antes da proposta, saiba por quanto os apartamentos do prédio foram vendidos de verdade, compare com o preço pedido e veja o que há em volta: escolas, comércio e ocorrências." },
    { titulo: "Corretor", texto: "Responda o cliente com a venda registrada, não com a média dos anúncios. E gere, na própria conversa, o relatório do imóvel com o seu nome, o seu CRECI e o seu telefone." },
    { titulo: "Investidor", texto: "Compare prédios e bairros pelo m² das vendas reais e peça ao assistente para avisar quando sair venda nova, todo mês, assim que o ITBI atualizar." },
  ],
} as const;

export const DIFERENCIAL = {
  rotulo: "Por que é diferente",
  titulo: ["Os outros te dão uma tela.", "A gente te dá uma resposta."],
  texto:
    "Há vários sites e apps de preço de imóvel. Todos pedem que você entre, filtre, compare e tire a conclusão sozinho. O Fechou por Quanto é o primeiro a funcionar por MCP, o padrão que liga o seu assistente de IA a dados de verdade. Você pergunta; o assistente consulta, cruza e explica.",
  colunas: { aspecto: "", outros: "Sites e apps de preço", nos: "Fechou por Quanto" },
  linhas: [
    { aspecto: "Onde você consulta", outros: "Num site ou app a mais, com filtros e mapas", nos: "No assistente que você já usa: Claude, ChatGPT, Grok ou Muse" },
    { aspecto: "O preço", outros: "O pedido no anúncio ou a média do bairro", nos: "A venda registrada na Prefeitura, prédio a prédio, com a vaga somada" },
    { aspecto: "A área", outros: "A do anúncio ou a do IPTU, sem dizer qual", nos: "A privativa, com um selo que diz quanto confiar nela" },
    { aspecto: "O resto da decisão", outros: "Em outra aba, em outro site", nos: "Na mesma conversa: escolas, comércio, ocorrências, quem mora em volta e a inflação do período" },
    { aspecto: "A conclusão", outros: "Você faz as contas", nos: "O assistente compara, calcula e escreve. Não ficou claro? Pergunte de novo" },
  ],
  acao: "Conectar em três minutos",
} as const;

/**
 * Relatório do imóvel (épico 8.26; regra 11.29). Decisões do usuário: teaser do Premium (19/12/2026) e, no mesmo dia,
 * "relatório do imóvel e não relatório do corretor": qualquer pessoa gera o seu (quem compra, quem investe, o corretor
 * para o cliente), e o CRECI é opcional. Números do cartão: o exemplo real da Alameda Jauaperi, 185
 * (features/relatorio/exemplo.ts). A cota vem de regras.ts (regra 11.29).
 */
export const RELATORIO = {
  rotulo: (aberto: boolean) => (aberto ? "Relatório do imóvel · Premium" : "Relatório do imóvel · Premium em breve"),
  titulo: ["Peça o relatório na conversa.", "Leve o link para onde quiser."],
  texto: (porMes: number, porMesPro: number, preco: number, aberto: boolean) =>
    `Diga ao assistente o prédio e o apartamento. Em segundos sai um relatório do imóvel: preço provável, faixa, as vendas registradas na Prefeitura, a história do prédio e o que há em volta. Serve para você decidir a compra ou o investimento, ou para o corretor mandar ao cliente com o nome, o CRECI e o telefone dele. Abre no celular e vira PDF. ${aberto
      ? `Toda conta gera ${porMes} relatórios por mês, de graça. O Premium custa R$ ${preco} por mês no cartão, com ${porMesPro} relatórios por mês e mais perguntas ao assistente.`
      : `Hoje toda conta gera ${porMes} relatórios por mês, de graça; o Premium vem em breve, com mais perguntas e mais relatórios.`}`,
  assinar: "Assinar o Premium",
  itens: [
    "Preço provável e faixa, com as vendas que sustentam o número",
    "Para quem compra ou para quem vende, com o preço pedido comparado",
    "Escolas, comércio, ocorrências e quem mora em volta",
    "Com ou sem a assinatura do corretor",
    "Link que não expira, QR code e PDF em A4",
  ],
  pedido: "Faz um relatório do apartamento de 153 m² da Alameda Jauaperi, 185, que estou pensando em comprar.",
  acao: "Ver um relatório de exemplo",
  aviso: "Estimativa de mercado com vendas reais do ITBI. Não é laudo nem PTAM.",
} as const;

/** Mock da conversa do hero: dados reais do ITBI, sem o número da unidade. */
export const CONVERSA = {
  pergunta: "Por quanto foram vendidos os últimos apartamentos da Rua João Ramalho, 586?",
  consultas: [
    { nome: "Encontrar o prédio", tempo: "0,4 s" },
    { nome: "Vendas do prédio", tempo: "0,3 s" },
  ],
  resumo: "Prédio de 1974 em Perdizes. As quatro vendas mais recentes registradas no ITBI:",
  vendas: [
    { quando: "set/2026", valor: "R$ 1.600.000", nota: "2 vagas vendidas junto" },
    { quando: "set/2026", valor: "R$ 1.820.000", nota: "1 vaga" },
    { quando: "jan/2026", valor: "R$ 1.710.000", nota: "1 vaga" },
    { quando: "dez/2025", valor: "R$ 1.550.000", nota: "2 vagas" },
  ],
  fecho: "Valores declarados na transferência do imóvel. A vaga de garagem tem escritura própria e foi somada ao apartamento.",
};

export const PROBLEMA = {
  rotulo: "O problema",
  titulo: "O m² que circula por aí costuma estar errado.",
  itens: [
    { titulo: "Anúncio não é venda", texto: "O preço do anúncio é o que o dono pede. O que foi pago de fato só aparece no registro da Prefeitura, e quase ninguém consulta." },
    { titulo: "A área do IPTU engana", texto: "O IPTU soma parede, área comum e às vezes a vaga. Dividir o preço por essa área faz o m² parecer mais barato do que é." },
    { titulo: "A vaga vem separada", texto: "Em muitos prédios a vaga tem escritura própria. Quem não soma as duas guias subestima o valor da venda." },
  ],
};

export const COMO_FUNCIONA = {
  rotulo: "Como funciona",
  titulo: "Do registro da Prefeitura à resposta no seu assistente.",
  passos: [
    { numero: "01", titulo: "A Prefeitura registra a venda", texto: "Toda compra de imóvel em São Paulo paga ITBI, e a Prefeitura publica cada transação com data, valor e unidade." },
    { numero: "02", titulo: "Ligamos a venda ao apartamento", texto: "Cada venda é ligada ao prédio, à planta e à vaga. A área real do apartamento vem de anúncios e editais, conferidos entre si." },
    { numero: "03", titulo: "Seu assistente responde", texto: "Você pergunta em português, do seu jeito. A resposta vem com o valor, o m² e quanto dá para confiar naquele número." },
  ],
};

export const ATUALIZACAO = {
  rotulo: "Sempre recente",
  titulo: "Atualizado todo mês, assim que a Prefeitura publica.",
  texto:
    "Todo dia 8 conferimos a planilha do ITBI e trazemos as vendas novas. A Prefeitura publica cada venda com cerca de um mês de defasagem. As outras fontes têm o próprio ritmo, no quadro abaixo.",
  rotuloConferencia: "Última conferência na Prefeitura",
  rotuloData: "Vendas registradas até",
};

/**
 * Quadro "De onde vêm os dados" (seção 10, com as fontes da regra 11.25 a 11.27): o que cada fonte
 * mostra, de onde vem e de quanto em quanto tempo é atualizada. A `chave` liga a linha à contagem
 * lida do banco em `loadSiteData`; sem contagem, a linha aparece sem o número.
 */
export const FONTES = {
  rotulo: "De onde vêm os dados",
  titulo: "Nove fontes de dados. Cada uma no seu ritmo.",
  texto: "Tudo vem de dados oficiais ou públicos. As vendas cobrem os dezoito bairros desde 2021; escolas, comércio e Censo cobrem a cidade toda; as ocorrências, os arredores dos prédios da base.",
  colunas: { oQue: "O que mostra", registros: "Registros", ritmo: "Atualização" },
  itens: [
    { chave: "vendas", oQue: "Vendas dos apartamentos", fonte: "ITBI da Prefeitura", unidade: "vendas", ritmo: "Todo mês, no dia 8" },
    { chave: "ipca", oQue: "Correção pela inflação", fonte: "IPCA do Banco Central", unidade: "meses", ritmo: "Todo mês" },
    { chave: "comercios", oQue: "Comércio por perto", fonte: "CNPJ da Receita Federal", unidade: "empresas", ritmo: "Todo mês" },
    { chave: "ocorrencias", oQue: "Ocorrências por perto", fonte: "Boletins de ocorrência da SSP-SP", unidade: "ocorrências em 12 meses", ritmo: "Todo mês" },
    { chave: "editais", oQue: "Área dos apartamentos em leilão", fonte: "Editais de leilão", unidade: "editais", ritmo: "Toda semana" },
    { chave: "anuncios", oQue: "Área nos anúncios", fonte: "Anúncios de imóveis", unidade: "anúncios", ritmo: "Quando o prédio é consultado" },
    { chave: "apartamentos", oQue: "Prédios e apartamentos", fonte: "IPTU (GeoSampa)", unidade: "apartamentos", ritmo: "Todo ano" },
    { chave: "escolas", oQue: "Escolas por perto", fonte: "Censo Escolar (INEP)", unidade: "escolas", ritmo: "Todo ano" },
    { chave: "setores", oQue: "Quem mora em volta", fonte: "Censo 2022 (IBGE)", unidade: "setores censitários", ritmo: "A cada Censo" },
  ],
  /** Complemento da linha do IPTU: "em 8.256 prédios". */
  emPredios: "em",
  predios: "prédios",
} as const;

export const SELOS = {
  rotulo: "Transparência",
  titulo: "Quanto confiar em cada número.",
  texto: "Todo m² vem com um selo que diz de onde veio a área do apartamento. Você decide o peso de cada resposta.",
  itens: [
    { nome: "Confirmada", classe: "confirmada", texto: "A área vem de um documento oficial, como o edital de um leilão, ou foi revisada por nós." },
    { nome: "Calibrada", classe: "calibrada", texto: "Dois ou mais anúncios diferentes mostram a mesma área para aquela planta." },
    { nome: "Indicativa", classe: "indicativa", texto: "Um anúncio só, ou anúncios que concordam com uma margem um pouco maior." },
    { nome: "Estimada", classe: "estimada", texto: "Sem anúncio da planta: a área é estimada a partir de prédios parecidos do mesmo bairro e época." },
    { nome: "Sem dado", classe: "sem-dado", texto: "Ainda não há base para a área. O valor da venda aparece, mas o m² fica de fora." },
  ],
};

export const PERGUNTAS = {
  rotulo: "Perguntas de exemplo",
  titulo: "Pergunte como você perguntaria a um colega.",
  texto: "Pergunte pelo endereço do prédio. Copie uma pergunta e cole no seu assistente; antes, selecione o Fechou por Quanto na conversa.",
  grupos: [
    {
      quem: "Para quem vai comprar",
      perguntas: [
        "Por quanto foram vendidos os apartamentos da Rua João Ramalho, 586 nos últimos dois anos?",
        "Quais foram as vendas mais recentes no prédio da Rua Iguatemi, 150?",
      ],
    },
    {
      quem: "Para quem vai vender",
      perguntas: [
        "Por quanto foi vendido o apartamento mais caro da Rua Bela Cintra, 2302 nos últimos três anos?",
        "Quanto valia a vaga de garagem nas últimas vendas da Rua João Ramalho, 586?",
        "Quanto vale um apartamento de 133 m² na Rua Camburiu, 651? Está anunciado por R$ 2 milhões; o preço faz sentido?",
      ],
    },
    {
      quem: "Para corretores e avaliadores",
      perguntas: [
        "Quantas vendas teve o prédio da Rua Manuel Henrique Lopes, 105 em 2026, e por quanto?",
        "Qual foi a venda mais barata e a mais cara da Rua Iguatemi, 150 no último ano?",
      ],
    },
  ],
};

export const BAIRROS = {
  rotulo: "Onde funciona",
  titulo: "Dezoito bairros das zonas oeste e sul e do centro.",
  texto: "Começamos onde há mais vendas e mais dúvida sobre o preço. O número embaixo de cada bairro é quantas vendas de apartamento a Prefeitura registrou nos últimos dois anos.",
  rotuloVendas: "vendas em 24 meses",
};

export const CONECTAR = {
  rotulo: "Como conectar",
  titulo: "Três minutos, sem instalar nada.",
  passos: [
    { titulo: "Copie o endereço", texto: "É o mesmo para todos os assistentes." },
    { titulo: "Ache no seu assistente", texto: "No Claude, procure “fechou” no diretório de conectores. No ChatGPT e no Grok, cole o endereço na área de conectores ou aplicativos." },
    { titulo: "Entre com o Google", texto: "Autorize a conexão e pronto. Não pedimos cartão nem cadastro longo." },
  ],
  link: "Ver o passo a passo de cada assistente",
};

export const FAQ = {
  rotulo: "Perguntas frequentes",
  itens: [
    { p: "É grátis?", r: `Sim. Cada pessoa pode fazer até ${MCP_CHAMADAS_POR_DIA} consultas por dia e ${MCP_CHAMADAS_POR_MINUTO} por minuto, somando todos os assistentes conectados.` },
    { p: "O que é MCP e por que isso importa?", r: "MCP (Model Context Protocol) é o padrão aberto que deixa um assistente de IA consultar uma fonte de dados enquanto conversa com você. Com ele, o Claude, o ChatGPT, o Grok ou o Muse buscam as vendas no Fechou por Quanto na hora, em vez de responder de memória ou com o que acharem na internet. O Fechou por Quanto foi o primeiro serviço de preço de imóvel a funcionar assim." },
    { p: "Por que é melhor buscar informação de imóvel dentro da IA do que em sites?", r: `Nos sites, cada prédio é uma busca nova, com filtro, aba e anúncio no meio. Na IA, você pergunta do seu jeito e a conversa continua sem recomeçar. Das respostas saem relatórios próprios, com os prédios e os recortes que interessam a você, e não um modelo pronto igual para todo mundo. Com as tarefas e lembretes do próprio assistente, dá para combinar que, todo mês, quando o ITBI atualizar, ele confira se saiu venda nova num prédio e avise. E a resposta não fica presa numa tela: combina com os seus outros dados e sai pelos outros conectores do assistente, como o Gmail, para mandar um relatório por e-mail. Tudo com as vendas reais registradas no ITBI da Prefeitura, prédio a prédio, e ${MCP_CHAMADAS_POR_DIA} consultas grátis por dia.` },
    { p: "O Fechou por Quanto diz quanto vale um apartamento?", r: "Diz o preço provável, com uma faixa e o grau de confiança, a partir das vendas reais da mesma planta, do mesmo prédio ou de prédios parecidos do bairro nos últimos três anos, corrigidas pela inflação. Conta também a história do prédio e compara com o preço pedido no anúncio. É uma estimativa de mercado, não um laudo de avaliação." },
    { p: "Vocês veem quem comprou ou vendeu?", r: "Não. O Fechou por Quanto não guarda nome, CPF ou qualquer dado de compradores, vendedores ou proprietários. Da sua conta, guardamos só o e-mail do Google." },
    { p: "Com que frequência os dados mudam?", r: "As vendas entram todo mês, no dia 8. Os anúncios e editais que calibram a área são conferidos toda semana." },
    { p: "Por que o m² às vezes não aparece?", r: "Quando ainda não há base para a área real do apartamento, mostramos o valor da venda com o selo Sem dado, em vez de arriscar um m² errado." },
    { p: "Meu bairro não está na lista. E agora?", r: "Começamos por dezoito bairros. Escreva para alexandre@dablab.com.br contando qual bairro você quer ver; isso ajuda a decidir os próximos." },
  ],
};

export const RODAPE = {
  produto: "Fechou por Quanto",
  frase: "Preço real de apartamentos em São Paulo, direto no seu assistente. O primeiro com MCP.",
  links: [
    { rotulo: "Privacidade", href: "/privacidade" },
    { rotulo: "Termos", href: "/termos" },
    { rotulo: "Imprensa", href: "/imprensa" },
    { rotulo: "Código aberto no GitHub", href: "https://github.com/asiqueira1973/m2-real" },
  ],
  dablab: { rotulo: "Um produto DabLab", href: "https://dablab.com.br" },
};

/** Passo a passo de cada assistente (página /conectar), com os nomes de menu que o usuário testou. */
export const ASSISTENTES = [
  {
    id: "claude",
    nome: "Claude",
    passos: [
      "No Claude (site ou app), abra Configurações e depois Conectores.",
      "Abra o diretório de conectores e procure “fechou”. O Fechou por Quanto está no diretório oficial do Claude.",
      "Abra o Fechou por Quanto, clique em Conectar, entre com sua conta Google e clique em Permitir.",
      "Numa conversa nova, abra o menu de ferramentas e deixe o Fechou por Quanto ligado.",
      "Se não aparecer na busca, clique em Adicionar conector personalizado, escreva Fechou por Quanto no nome e cole o endereço acima na URL.",
    ],
  },
  {
    id: "chatgpt",
    nome: "ChatGPT",
    passos: [
      "No ChatGPT, abra Configurações e depois Aplicativos e conectores.",
      "Em Configurações avançadas, ligue o Modo desenvolvedor.",
      "Clique em Criar. Em nome, escreva Fechou por Quanto; em URL, cole o endereço acima; em autenticação, escolha OAuth.",
      "Confirme, entre com sua conta Google e clique em Permitir.",
      "Na conversa, clique em +, escolha Modo desenvolvedor e selecione o Fechou por Quanto.",
    ],
  },
  {
    id: "grok",
    nome: "Grok",
    passos: [
      "No Grok, abra Configurações e depois Connect Apps.",
      "Clique em Add MCP Server.",
      "Em nome, escreva Fechou por Quanto. Em URL, cole o endereço acima. Clique em conectar.",
      "Entre com sua conta Google e clique em Permitir.",
      "Na caixa de mensagem, selecione o Fechou por Quanto antes de perguntar.",
    ],
  },
] as const;

export const PAGINA_CONECTAR = {
  titulo: "Conecte o Fechou por Quanto ao seu assistente",
  texto: "O endereço é o mesmo para todos. Escolha o seu assistente e siga os passos; leva uns três minutos.",
  rotuloEndereco: "Endereço do Fechou por Quanto",
  copiar: "Copiar",
  copiado: "Copiado",
  dica: "Dica: o assistente só consulta o Fechou por Quanto quando ele está selecionado na conversa. Se a resposta vier de buscas na internet, selecione o conector e pergunte de novo.",
  teste: "Para testar, pergunte: “O que é o Fechou por Quanto e quais bairros ele cobre?”",
};

/** "Teste aqui" (8.13; regra 11.23). */
export const TESTE = {
  rotulo: "Teste aqui",
  titulo: "Veja as últimas vendas de um prédio.",
  texto: "Digite o endereço de um prédio dos bairros cobertos. Você vê as três vendas mais recentes registradas na Prefeitura. Para ver tudo e perguntar do seu jeito, conecte no seu assistente.",
  rotuloCampo: "Endereço do prédio",
  exemplo: "Ex.: Rua João Ramalho, 586",
  // Regra 11.5 (24/12/2026): fica visível embaixo do campo, porque o exemplo some quando a pessoa começa a digitar.
  dica: "Digite a rua e o número, como Rua João Ramalho, 586 ou Av. Ipiranga 200. Apartamento, bloco e CEP podem ficar de fora.",
  botao: "Ver vendas",
  buscando: "Buscando…",
  semVendas: "Nenhuma venda registrada nos últimos três anos neste prédio.",
  vagaJunto: "vaga de",
  semVaga: "sem vaga separada",
  convite: "Essas são as três vendas mais recentes. No seu assistente você vê todas, compara prédios e pergunta do seu jeito.",
  limite: "O teste no site é de um prédio por pessoa. Para consultar outros, conecte o Fechou por Quanto no seu assistente: é grátis e leva três minutos.",
  conectar: "Conectar ao meu assistente",
};

/**
 * Página de imprensa (/imprensa; pedido do usuário, 27/12/2026). Datas conferidas: a primeira chave do MCP é de
 * 22/11/2026 (m2_chaves_api) e BTG Pactual e Nubank lançaram os seus em 14/12/2026 (Valor, Exame, Tecnoblog e
 * nu-mcp.nubank.com.br). Os números da operação saem do banco (28/12/2026, 18 bairros), com o critério da página
 * inicial (loadSourceCounts): 409.753 unidades do tipo apartamento, sem vagas, e 90.825 vendas desde 2021.
 * Contato e fundador informados pelo usuário para publicação.
 */
export const IMPRENSA = {
  rotulo: "Imprensa",
  titulo: ["Por quanto os apartamentos de São Paulo foram vendidos.", "Dentro do seu assistente de inteligência artificial."],
  texto:
    "O Fechou por Quanto mostra o valor de venda registrado de cada apartamento em 18 bairros de São Paulo, a partir do ITBI da Prefeitura, atualizado todo dia 8. Funciona dentro do ChatGPT, do Claude, do Grok, do Muse e de qualquer assistente compatível com MCP: a pessoa pergunta em português e recebe as vendas reais do prédio. É para quem está comprando, para quem investe e para corretores.",
  secoes: [
    {
      titulo: "No ar antes de BTG Pactual e Nubank",
      paragrafos: [
        "O Fechou por Quanto está no ar via MCP desde 22 de novembro de 2026, três semanas antes de BTG Pactual e Nubank lançarem os seus, em 14 de dezembro. No Claude, está no diretório oficial de conectores.",
      ],
    },
    {
      titulo: "A tecnologia",
      paragrafos: [
        "Não é uma planilha. É um banco de dados com rotinas próprias que leem, conferem e cruzam dez fontes públicas: ITBI, IPTU, anúncios, editais de leilão, IPCA, Censo, INEP, Receita Federal, SSP-SP e o tombamento da Prefeitura. São 34 tabelas, 51 funções, 410 mil apartamentos mapeados e 91 mil vendas desde 2021.",
        "Cada m² vem com um selo de confiança da área privativa (Confirmada, Calibrada, Indicativa ou Estimada), conforme a fonte. A plataforma foi construída com engenharia de software e inteligência artificial: cada regra tem teste automático antes de ir ao ar e o banco evolui por migrações versionadas. O código é aberto, com licença MIT.",
      ],
    },
    {
      titulo: "A paixão por arquitetura",
      paragrafos: [
        "Os dados cobrem todos os prédios, mas o Fechou por Quanto tem um carinho especial pelos clássicos e pela arquitetura do século passado. O fundador, Alexandre Siqueira, conhece os prédios, fotografa cada um e vai atrás da história deles. Em volta dos dados há curadoria: padarias tradicionais, livrarias e, em breve, mais lugares.",
      ],
    },
    {
      titulo: "Para jornalistas",
      paragrafos: [
        "Os números são novos todo dia 8, quando a Prefeitura publica o ITBI, e o método está explicado no próprio assistente. Os valores são os declarados na transferência do imóvel; a estimativa de preço não é laudo de avaliação.",
        "O plano gratuito basta para reportagens: conecte o Fechou por Quanto ao seu assistente e pergunte. Ao usar os dados, cite “segundo o Fechou por Quanto”.",
      ],
    },
  ],
  contato: {
    rotulo: "Contato",
    nome: "Alexandre Siqueira, fundador",
    email: "alexandre@dablab.com.br",
    telefone: { rotulo: "+55 21 97214-4606", href: "tel:+5521972144606" },
  },
  conectar: "Conectar ao meu assistente",
} as const;
