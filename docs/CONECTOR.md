# Fechou por Quanto: conector MCP

O Fechou por Quanto mostra por quanto os apartamentos foram realmente vendidos em 18 bairros de São Paulo, prédio a prédio, a partir do ITBI da Prefeitura. O m² é calculado sobre a área privativa, e cada valor vem com um selo que diz de onde veio essa área.

## Endereço

```
https://fechouporquanto.com.br/mcp
```

## Como conectar

1. No Claude, abra **Configurações → Conectores → Adicionar conector personalizado**.
2. Cole o endereço acima e confirme.
3. O Claude abre o login: entre com qualquer conta Google e clique em **Permitir**.
4. Numa conversa nova, deixe o Fechou por Quanto ativo e faça uma das perguntas abaixo.

O passo a passo do Claude, do ChatGPT e de outros assistentes está em [fechouporquanto.com.br/conectar](https://fechouporquanto.com.br/conectar).

## Ferramentas

Todas só leem a base do Fechou por Quanto. Nenhuma grava dados nem acessa outros serviços.

| Ferramenta | Título | O que faz |
|---|---|---|
| `sobre` | Sobre o Fechou por Quanto | O que é o serviço, bairros, fontes, método, selos e cobertura atual |
| `buscar_predio` | Buscar prédio | Acha até 5 prédios pelo endereço e devolve o `predio_id` |
| `ficha_predio` | Ficha do prédio | Plantas, áreas e selos de um prédio |
| `vendas_predio` | Vendas do prédio | Vendas reais (ITBI) do prédio, com m² privativo, selo e mediana |
| `m2_bairro` | m² do bairro | Mediana, p25 e p75 do m² privativo do bairro |
| `comparaveis` | Vendas comparáveis | Vendas parecidas no bairro (área ±20%, década ±1) |
| `avaliar_apartamento` | Avaliar apartamento | Preço provável de um apartamento, com faixa, confiança, comparação com o preço pedido, liquidez, a história do prédio e um resumo para WhatsApp (estimativa de mercado, não laudo) |

## Perguntas de exemplo

- "O que é o Fechou por Quanto e quais bairros ele cobre?" → `sobre`
- "Por quanto foram vendidos os apartamentos da Rua João Ramalho, 586 nos últimos dois anos?" → `buscar_predio`, depois `vendas_predio`
- "Quanto valia a vaga de garagem nas últimas vendas da Rua João Ramalho, 586?" → `vendas_predio` (campo `valor_vagas`)
- "Quais foram as vendas mais recentes no prédio da Rua Iguatemi, 150?" → `vendas_predio`
- "Quais plantas tem o prédio da Rua Caiubi, 324, e qual a área privativa de cada uma?" → `ficha_predio`
- "Qual o m² mediano dos apartamentos vendidos em Campo Belo nos últimos dois anos?" → `m2_bairro`
- "Quais vendas parecidas com o prédio da Rua Caiubi, 324 aconteceram em Perdizes?" → `buscar_predio`, depois `comparaveis`
- "Quanto vale um apartamento de 133 m² na Rua Camburiu, 651? Está anunciado por R$ 2 milhões." → `buscar_predio`, depois `avaliar_apartamento`

## Bairros cobertos

Perdizes, Pompeia, Pinheiros, Vila Madalena, Alto de Pinheiros, Alto da Lapa, Higienópolis, Jardins, Cerqueira César, Itaim Bibi, Moema, Vila Nova Conceição, Brooklin, Campo Belo, República (com Vila Buarque), Santa Cecília (com Campos Elíseos), Vila Mariana (com Chácara Klabin) e Paraíso. Endereço fora desses bairros recebe uma mensagem dizendo que não está na base.

## Limites de uso

Por conta, somando todos os assistentes conectados: até 30 consultas por minuto e 60 por dia (janela móvel de 24 h). Só a chamada de ferramenta conta; conectar o assistente não gasta o limite. Acima disso, a resposta é 429 com o tempo de espera.

## Dados

- As vendas vêm do ITBI e do IPTU, bases públicas da Prefeitura de São Paulo. Cada venda traz data, unidade (complemento do endereço), valor declarado e m².
- Nenhuma resposta traz nome, CPF ou contato de compradores, vendedores ou proprietários.
- Os valores são os declarados no ITBI e não são avaliação imobiliária.

Política de privacidade: [fechouporquanto.com.br/privacidade](https://fechouporquanto.com.br/privacidade). Termos de uso: [fechouporquanto.com.br/termos](https://fechouporquanto.com.br/termos). Contato: alexandre@dablab.com.br.
