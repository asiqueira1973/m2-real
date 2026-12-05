---
name: posts-fechou-por-quanto
description: Cria posts de feed e stories do Instagram do Fechou por Quanto (@fechouporquanto) no padrão visual do perfil — fundo off-white, cabeçalho "Fechou por Quanto · fechouporquanto.com.br", manchete preta que continua em cinza, foto de São Paulo embaixo com card do assistente ou celular com print. Use sempre que o Alexandre pedir post, stories, card, carrossel ou peça de divulgação do Fechou por Quanto, mesmo sem citar a skill.
---

# Posts e stories do Fechou por Quanto

O perfil @fechouporquanto tem uma cara editorial de reportagem, igual ao site: papel off-white, tinta quase preta, nenhum gradiente. Toda peça nova segue esse padrão para o grid continuar coerente. Referência pronta (feed + stories): https://claude.ai/artifact/TzJaWCoA6D47igzaMvxD6F — copie as artboards de lá em vez de começar do zero.

## Onde fazer

Canvas do tipo Design (Artifact, `intent: "design"`), uma artboard por formato no mesmo canvas. Ele exporta PNG. Se o pedido for "post e stories", faça os dois.

| Peça | Tamanho | Margem lateral | Observação |
|---|---|---|---|
| Feed (padrão) | 1080×1350 | 64 px | Cabeçalho em top 56 |
| Stories | 1080×1920 | 72 px | Cabeçalho em top 250; nada abaixo de 1580 (campo de resposta) |
| Capa de carrossel / "Como usar" | 1080×1350 | 64 px | Versão escura (abaixo) |

## Identidade (tokens do site, `apps/web/src/features/site/site.module.css`)

- Fundo `#fdfcfc`; texto `#0a0a0a`; texto secundário `rgba(10,10,10,.6)` a `.72`; linhas `rgba(10,10,10,.12)`.
- Cinza da segunda parte da manchete: `#8A8A8A` (tweak `accent`, opções `#8A8A8A`, `#0A0A0A`, `#0071E3`).
- Fontes (Google Fonts): **Geist** 700 nos títulos e no nome do produto; **Inter** 400–600 no resto.
- Avatar/destaques do perfil: círculo preto com "Fechou / por Quanto" em branco. Ícone do site: "F" branco em quadrado preto com traço laranja `#ff4704` — o laranja só aparece no ícone, nunca na arte.

## Estrutura da peça (feed; no stories, escale ~1,15×)

1. **Cabeçalho**: "Fechou por Quanto" (Geist 700, 28 px) à esquerda, "fechouporquanto.com.br" (Inter 22 px, cinza) à direita, linha de 2 px embaixo.
2. **Rótulo** em caixa alta: Inter 500, 19 px, `letter-spacing: .09em`, cinza. Ex.: "PARA QUEM VAI COMPRAR", "EXEMPLO DE PESQUISA · PARA CORRETORES", "VENDAS REGISTRADAS NA PREFEITURA DE SÃO PAULO".
3. **Manchete**: Geist 700, 72–76 px, `letter-spacing: -0.04em`, `line-height: 1.02`. Primeira frase em preto, a segunda (o contraponto) em cinza na mesma `<h1>` com `<span>`.
4. **Apoio**: Inter 27 px, `line-height: 1.42`, 70% de opacidade, no máximo 3 linhas no feed e 4 no stories.
5. **Foto** embaixo, largura cheia dentro das margens, sem bordas arredondadas, de ~top 760 até ~64 px do pé.
6. **Por cima da foto**, à direita, um destes:
   - **Card branco do assistente** (padrão do perfil): rótulo "SEU ASSISTENTE" / "EXEMPLO REAL · ITBI", a pergunta, "Consultando Fechou por Quanto", endereço + bairro + ano do prédio e a tabela mês/valor, com nota em letra pequena ("Valores declarados na transferência, com a vaga somada ao apartamento" quando for o caso).
   - **Celular com print** quando houver print real de app: moldura preta, `padding: 8px`, `border-radius: 42px`, sombra `0 24px 60px rgba(0,0,0,.35)`, sem rotação, saindo um pouco acima da foto. Suba o print como asset; nunca redesenhe a tela de outro app.

**Variante "Bairros novos" / números**: sem foto; manchete grande, duas colunas separadas por linha fina com o número em Geist 56 px e a legenda pequena embaixo, rodapé com o domínio e "16 bairros de São Paulo".

**Variante escura ("Como usar", carrossel)**: fundo `#0a0a0a`, texto branco, segunda parte da manchete em `rgba(255,255,255,.55)`, mesmo cabeçalho em branco, indicador "1/4" no canto inferior direito.

## Fotos

- Primeiro, as fotos do próprio site em `apps/web/public/site/` (`avenida`, `por-do-sol`, `rua`, `skyline`, `varandas`, .webp). Converta para JPG com Pillow e suba como asset do canvas.
- Foto nova: Higgsfield `gpt_image_2_6`, `quality: "high"`, `resolution: "2k"`, `aspect_ratio: "16:9"` (o recorte é horizontal). Estilo: fotografia documental, filme 35 mm, luz de começo de manhã ou fim de tarde, prédios residenciais de São Paulo (Perdizes, Pinheiros, Jardins...), pessoas reais e espontâneas. Sempre: "no text, no logos, no brand marks, no phone screen visible". O host `d8j0ntlcm91z4.cloudfront.net` está liberado no ambiente; o download pode pedir aprovação.

## Texto

- Fala com um público por vez (quem vai comprar, quem vai vender, quem investe, corretores) e diz isso no rótulo.
- Manchete curta e afirmativa + contraponto em cinza. Exemplos aprovados: "O anúncio diz quanto o dono pede. / A Prefeitura sabe quanto foi pago."; "Por quanto o apartamento foi vendido. / De verdade."; "Pergunte ao Muse por quanto fechou. / Ele consulta o Fechou por Quanto."
- Nome sempre "Fechou por Quanto" (nunca m2-real). "ITBI" e "Prefeitura" dão a credibilidade; diga "valor de venda registrado", não "avaliação".
- **Números só reais**: endereço, vendas, m² e bairros saem do MCP do Fechou por Quanto (`buscar_predio` → `vendas_predio` / `m2_bairro`) ou de um print que o Alexandre mandou. Nunca invente valor, data ou contagem. Cobertura atual: 16 bairros.
- Nada de emoji, hashtag, ou frase de marketing/IA ("muda o jogo", "revolucionário"). Escreva "inteligência artificial" por extenso quando couber.

## Entrega

Publique o canvas e diga em uma ou duas linhas o que fez e o texto usado. Ofereça trocar a foto ou o texto, não os dois de uma vez.
