/**
 * Texto da página da oferta da Vitrine IA (épico 8.30; regra 11.31), todo num lugar só para revisar.
 * Decisões do usuário (21/12/2026): nome "Vitrine IA"; vale para corretor autônomo e imobiliária; o pacote é o MCP com a
 * marca de quem anuncia e a gestão do cadastro pela IA e por um painel, sem API; as vendas reais podem ser desligadas;
 * sempre que falar em IA, citar pelo menos "ChatGPT, Claude, Muse ou qualquer IA". Preços e limites vêm de regras.ts.
 * As vendas da conversa de exemplo são reais (ITBI, Rua João Ramalho, 586, Perdizes, as mesmas do site); o anúncio e o
 * pedido do corretor são ilustrativos e não trazem número inventado sobre o prédio.
 */

/** Como a página sempre se refere às IAs (decisão do usuário, 21/12/2026). */
export const IAS = "ChatGPT, Claude, Muse ou qualquer IA";

export const VITRINE_HERO = {
  rotulo: "Vitrine IA · para corretores e imobiliárias",
  titulo: ["Seus imóveis no ChatGPT, Claude, Muse ou qualquer IA.", "Com o preço real de cada prédio."],
  texto:
    `A Vitrine IA dá à sua imobiliária, ou a você, corretor, um MCP com o seu nome: o endereço que o cliente conecta no ${IAS} para perguntar dos seus imóveis do jeito dele, a qualquer hora. Cada resposta traz o que nenhum portal mostra: as vendas registradas na Prefeitura no mesmo prédio.`,
  acao: "Quero a minha Vitrine IA",
  acaoSec: "Ver como funciona",
  selo: `Selo para o seu site e o seu Instagram: "Consulte no ${IAS}".`,
};

/** Conversa de exemplo do cliente (vendas reais; o anúncio é o do corretor, sem preço inventado). */
export const VITRINE_CONVERSA_CLIENTE = {
  topo: ["Assistente do seu cliente", "Exemplo ilustrativo"],
  pergunta: "Vi que a Sua Imobiliária tem um apartamento na Rua João Ramalho, 586. Está num preço justo para o prédio?",
  consulta: "Consultando Vitrine IA · Sua Imobiliária",
  passos: ["Imóveis à venda", "Vendas registradas no prédio"],
  anuncio: "Na vitrine da Sua Imobiliária há 1 apartamento à venda neste prédio, com os quartos, a área, as fotos e o preço que ela cadastrou. Para comparar, as vendas mais recentes registradas na Prefeitura no mesmo prédio:",
  vendas: [
    { quando: "set/2026", valor: "R$ 1.600.000", nota: "2 vagas vendidas junto" },
    { quando: "set/2026", valor: "R$ 1.820.000", nota: "1 vaga" },
    { quando: "jan/2026", valor: "R$ 1.710.000", nota: "1 vaga" },
  ],
  fecho: "Quer agendar uma visita? Posso enviar o seu pedido para a imobiliária agora.",
};

/** Conversa de exemplo do corretor mantendo o cadastro pela IA (ilustrativa). */
export const VITRINE_CONVERSA_CORRETOR = {
  topo: ["Seu assistente", "Exemplo ilustrativo"],
  pedido: "Baixa o preço do apartamento da Rua João Ramalho para R$ 1.690.000 e marca como vendido o da Rua Monte Alegre.",
  consulta: "Consultando Vitrine IA · gestão",
  resposta: "Confira antes de gravar:",
  mudancas: [
    { imovel: "Rua João Ramalho, 586", mudanca: "preço passa para R$ 1.690.000" },
    { imovel: "Rua Monte Alegre", mudanca: "sai da vitrine como vendido" },
  ],
  botao: "Confirmar",
};

export const VITRINE_PACOTE = {
  rotulo: "O que vem na Vitrine IA",
  titulo: "Um MCP com o seu nome. E o cadastro, você mantém conversando.",
  itens: [
    { titulo: "O MCP com a sua marca", texto: `Um endereço só seu, com o seu nome e o seu CRECI, para o cliente conectar no ${IAS}. Ele busca imóveis por bairro, quartos e preço, vê a ficha completa e pede visita, que chega no seu e-mail ou WhatsApp.` },
    { titulo: `Gestão pelo ${IAS}`, texto: `Cadastre um imóvel, mude o preço, marque como vendido ou pause, pedindo ao ${IAS}. Antes de gravar, aparece a prévia para você confirmar.` },
    { titulo: "Um painel com cara de site", texto: "Para quando você preferir a tela: lista de imóveis, cadastro e edição, importação de planilha, pedidos de visita, os números do mês e o passo a passo para o cliente conectar." },
  ],
};

