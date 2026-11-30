# Publicação do MCP no diretório de conectores do Claude (30/11/2026)

Aprovado pelo usuário em 30/11/2026. Envio pelo portal `claude.ai/directory/manage` → Submit new → MCP connector. Na etapa 2 (Content), o portal apontou as 6 ferramentas sem `annotations.title`.

## O que muda
1. **`handler.ts`:** num lugar só, cada ferramenta recebe título legível (`TITULOS`, em `ferramentas.ts`) em `title` e em `annotations.title`, mais `readOnlyHint: true`, `destructiveHint: false` e `openWorldHint: false`. Todas só leem a base do Fechou por Quanto.
2. **`ferramentas.ts`:** `describe()` nos campos que não tinham (`predio_id` de vendas e comparáveis, `bairro`, `meses` e `limite` de comparáveis).
3. **Textos sem ordens ao modelo:** instruções do servidor (`sobre.ts`), descrição de `sobre`, `semVendas`, a mensagem de comparáveis sem área (agora `MENSAGENS_MCP.semAreaPrivativa`) e o conteúdo de `sobre` ("comece por aqui", "Evite repetir consultas", "sempre vêm") passam a descrever o estado.
4. **Regra 11.22:** `MCP_CHAMADAS_POR_MINUTO` de 10 para 30 (decisão do usuário, opção b): o revisor entra com uma conta Google qualquer e um teste rápido das 6 ferramentas podia cair no limite por minuto. O limite diário continua 60.
5. **`/privacidade`:** diz que as consultas passam pelo assistente escolhido (Claude, da Anthropic; ChatGPT, da OpenAI).
6. **`docs/CONECTOR.md`:** documentação pública para o revisor (endereço, como conectar, ferramentas, perguntas de exemplo, limites, dados). README atualizado: `m2_bairro` e `comparaveis` já respondem (conferido em produção em 30/11).

## Testes (commit antes do código)
- `handler.test.ts`: `tools/list` com as 6 ferramentas, título diferente do nome, as 3 dicas, todo campo descrito e sem `anyOf`/`oneOf`/`nullable`.
- `diretorio.test.ts`: nenhuma ordem ao modelo nas instruções, descrições, mensagens fixas e conteúdo de `sobre`; o banco simulado devolve CPF, nomes, e-mail e telefone a mais, e nenhuma resposta (`buscar_predio`, `ficha_predio`, `vendas_predio`, `comparaveis`) os traz.
- `sobre.test.ts` e `oauth.test.ts`: limite de 30 por minuto.

## Pendente com o usuário
- Deploy, desconectar e reconectar o conector, e voltar à etapa Content do portal.
- Etapas Data handling, Test & launch e Compliance: as respostas são do usuário. As vendas saem com o complemento da unidade (endereço, unidade e valor, sem nome).