export const VITRINE_GESTAO = {
  rotulo: "Para quem anuncia",
  titulo: ["O cadastro mais fácil do mercado.", "Você fala, a vitrine muda."],
  texto: `Nada de formulário com quarenta campos. Conte ao ${IAS} o que mudou e a Vitrine IA mostra a prévia antes de gravar. A imobiliária pode ainda puxar o catálogo do sistema que já usa, todo dia, sem digitar nada.`,
};

export const VITRINE_PRECO_REAL = {
  rotulo: "O diferencial",
  titulo: ["Os portais mostram o preço pedido.", "A sua vitrine mostra o que o prédio vendeu."],
  texto:
    "Quando o imóvel está num dos 16 bairros que o Fechou por Quanto cobre, a resposta vem com as vendas registradas no ITBI no mesmo prédio, o preço provável e o que há em volta: escolas, mercados, farmácias. É o argumento que o cliente procura antes de visitar.",
  itens: [
    "Vendas reais ligadas por padrão. Você desliga em qualquer imóvel, a qualquer hora",
    "Desligadas, o imóvel mostra só a sua ficha; escolas e comércio em volta continuam",
    "Imóveis de outros bairros, casas e aluguel entram normalmente, sem as vendas reais",
  ],
};

export const VITRINE_PLANOS = {
  rotulo: "Planos",
  titulo: "Dois planos. Sem fidelidade.",
  corretor: {
    nome: "Corretor",
    para: "Para o corretor autônomo",
    itens: ["MCP com o seu nome e o seu CRECI", `Gestão pelo ${IAS}`, "Painel e importação de planilha", "Pedidos de visita no e-mail ou no WhatsApp"],
  },
  imobiliaria: {
    nome: "Imobiliária",
    para: "Para a imobiliária e a equipe",
    itens: ["Tudo do plano Corretor", "Catálogo puxado do sistema da imobiliária todo dia", "Acesso para a equipe", "Números do mês por imóvel"],
  },
  porMes: "por mês",
  nota: "No cartão de crédito, renova sozinho todo mês e você cancela quando quiser. A cobrança só começa quando a sua vitrine estiver no ar.",
};

export const VITRINE_FORM = {
  rotulo: "Em lançamento",
  titulo: "Quero a minha Vitrine IA.",
  texto: "Estamos abrindo as primeiras vitrines. Deixe o seu contato que montamos a sua com os seus imóveis e te mostramos funcionando antes de cobrar qualquer coisa.",
  campos: {
    perfil: "Você é",
    perfis: { corretor: "Corretor autônomo", imobiliaria: "Imobiliária" },
    nome: "Seu nome",
    empresaOuCreci: "Imobiliária ou CRECI",
    cidade: "Cidade",
    email: "E-mail",
    whatsapp: "WhatsApp (opcional)",
    quantidade: "Quantos imóveis você anuncia",
    quantidades: { ate_30: "Até 30", "31_a_100": "De 31 a 100", "101_a_500": "De 101 a 500", mais_de_500: "Mais de 500" },
    origem: "Onde estão os seus imóveis hoje",
    origens: { sistema: "No sistema da imobiliária (CRM)", planilha: "Numa planilha", portal: "Só nos portais", nenhum: "Ainda não organizei" },
    mensagem: "Quer contar algo? (opcional)",
  },
  enviar: "Enviar",
  enviando: "Enviando...",
  sucesso: "Recebido. Entramos em contato pelo e-mail que você deixou para combinar os próximos passos.",
  privacidade: "Usamos o seu contato só para falar da Vitrine IA.",
};

export const VITRINE_FAQ = [
  { pergunta: "O que é MCP?", resposta: `É o padrão que liga um assistente de IA a dados de verdade. Com o endereço do MCP, o ${IAS} passa a consultar os seus imóveis e responde com eles, em vez de inventar ou mandar o cliente procurar.` },
  { pergunta: "Preciso entender de tecnologia?", resposta: `Não. Montamos a vitrine, e o cadastro você mantém conversando com o ${IAS}, ou pelo painel. Para o cliente, mandamos um passo a passo de três minutos para conectar.` },
  { pergunta: "O meu cliente paga alguma coisa?", resposta: `Não paga nada à Vitrine IA. Ele usa o ${IAS} que já tem.` },
  { pergunta: "E se o prédio vendeu abaixo do que estou pedindo?", resposta: "Você decide: as vendas reais vêm ligadas, mas dá para desligar em qualquer imóvel. Desligadas, o imóvel aparece só com a sua ficha." },
  { pergunta: "Funciona fora dos 16 bairros?", resposta: "Sim. Qualquer imóvel entra na vitrine. As vendas registradas no prédio aparecem só nos bairros que o Fechou por Quanto cobre; nos outros, o imóvel mostra a sua ficha." },
  { pergunta: "Quando começa a cobrança?", resposta: "Só quando a sua vitrine estiver no ar, conferida por você. Até lá, não há cobrança nem cadastro de cartão." },
];
