# Fechou por Quanto: base de preço real por prédio e planta (18 bairros de São Paulo)

| Campo | Valor |
|---|---|
| Versão | 1.14 (Vila Mariana e Paraíso, épico 8.32; relatório do imóvel para o cliente, teaser do Premium, épico 8.26; República e Santa Cecília, épico 8.19) |
| Responsável de produto | Alexandre Siqueira |
| Status | pronto para revisão |
| Data | 21/11/2026 |
| Nome do produto | **Fechou por Quanto** (nome definitivo; domínio principal `fechouporquanto.com.br`; ver assunção A1) |

## Como usar este documento

Este é o documento de referência do Fechou por Quanto. É o que o Claude Code lê para implementar o sistema. Ele define o que o sistema faz, como os dados são modelados, quais regras de negócio valem e quando cada parte está pronta.

**Antes de gerar código, revise a seção 24 (Assunções declaradas).** Uma assunção não revisada vira verdade no minuto em que o agente começa a programar. Os itens da seção 25 (Perguntas abertas) não podem ser assumidos: o agente pergunta.

As seções são numeradas e a numeração é estável. O prompt de implementação, os planos em `plans/` e as conversas futuras citam itens como "regra 11.4" ou "épico 8.3".

---

## 0. Princípios não-negociáveis

1. **Preço vem de registro, área vem de calibração.** O preço sai do ITBI e nunca é inventado nem ajustado. A área privativa sai de fontes cruzadas e sempre traz o selo que diz de onde veio (regra 11.9). Nenhum m² é exibido sem o selo da área usada.
2. **Automação primeiro; revisão humana só como exceção.** Nenhuma etapa do pipeline depende de alguém digitar dados. O painel serve para conferir e corrigir casos que o próprio pipeline marcou. Se o processo exige uma pessoa para funcionar no caso comum, está errado.
3. **Prédio antigo é o foco.** Quando houver dúvida de prioridade (o que calibrar primeiro, qual heurística privilegiar), vale o que funciona melhor para prédios com mais de 20 anos e poucas plantas.
4. **Coletar o mínimo.** De anúncios, páginas e editais de terceiros só se guardam os campos das tabelas `anuncios` e `editais_leilao` e o link. Texto, PDFs, fotos, contatos e nomes de pessoas (corretores, proprietários, devedores) não são guardados.
5. **Rastreável de ponta a ponta.** Todo número exibido no painel ou devolvido pelo MCP pode ser levado até a linha de origem: guia do ITBI, registro do IPTU ou anúncio, com a execução que o carregou.

---

## 1. Visão e problema

O Fechou por Quanto é uma base de dados de preço real de apartamentos, organizada por **prédio e planta**, para 18 bairros de São Paulo: Perdizes, Pinheiros, Pompeia, Vila Madalena, Alto de Pinheiros, Alto da Lapa, Higienópolis, Jardins, Cerqueira César e Itaim Bibi (zona oeste e centro expandido, desde o MVP) e Moema, Vila Nova Conceição, Brooklin e Campo Belo (zona sul, desde o épico 8.14) e República e Santa Cecília (centro, desde o épico 8.19) e Vila Mariana e Paraíso (zona sul, desde o épico 8.32). Ela é consultada por agentes de IA via MCP e conferida num painel web interno.

**O problema.** O preço de venda é público: a prefeitura publica todo mês as guias de ITBI. Esse número sozinho, porém, não serve para comparar imóveis, por três motivos:
- a área da guia é a área construída do IPTU, que inclui áreas comuns e às vezes as vagas (de 1,4 a 1,9 vez a área privativa, nos casos testados);
- a vaga com matrícula própria é vendida numa guia separada;
- cerca de 40% das guias da cidade vêm sem bairro.

O m² ingênuo sai até 30% errado. O que vale dinheiro é a base que converte cada venda em **m² privativo comparável**: prédio, planta, área privativa e vagas.

**Para quem.** No MVP, para o próprio responsável de produto (validação da tese) e para agentes de IA que ele conecta via MCP. Depois, para corretores, investidores e avaliadores (roadmap, seção 28).

**Anti-escopo (o que o Fechou por Quanto não é):**
- não é portal de anúncios nem buscador de imóveis à venda **nas próprias respostas** (as respostas do Fechou por Quanto não trazem anúncio). A Vitrine IA (8.30; regra 11.31), outra linha de produto para corretores e imobiliárias, está estacionada desde 22/12/2026;
- não emite laudo de avaliação (NBR 14653): a estimativa de valor de um apartamento (`avaliar_apartamento`, regra 11.25) é uma análise comparativa com as vendas registradas, com faixa e grau de confiança (a restrição anterior, "não emite valor de um imóvel específico", saiu a pedido do usuário em 11/12/2026);
- não é ferramenta para o público final no MVP: não tem cadastro aberto nem cobrança;
- não cobre a cidade inteira nem casas, lojas ou salas no MVP, só apartamentos residenciais nos 18 bairros.

---

## 2. Personas e cenários de uso

| Persona | Contexto | Momento mais difícil |
|---|---|---|
| Responsável de produto (admin) | Abre o painel algumas vezes por semana para ver a cobertura e resolver a fila de revisão | Um prédio com plantas diferentes e anúncios contraditórios. O painel precisa mostrar as evidências lado a lado para decidir em menos de 1 minuto |
| Agente de IA (cliente MCP) | Recebe uma pergunta do tipo "quanto vale o m² no prédio da Rua Caiubi, 324?" e chama as ferramentas | Endereço digitado de forma diferente do cadastro, ou prédio sem nenhuma venda recente. O MCP precisa achar o prédio e dizer com honestidade o que não sabe |

---

## 3. Escopo do MVP

### Dentro

| # | Item |
|---|---|
| D1 | Ingestão do ITBI da cidade de São Paulo (planilhas anuais/mensais), de 2021 até o mês mais recente publicado, filtrada para os 18 bairros |
| D2 | Ingestão da base do IPTU (GeoSampa, emissão geral mais recente) filtrada para os 18 bairros |
| D3 | Montagem automática de prédios, unidades e plantas a partir do IPTU |
| D4 | Atribuição de bairro às guias, com inferência por CEP e por quadra |
| D5 | Consolidação de vendas (apartamento + vagas vendidas em guias separadas) |
| D6 | Coleta de páginas públicas de condomínio e de anúncios (Lopes, QuintoAndar, Loft) via Firecrawl, só com os campos mínimos |
| D7 | Calibração automática da área privativa por planta, com selo de confiança |
| D8 | Fatores de referência por bairro, década e tipo de vaga, para estimar prédios sem anúncio |
| D9 | Detecção de casos para revisão (fator incoerente, anúncio ambíguo, venda fora da curva) |
| D10 | Servidor MCP somente leitura com 5 ferramentas (seção 13.2) |
| D11 | Painel web de conferência para um perfil admin (seção 10) |
| D12 | Indicador de cobertura por bairro: % das vendas com área "calibrada" ou "confirmada" |
| D13 | Coleta de editais de leilão (páginas e PDFs de edital, laudo e matrícula) dos 18 bairros, extraindo só área privativa, área total, vagas, matrícula, unidade e valor de avaliação, como gabarito oficial gratuito da área (épico 8.5.1) |
| D14 | Entorno do prédio pelo Censo 2022 (IBGE): moradores, domicílios, parte de apartamentos e faixas de idade dos setores censitários num raio de 500 m, com a cidade para comparar (épico 8.22, regra 11.26). Renda fica fora: não vem nos agregados por setor |
| D15 | Escolas e comércio perto do prédio: escolas de educação básica a até 1 km pelo Censo Escolar do INEP (públicas e particulares, as 5 mais próximas com nome, rede, etapas e distância) e mercados, padarias, farmácias, restaurantes e bares e academias com empresa ativa na Receita Federal a até 300 m (mercados a até 500 m, decisão do usuário de 21/12/2026), pelo CNPJ, com o nome fantasia dos 3 mais próximos de cada grupo (sem MEI e firma de uma pessoa só), atualizado todo mês (épico 8.23, regra 11.27; nomes e raio de 300 m no 8.25); papelarias, bancas de jornal, açougues, pet shops, veterinários, lavanderias, salões de beleza, chaveiros, clínicas, laboratórios, postos de combustível e agências bancárias a até 300 m entraram no 8.31 (decisão do usuário, 25/12/2026; hospital entrou e saiu no mesmo dia) |
| D16 | Ocorrências registradas perto do prédio: roubos, furtos, roubos e furtos de veículo e de celular dos boletins da SSP-SP a até 500 m nos últimos 12 meses publicados, com a mediana dos prédios do mesmo bairro para comparar, atualizado todo mês (épico 8.24, regra 11.28). Só número, período e fonte: nenhum adjetivo, nota ou ranking |

### Fora

| Item | Destino | Motivo / dependência |
|---|---|---|
| Dados do cartório (ONR, matrícula online) | Adiado (28.2) | Tem custo por consulta; decisão de orçamento pendente (pergunta P1) |
| Modelo estatístico (regressão) do fator | Adiado para v2 (28.3) | O MVP usa mediana por grupo (regra 11.10); o modelo precisa de massa de prédios calibrados primeiro |
| Outras cidades e bairros | Adiado (28.4) | Primeiro validar cobertura ≥ 70% nos 18 bairros |
| Venda/cobrança do MCP | Adiado (28.5) | Depende da validação da tese. O acesso externo gratuito, com cadastro e limites, entrou no 8.10 |
| Casas, lojas, salas comerciais, terrenos | Descartado no MVP | Foco em apartamento residencial; as guias ficam armazenadas, mas não são analisadas |
| Confirmação por moradores/síndicos | Descartado | Não é automatizável (princípio 2) |
| Raspagem ampla de portais (ZAP, VivaReal, OLX) | Descartado | Risco jurídico e de bloqueio; o MVP usa coleta mínima por endereço (seção 20) |
| Guardar o PDF do edital ou da matrícula | Descartado | Os documentos trazem nomes e dados pessoais de proprietários e devedores; só os campos extraídos ficam (seção 20) |

---

## 4. Arquitetura

### 4.1 Visão geral

```
GitHub Actions (cron)                        Supabase (Postgres + Auth + Storage)
┌─────────────────────────────┐              ┌──────────────────────────────────┐
│ packages/ingestao (Node/TS) │── service ──▶│ tabelas da seção 7               │
│  itbi · iptu · anuncios ·   │    role      │ funções e triggers (seção 7.4)   │
│  calibracao · cobertura     │              │ Storage: arquivos brutos          │
└─────────────────────────────┘              └───────────────▲──────────────────┘
           │ Firecrawl API (busca + markdown) + Claude API   │
           ▼                                                  │
   lopes / quintoandar / loft · sites de leilão               │
           │ PDFs de edital/laudo/matrícula                   │
           ▼                                                  │
   Claude API (leitura do PDF, só em memória)                 │
                                                              │
Vercel ┌──────────────────────────────────────────────────────┴─┐
       │ apps/web (Next.js)                                      │
       │  /(painel)  painel de conferência (Supabase Auth)       │
       │  /api/mcp   servidor MCP (mcp-handler) + chave de API   │
       └─────────────────────────────────────────────────────────┘
```

### 4.2 Stack e decisões

| Decisão | Escolha | Por quê | Alternativa descartada |
|---|---|---|---|
| Linguagem | TypeScript em tudo (ingestão, painel, MCP) | Decisão do usuário: uma linguagem só | Python para ETL (mais natural para dados, mas duas linguagens) |
| Runtime da ingestão | Node.js 20+ executado com `tsx`, em **GitHub Actions** agendado | Arquivos de 50–300 MB e processamento de minutos; Actions não tem o limite de tempo das funções serverless | Vercel Functions ou Supabase Edge Functions (limites de tempo e memória) |
| Leitura de XLSX | `exceljs` no modo streaming (`stream.xlsx.WorkbookReader`) | A planilha do ITBI tem ~230 mil linhas e ~47 MB; ler tudo em memória é arriscado | SheetJS carregando o arquivo inteiro |
| Leitura de CSV do IPTU | `csv-parse` em stream, filtrando por CEP antes de gravar | A base inteira tem milhões de linhas; só os 18 bairros interessam | Carregar tudo no banco e filtrar depois (estouraria o plano gratuito) |
| Banco | Supabase (Postgres 15+), projeto próprio | Stack padrão do usuário; RLS, Auth e Storage num lugar só | — |
| Painel + MCP | Um app Next.js (App Router) na Vercel | Um deploy só; o usuário já hospeda apps pagos na Vercel | Dois apps separados |
| MCP | `mcp-handler@^2` + `@modelcontextprotocol/server@^2` + `zod@^4` em `app/api/mcp/route.ts` | mcp-handler 2.x serve o protocolo stateless de 2026-07-28 e o Streamable HTTP de 2025 num único handler, sem Redis | `mcp-handler` 1.x / SDK 1.x |
| Coleta de anúncios | **Firecrawl** (`/search` + `/scrape` só com markdown, 1 crédito) e **Claude API** (Haiku, saída estruturada no schema da 13.3) | O usuário já usa Firecrawl e tem referência própria; a extração pelo modelo evita escrever um parser por site. Épico 8.15: a extração JSON do próprio Firecrawl custava 5 créditos por página; ler só o markdown e extrair com o Haiku baixa o custo de ~23 para ~6 créditos por prédio (no máximo 7) | Playwright próprio (mais manutenção, mais bloqueio); extração JSON do Firecrawl (5 créditos por página) |
| Leitura de PDFs de leilão | **Claude API** (Messages com documento PDF, modelo Sonnet), em memória, com o schema da 13.4 | Editais e matrículas costumam ser PDFs escaneados; o modelo lê imagem e texto sem OCR separado. O PDF é descartado depois da extração | OCR próprio (Tesseract) + regex: frágil com matrículas carimbadas ou manuscritas |
| UI do painel | Tailwind + shadcn/ui | Componentes de tabela e formulário prontos | — |
| Projeto de referência | Prelo (servidor MCP próprio do usuário) | Reaproveitar o padrão de ferramentas MCP de consulta | — |

**Premissas a validar (marcadas também na seção 23):**
- **PV1:** o GitHub Actions consegue baixar arquivos de `prefeitura.sp.gov.br` e do GeoSampa (no ambiente de análise, o acesso direto foi bloqueado por proxy, o que não vale para o Actions).
- **PV2:** a base do IPTU está disponível para download sem interação manual. O caminho documentado é o GeoSampa: menu "download de arquivos", depois "cadastro" e "IPTU". Se a URL não for estável, vale o caminho alternativo do épico 8.2 (upload manual para o Storage).
- **PV4:** os sites de leilão da allowlist (assunção A10) aceitam busca e leitura pelo Firecrawl e publicam os PDFs com acesso direto, sem login. Os que exigirem login ficam fora.
- **PV3:** os nomes exatos das colunas do IPTU vêm do `Dicionario_dados_IPTU.xlsx` publicado nos metadados do GeoSampa. Os nomes usados neste spec são os esperados e precisam ser conferidos no épico 8.2.

### 4.3 Onde o código vive e roda

- Repositório GitHub `m2-real` (monorepo, ver 18.3).
- Banco: projeto Supabase `m2-real`.
- Painel e MCP: projeto Vercel apontando para `apps/web`.
- Ingestão: workflows em `.github/workflows/`, com segredos no GitHub Actions.

### 4.4 Agendamento

| Rotina | Quando | O que faz |
|---|---|---|
| `ingestao-itbi` | Dia 8 de cada mês, 06:10 (America/Sao_Paulo), e manual | Baixa a planilha do ano corrente; se mudou (hash), reprocessa o ano |
| `ingestao-iptu` | 15 de fevereiro, anual, e manual | Carrega a emissão geral do ano |
| `coleta-anuncios` | Só manual (a semanal foi desligada em 01/12/2026, épico 8.20) | Coleta para até 150 prédios priorizados (regra 11.13) |
| `coleta-leiloes` | Toda quarta-feira, 05:40, e manual | Busca editais para até 100 prédios priorizados e para as guias de arrematação/consolidação fiduciária (regra 11.19) |
| `calibracao` | Ao fim de cada rotina acima | Recalcula plantas, fatores de referência, vendas consolidadas e cobertura |
| `coleta-fila` (8.20) | De hora em hora (minuto 23), e manual | Coleta os anúncios só dos prédios da fila de calibração (regra 11.24) e roda a calibração se gravou algum |

---

## 5. Perfis de usuário e matriz de permissões

Dois perfis: **admin** (pessoa, no painel) e **cliente MCP** (pessoa que conecta um assistente ao MCP: entra com Google pelo OAuth, seção 6.5, ou usa uma chave de API criada pelo admin). O pipeline usa a credencial de serviço do Supabase e não é perfil de usuário.

| Ação | Admin (painel) | Cliente MCP | Pipeline (service role) |
|---|---|---|---|
| Ver prédios, plantas, unidades, vendas, anúncios | ✅ todos os 18 bairros | ✅ só pelas ferramentas da 13.2, somente leitura | ✅ |
| Gerar, listar e apagar relatório do imóvel (8.26; regra 11.29) | — | ✅ só da própria conta, com token OAuth, pelas ferramentas do relatório da 13.2, dentro da cota | ❌ |
| Confirmar área privativa de uma planta (revisão manual) | ✅ qualquer planta | ❌ | ❌ (o pipeline nunca sobrescreve um selo `confirmada`, regra 11.11) |
| Casar ou descasar anúncio com prédio/planta | ✅ qualquer anúncio | ❌ | ✅ automático |
| Casar ou descasar edital de leilão com prédio/unidade | ✅ qualquer edital | ❌ | ✅ automático |
| Marcar planta como especial (cobertura/duplex/unificada) | ✅ | ❌ | ✅ sugestão automática |
| Marcar venda como outlier ou desfazer | ✅ | ❌ | ✅ automático |
| Disparar execução manual de ingestão | ✅ via botão que aciona o workflow do GitHub | ❌ | — |
| Criar/revogar chave de API do MCP | ✅ | ❌ | ❌ |
| Criar a própria conta de cliente e conectar um assistente (OAuth, 6.5) | — | ✅ com Google, sujeito à regra 11.21 | ❌ |
| Bloquear/desbloquear conta de cliente | ✅ | ❌ | ❌ |
| Trocar a categoria da conta de cliente entre Básico e Pro (8.18) | ✅ | ❌ | ❌ |
| Tornar uma conta de cliente Admin (sem limite, 8.18) | ❌ no painel (só por SQL, `seed/primeiro_admin.sql`) | ❌ | ❌ |
| Criar outro admin | ❌ no painel (só por seed/SQL, seção 6) | ❌ | ❌ |
| Excluir dados | ❌ (sem exclusão pela interface; seção 7.5) | ❌ | ✅ só substituição de execução (regra 11.1) |

**Primeiro admin:** criado por seed (seção 6.2).

**Categorias da conta de cliente MCP (8.18):** `basico` (padrão de toda conta nova), `pro` (concedida pelo admin no painel; sem pagamento no MVP) e `admin` (só a conta do responsável de produto, definida por SQL). A categoria muda só o limite de uso da regra 11.22.

---

## 6. Autenticação e identidade

### 6.1 Painel
- Login por **e-mail e senha** no Supabase Auth. Sem autocadastro: o cadastro público fica desativado no projeto Supabase.
- Só entra quem tem linha em `perfis` com `papel = 'admin'` e `ativo = true`. Usuário autenticado sem perfil ativo vê "Acesso não autorizado" e é desconectado.
- Sessão padrão do Supabase (JWT com refresh); logout no rodapé do menu lateral.
- **Recuperação de senha:** fluxo padrão de e-mail do Supabase ("esqueci a senha"), habilitado.

### 6.2 Primeiro admin (seed)
1. O usuário cria a conta no dashboard do Supabase (Authentication → Add user).
2. Roda `supabase/seed/primeiro_admin.sql` com o e-mail, que insere a linha em `perfis` com `papel = 'admin'`.

Não existe tela para criar admin no MVP.

### 6.3 Cliente MCP
- Chamadas a `/api/mcp` (e `/mcp`) exigem o cabeçalho `Authorization: Bearer <credencial>`. Credencial é o token OAuth `fpq_mcp_…` (6.5), com os limites da regra 11.22, ou a chave de API do painel, sem limite.
- Sem credencial válida: 401 com `WWW-Authenticate: Bearer resource_metadata="<site>/.well-known/oauth-protected-resource"`, que faz o cliente MCP abrir o OAuth sozinho. No limite: 429 com `Retry-After`.
- A chave é gerada no painel (tela "Chaves de API"), mostrada **uma única vez**, e guardada no banco só como hash SHA-256 (`chaves_api.hash_chave`).
- Chave revogada ou inexistente recebe 401 com a mensagem da seção 15.
- A validação roda no servidor (rota do Next.js), que depois consulta o banco com a credencial de serviço. **A credencial de serviço nunca vai para o cliente** (guardrail, seção 18.1).

### 6.4 Políticas de acesso no banco (RLS)

RLS ligado em todas as tabelas. Função auxiliar `eh_admin()` (SECURITY DEFINER, `search_path` fixo) que devolve verdadeiro se `auth.uid()` tem perfil admin ativo.

| Tabela | Leitura | Escrita | Políticas |
|---|---|---|---|
| `bairros`, `predios`, `unidades`, `plantas`, `transacoes`, `vendas_consolidadas`, `anuncios`, `editais_leilao`, `calibracoes`, `fatores_referencia`, `execucoes_ingestao`, `cobertura_bairros` | admin | admin só via funções de revisão (7.4); pipeline via service role (ignora RLS) | `<tabela>_leitura_admin` (select using `eh_admin()`) |
| `plantas`, `anuncios`, `editais_leilao`, `vendas_consolidadas` | admin | admin: update **só** pelas funções `confirmar_area_planta`, `casar_anuncio`, `casar_edital`, `marcar_outlier` | `<tabela>_leitura_admin`; sem política de update direta |
| `perfis` | o próprio usuário lê a própria linha | ninguém pela API | `perfis_leitura_propria` |
| `chaves_api` | admin | admin (insert/update de `ativa`) | `chaves_api_leitura_admin`, `chaves_api_escrita_admin` |
| `ipca` (8.21) | admin | só o servidor (service role), na carga do ITBI | `ipca_leitura_admin` |
| `testes_site` (8.13) | ninguém pela API | só o servidor (service role) pela função `registra_teste_site` | RLS ligado, sem política |
| `clientes`, `oauth_clientes`, `oauth_codigos`, `tokens_mcp`, `uso_mcp` (8.10) | ninguém pela API; admin lê as contas por `clientes_mcp()` | só o servidor (service role) pelas funções `entra_cliente`, `cria_codigo_oauth`, `troca_codigo_oauth`, `usa_token_mcp`; admin bloqueia por `bloqueia_cliente` e troca Básico/Pro por `define_categoria_cliente` (8.18) | RLS ligado, sem política |
| `relatorios` (8.26) | ninguém pela API; a página `/r/<codigo>` lê no servidor por `relatorio_por_codigo` | só o servidor pelas funções `salva_corretor` (colunas novas de `clientes`), `cria_relatorio` (com a cota), `relatorios_do_cliente` e `apaga_relatorio` | RLS ligado, sem política, `revoke all` de anon e authenticated |
| `contas_internas`, views `uso_resumo` e `uso_bairros` (24/12/2026) | ninguém pela API; o responsável de produto lê pelo SQL (service role) | `contas_internas` só por SQL no banco (as contas do próprio time, fora das contagens) | RLS ligado, sem política, views `security_invoker`, `revoke all` de anon e authenticated |

### 6.5 OAuth do MCP e contas de cliente (épico 8.10)
Mesmo desenho do Assina, seguindo a especificação de autorização do MCP. Todos os endereços vêm de `NEXT_PUBLIC_SITE_URL`.
1. **Descoberta.** `GET /.well-known/oauth-protected-resource[/mcp]` (RFC 9728) e `GET /.well-known/oauth-authorization-server` (RFC 8414): só `authorization_code`, só PKCE `S256`, cliente público.
2. **Login com Google.** Escopos `openid email`, PKCE e `state`. O `id_token` é validado (assinatura, aud, iss, exp, `email_verified`). A conta de cliente (`clientes`) guarda só o `sub` do Google e o e-mail. Ela fica fora do Supabase Auth: o painel continua só para admin (6.1). Sessão do cliente: cookie HttpOnly assinado (`SESSION_SECRET`), usado só nas telas do OAuth.
3. **Registro de cliente** (RFC 7591), `POST /oauth/registrar`: 1 a 5 `redirect_uris`, https ou http em localhost.
4. **Consentimento**, `/oauth/autorizar`: mostra o nome do cliente, o host de volta, a conta e o que ele pode e não pode fazer. Pedido inválido mostra erro e nunca redireciona. "Permitir" grava um código de 10 min (só o hash).
5. **Token**, `POST /oauth/token`: troca atômica conferindo cliente, `redirect_uri` e PKCE, e devolve `{access_token, token_type: "Bearer"}`. Não há `expires_in` nem refresh token: o token vale até ser revogado ou a conta ser bloqueada. Código reapresentado revoga o token que gerou (RFC 9700).
6. Páginas públicas `/privacidade` e `/termos`, exigidas pela tela de consentimento do Google.

---

## 7. Modelo de dados

Convenção: tabelas, colunas, enums, funções, triggers e políticas em **português**, `snake_case`. Todas as tabelas têm `criado_em timestamptz not null default now()`; as que mudam têm `atualizado_em timestamptz not null default now()`, mantido pelo trigger `atualizar_atualizado_em`.

### 7.1 Enums

| Enum | Valores | Significado |
|---|---|---|
| `fonte_dado` | `itbi`, `iptu`, `anuncio`, `pagina_condominio`, `edital_leilao`, `revisao_manual`, `fator_referencia` | De onde veio um dado |
| `status_execucao` | `em_andamento`, `concluida`, `falhou`, `substituida` | Ciclo de uma execução de ingestão (seção 12) |
| `tipo_unidade` | `apartamento`, `vaga`, `outro` | Classificação da unidade pelo uso do IPTU (regra 11.3) |
| `selo_area` | `confirmada`, `calibrada`, `indicativa`, `estimada`, `sem_dado` | Confiança da área privativa (regra 11.9) |
| `status_casamento` | `casado_planta`, `casado_predio`, `ambiguo`, `sem_predio`, `descartado` | Situação do vínculo de um anúncio (regra 11.8) |
| `finalidade_anuncio` | `venda`, `aluguel` | Tipo do anúncio |
| `origem_bairro` | `campo`, `cep`, `quadra`, `iptu` | Como o bairro da guia foi definido (regra 11.2) |
| `papel_usuario` | `admin` | Perfil do painel |
| `categoria_cliente` | `basico`, `pro`, `admin` | Categoria da conta de cliente MCP; define o limite da regra 11.22 (8.18) |
| `motivo_revisao` | `fator_incoerente`, `anuncios_divergentes`, `anuncio_ambiguo`, `planta_especial`, `venda_fora_da_curva`, `edital_divergente` | Por que algo foi para a fila |
| `status_casamento_edital` | `casado_unidade`, `casado_predio`, `sem_predio`, `descartado` | Situação do vínculo de um edital (regra 11.20) |
| `censo_metodo` | `endereco`, `numero_vizinho`, `logradouro`, `cep` | Como o setor censitário do prédio foi achado (regra 11.26; 8.22); também como a escola e a empresa foram localizadas (11.27; 8.23) |
| `rede_escola` | `federal`, `estadual`, `municipal`, `particular` | Rede da escola pelo `TP_DEPENDENCIA` do INEP (regra 11.27; 8.23) |
| `grupo_comercio` | `mercado`, `padaria`, `farmacia`, `restaurante_bar`, `academia`; no 8.31, `papelaria`, `banca_jornal`, `acougue`, `pet_shop`, `veterinario`, `lavanderia`, `salao_beleza`, `chaveiro`, `hospital` (sem uso desde 25/12/2026), `clinica`, `laboratorio`, `posto_combustivel`, `banco` | Grupo do comércio pelo CNAE principal (regra 11.27; 8.23 e 8.31) |
| `fonte_vizinhanca` | `escolas`, `comercios`, `ocorrencias` | Fonte de uma carga da vizinhança (8.23; `ocorrencias` no 8.24) |

### 7.2 Tabelas

**`bairros`**: os 18 bairros cobertos.

| Coluna | Tipo | Nulo | Default | Observação |
|---|---|---|---|---|
| `id` | smallint | não | identity | pk |
| `nome` | text | não | | "Perdizes"; unique |
| `slug` | text | não | | "perdizes"; unique, `^[a-z0-9-]+$` |
| `prefixos_cep` | text[] | não | | CEPs aceitos (regra 11.2) |
| `padroes_nome` | text[] | não | | regex de grafias aceitas no campo bairro da guia |
| `ativo` | boolean | não | true | |

**`execucoes_ingestao`**: uma linha por execução de rotina.

| Coluna | Tipo | Nulo | Default | Observação |
|---|---|---|---|---|
| `id` | uuid | não | `gen_random_uuid()` | pk |
| `fonte` | fonte_dado | não | | `itbi`, `iptu`, `anuncio`, `pagina_condominio` ou `edital_leilao` |
| `rotina` | text | não | | `ingestao-itbi`, `ingestao-iptu`, `coleta-anuncios`, `coleta-leiloes`, `calibracao` |
| `referencia` | text | sim | | ano do ITBI ("2026"), exercício do IPTU ("2026"); nulo nas coletas e na calibração |
| `arquivo_url` | text | sim | | URL de origem; nulo na calibração |
| `arquivo_hash` | text | sim | | SHA-256 do arquivo baixado; nulo na calibração e na coleta |
| `caminho_storage` | text | sim | | onde o bruto ficou guardado; nulo quando não há arquivo |
| `status` | status_execucao | não | `em_andamento` | |
| `linhas_lidas` | integer | não | 0 | |
| `linhas_gravadas` | integer | não | 0 | |
| `linhas_descartadas` | integer | não | 0 | |
| `mensagem_erro` | text | sim | | só quando `falhou` |
| `iniciada_em` | timestamptz | não | now() | |
| `concluida_em` | timestamptz | sim | | nula enquanto em andamento |

**`predios`**: um condomínio residencial vertical, montado a partir do IPTU.

| Coluna | Tipo | Nulo | Default | Observação |
|---|---|---|---|---|
| `id` | uuid | não | `gen_random_uuid()` | pk |
| `chave_predio` | text | não | | `setor-quadra-condominio` (regra 11.4); unique |
| `setor` | char(3) | não | | do SQL |
| `quadra` | char(3) | não | | do SQL |
| `numero_condominio` | text | não | | do IPTU |
| `bairro_id` | smallint | não | | fk `bairros.id` |
| `logradouro` | text | não | | normalizado (regra 11.5) |
| `numero` | integer | sim | | nulo se o IPTU não tiver número |
| `cep` | char(8) | não | | |
| `ano_construcao` | smallint | sim | | nulo se ausente no IPTU |
| `qtd_pavimentos` | smallint | sim | | nulo se ausente |
| `padrao_iptu` | text | sim | | descrição do padrão |
| `total_unidades_residenciais` | integer | não | 0 | |
| `vagas_cadastro_proprio` | boolean | não | false | regra 11.6 |
| `fator_predio` | numeric(5,3) | sim | | mediana dos fatores das plantas com selo ≥ indicativa; nulo sem calibração |
| `prioridade_coleta` | integer | não | 0 | regra 11.13 |
| `ultima_coleta_em` | timestamptz | sim | | nula se nunca coletado |
| `ultima_coleta_leilao_em` | timestamptz | sim | | nula se nunca buscado em leilões (regra 11.19) |
| `busca_nome_em` | timestamptz | sim | | 8.16: quando a coleta fez a busca pelo nome do condomínio (regra 11.13); nula = ainda não feita |
| `exercicio_iptu` | smallint | não | | ano da emissão geral que gerou o registro |
| `censo_setor` | char(15) | sim | | 8.22: fk `censo_setores.cd_setor`; setor do Censo 2022 (regra 11.26); nulo sem ligação |
| `censo_metodo` | censo_metodo | sim | | 8.22: como o setor foi achado; com setor, sempre com método e coordenadas |
| `latitude`, `longitude` | numeric(9,6) | sim | | 8.22: média das coordenadas dos endereços do CNEFE que ligaram o prédio |

**`unidades`**: uma linha por número de cadastro do IPTU (SQL) dentro de um prédio.

| Coluna | Tipo | Nulo | Default | Observação |
|---|---|---|---|---|
| `id` | uuid | não | `gen_random_uuid()` | pk |
| `sql` | char(11) | não | | número do contribuinte, zero à esquerda; unique |
| `predio_id` | uuid | não | | fk `predios.id` |
| `planta_id` | uuid | sim | | fk `plantas.id`; nulo para vagas e outros usos |
| `tipo_unidade` | tipo_unidade | não | | regra 11.3 |
| `complemento` | text | sim | | "APTO 72"; nulo se ausente |
| `uso_iptu` | text | não | | descrição do uso |
| `area_construida` | numeric(10,2) | não | | m², IPTU |
| `fracao_ideal` | numeric(8,6) | sim | | nula se ausente |
| `andar_inferido` | smallint | sim | | extraído do complemento (regra 11.7); nulo se não der |

**`plantas`**: grupo de unidades de mesmo tamanho dentro de um prédio.

| Coluna | Tipo | Nulo | Default | Observação |
|---|---|---|---|---|
| `id` | uuid | não | `gen_random_uuid()` | pk |
| `predio_id` | uuid | não | | fk `predios.id` |
| `area_iptu_referencia` | numeric(10,2) | não | | mediana da área construída das unidades do grupo |
| `qtd_unidades` | integer | não | | |
| `area_privativa` | numeric(8,2) | sim | | nula enquanto `selo = 'sem_dado'` |
| `vagas_inclusas` | smallint | sim | | vagas somadas à área do IPTU quando o prédio não tem vaga com cadastro próprio; nulo se desconhecido |
| `quartos` | smallint | sim | | dos anúncios; nulo se desconhecido |
| `fator` | numeric(5,3) | sim | | `area_privativa / area_iptu_referencia` |
| `selo` | selo_area | não | `sem_dado` | regra 11.9 |
| `fonte_area` | fonte_dado | sim | | nula com `sem_dado` |
| `faixa_erro_pct` | numeric(5,1) | sim | | só no selo `estimada` |
| `especial` | boolean | não | false | cobertura, duplex ou unificada (regra 11.12) |
| `revisao_pendente` | boolean | não | false | |
| `motivo_revisao` | motivo_revisao | sim | | nulo quando não há revisão pendente |

**`transacoes`**: uma linha por guia de ITBI dos 18 bairros (todas as naturezas e usos).

| Coluna | Tipo | Nulo | Default | Observação |
|---|---|---|---|---|
| `id` | uuid | não | `gen_random_uuid()` | pk |
| `hash_linha` | text | não | | SHA-256 das colunas originais; unique (idempotência) |
| `execucao_id` | uuid | não | | fk `execucoes_ingestao.id` |
| `sql` | char(11) | não | | |
| `unidade_id` | uuid | sim | | fk `unidades.id`; nulo se o SQL não existe no IPTU carregado (unidade nova, regra 11.14) |
| `predio_id` | uuid | sim | | fk `predios.id`; nulo pelo mesmo motivo |
| `bairro_id` | smallint | não | | fk `bairros.id` |
| `origem_bairro` | origem_bairro | não | | regra 11.2 |
| `logradouro` | text | não | | como veio na guia |
| `numero` | integer | sim | | |
| `complemento` | text | sim | | |
| `cep` | char(8) | sim | | |
| `natureza` | text | não | | "1.Compra e venda" etc. |
| `eh_compra_venda` | boolean | não | | natureza começa com "1." |
| `data_transacao` | date | não | | |
| `mes_referencia` | date | não | | primeiro dia do mês de pagamento do imposto (aba da planilha) |
| `valor_declarado` | numeric(14,2) | não | | |
| `valor_venal_referencia` | numeric(14,2) | sim | | proporcional |
| `base_calculo` | numeric(14,2) | sim | | |
| `proporcao_transmitida` | numeric(6,4) | sim | | |
| `tipo_financiamento` | text | sim | | |
| `valor_financiado` | numeric(14,2) | não | 0 | |
| `cartorio` | text | sim | | |
| `matricula` | text | sim | | |
| `uso_iptu_guia` | text | sim | | |
| `area_construida_guia` | numeric(10,2) | sim | | |
| `fracao_ideal_guia` | numeric(8,6) | sim | | |
| `unidade_sem_cadastro_proprio` | boolean | não | false | regra 11.14 |

**`vendas_consolidadas`**: uma venda de apartamento (com as vagas vendidas junto). Tabela recalculada inteira a cada calibração.

| Coluna | Tipo | Nulo | Default | Observação |
|---|---|---|---|---|
| `id` | uuid | não | `gen_random_uuid()` | pk |
| `transacao_apartamento_id` | uuid | não | | fk `transacoes.id`; unique |
| `transacoes_vagas_ids` | uuid[] | não | `'{}'` | guias de vaga agregadas (regra 11.15) |
| `predio_id` | uuid | não | | fk |
| `unidade_id` | uuid | não | | fk |
| `planta_id` | uuid | sim | | fk; nulo se a unidade não tem planta |
| `data_transacao` | date | não | | |
| `valor_apartamento` | numeric(14,2) | não | | |
| `valor_vagas` | numeric(14,2) | não | 0 | |
| `valor_total` | numeric(14,2) | não | | apartamento + vagas |
| `qtd_vagas_separadas` | smallint | não | 0 | |
| `vagas_inclusas_area` | smallint | sim | | copiado da planta |
| `area_privativa` | numeric(8,2) | sim | | da planta; nulo com `sem_dado` |
| `selo_area` | selo_area | não | | da planta |
| `m2_privativo` | numeric(10,2) | sim | | `valor_total / area_privativa`; nulo sem área |
| `m2_iptu` | numeric(10,2) | não | | `valor_apartamento / area_construida da unidade` |
| `fora_da_curva` | boolean | não | false | regra 11.16 |
| `marcado_manual` | boolean | não | false | admin forçou ou desfez o "fora da curva" |

**`anuncios`**: página de condomínio ou anúncio coletado, só com os campos mínimos.

| Coluna | Tipo | Nulo | Default | Observação |
|---|---|---|---|---|
| `id` | uuid | não | `gen_random_uuid()` | pk |
| `url` | text | não | | unique |
| `dominio` | text | não | | `lopes.com.br`, `quintoandar.com.br`, `loft.com.br` |
| `fonte` | fonte_dado | não | | `anuncio` ou `pagina_condominio` |
| `execucao_id` | uuid | não | | fk |
| `logradouro_extraido` | text | sim | | |
| `numero_extraido` | integer | sim | | |
| `nome_condominio` | text | sim | | |
| `finalidade` | finalidade_anuncio | sim | | nulo em página de condomínio |
| `area_privativa` | numeric(8,2) | sim | | área útil/privativa declarada |
| `area_privativa_min` | numeric(8,2) | sim | | página de condomínio com faixa ("70 a 89 m²") |
| `area_privativa_max` | numeric(8,2) | sim | | idem |
| `quartos` | smallint | sim | | |
| `vagas` | smallint | sim | | |
| `andar` | smallint | sim | | |
| `preco_pedido` | numeric(14,2) | sim | | venda ou aluguel |
| `predio_id` | uuid | sim | | fk; nulo se não casou |
| `planta_id` | uuid | sim | | fk; nulo se não casou com planta |
| `status_casamento` | status_casamento | não | `sem_predio` | regra 11.8 |
| `confianca_casamento` | numeric(4,3) | sim | | 0–1 |
| `casado_manual` | boolean | não | false | admin definiu o vínculo; o pipeline não altera (regra 11.11) |
| `coletado_em` | timestamptz | não | now() | |

**`editais_leilao`**: edital de leilão (judicial ou extrajudicial) de uma unidade dos 18 bairros, só com os campos extraídos. O PDF não é guardado.

| Coluna | Tipo | Nulo | Default | Observação |
|---|---|---|---|---|
| `id` | uuid | não | `gen_random_uuid()` | pk |
| `url` | text | não | | página do lote; unique |
| `url_documento` | text | sim | | link do PDF lido (edital, laudo ou matrícula); nulo se os dados vieram da página |
| `dominio` | text | não | | site de leilão |
| `execucao_id` | uuid | não | | fk |
| `logradouro_extraido` | text | sim | | |
| `numero_extraido` | integer | sim | | |
| `complemento_extraido` | text | sim | | "apto 52" |
| `matricula` | text | sim | | número da matrícula, só dígitos |
| `cartorio` | text | sim | | "10º Cartório de Registro de Imóveis" |
| `area_privativa` | numeric(8,2) | sim | | área privativa/útil declarada no documento |
| `area_comum` | numeric(8,2) | sim | | |
| `area_total` | numeric(8,2) | sim | | |
| `fracao_ideal` | numeric(8,6) | sim | | |
| `vagas` | smallint | sim | | |
| `vagas_vinculadas_area` | boolean | sim | | verdadeiro se o documento diz que as vagas estão incluídas na área da unidade (vaga indeterminada ou sem matrícula própria); nulo se não diz |
| `valor_avaliacao` | numeric(14,2) | sim | | |
| `data_leilao` | date | sim | | primeira praça |
| `origem_documento` | text | não | | `pagina`, `edital`, `laudo` ou `matricula` |
| `predio_id` | uuid | sim | | fk; nulo se não casou |
| `unidade_id` | uuid | sim | | fk; nulo se só casou com o prédio |
| `status_casamento` | status_casamento_edital | não | `sem_predio` | regra 11.20 |
| `casado_manual` | boolean | não | false | admin definiu o vínculo; o pipeline não altera |
| `coletado_em` | timestamptz | não | now() | |

**`calibracoes`**: histórico de toda mudança de área de uma planta (auditoria).

| Coluna | Tipo | Nulo | Default | Observação |
|---|---|---|---|---|
| `id` | uuid | não | `gen_random_uuid()` | pk |
| `planta_id` | uuid | não | | fk |
| `area_privativa` | numeric(8,2) | sim | | nula se a calibração apagou a área |
| `vagas_inclusas` | smallint | sim | | |
| `fator` | numeric(5,3) | sim | | |
| `selo` | selo_area | não | | |
| `fonte` | fonte_dado | não | | |
| `anuncios_ids` | uuid[] | não | `'{}'` | anúncios usados como evidência |
| `editais_ids` | uuid[] | não | `'{}'` | editais usados como evidência |
| `observacao` | text | sim | | obrigatória na revisão manual |
| `autor` | text | não | | `pipeline` ou e-mail do admin |

**`fatores_referencia`**: fator típico por grupo, para estimar prédios sem anúncio (regra 11.10).

| Coluna | Tipo | Nulo | Default | Observação |
|---|---|---|---|---|
| `id` | uuid | não | `gen_random_uuid()` | pk |
| `bairro_id` | smallint | sim | | nulo = grupo da cidade toda (os 18 bairros) |
| `decada_construcao` | smallint | sim | | 1960, 1970…; nulo = todas |
| `vagas_cadastro_proprio` | boolean | não | | |
| `fator_mediano` | numeric(5,3) | não | | |
| `fator_p25` | numeric(5,3) | não | | |
| `fator_p75` | numeric(5,3) | não | | |
| `qtd_plantas` | integer | não | | quantas plantas calibradas formam o grupo |
| `calculado_em` | timestamptz | não | now() | |

Unique (`bairro_id`, `decada_construcao`, `vagas_cadastro_proprio`), com `nulls not distinct`.

**`cobertura_bairros`**: foto mensal do indicador de cobertura (D12).

| Coluna | Tipo | Nulo | Default | Observação |
|---|---|---|---|---|
| `id` | uuid | não | `gen_random_uuid()` | pk |
| `bairro_id` | smallint | não | | fk |
| `calculado_em` | timestamptz | não | now() | |
| `vendas_24m` | integer | não | | vendas consolidadas dos últimos 24 meses |
| `vendas_confirmada` | integer | não | | |
| `vendas_calibrada` | integer | não | | |
| `vendas_indicativa` | integer | não | | |
| `vendas_estimada` | integer | não | | |
| `vendas_sem_dado` | integer | não | | |
| `pct_cobertura` | numeric(5,1) | não | | (confirmada + calibrada) / vendas_24m × 100 |

**`perfis`**

| Coluna | Tipo | Nulo | Default | Observação |
|---|---|---|---|---|
| `id` | uuid | não | | pk, fk `auth.users.id` |
| `email` | text | não | | |
| `papel` | papel_usuario | não | `admin` | |
| `ativo` | boolean | não | true | |

**`chaves_api`**

| Coluna | Tipo | Nulo | Default | Observação |
|---|---|---|---|---|
| `id` | uuid | não | `gen_random_uuid()` | pk |
| `nome` | text | não | | "Claude pessoal" |
| `prefixo` | char(8) | não | | primeiros 8 caracteres, para identificar na tela |
| `hash_chave` | text | não | | SHA-256; unique |
| `ativa` | boolean | não | true | |
| `ultimo_uso_em` | timestamptz | sim | | nulo se nunca usada |
| `criada_por` | uuid | não | | fk `perfis.id` |

**`ipca`** (8.21; regra 11.25): IPCA mensal da série 433 do SGS do Banco Central, carregado ao fim da `ingestao-itbi` e pelo comando `npm run ingestao -- ipca`.

| Coluna | Tipo | Nulo | Default | Observação |
|---|---|---|---|---|
| `mes` | date | não | | pk; sempre o 1º dia do mês |
| `variacao_pct` | numeric(8,4) | não | | variação mensal, em % |
| `indice` | numeric(14,6) | não | | índice encadeado, base 100 antes do 1º mês; > 0 |

**`censo_setores`** (8.22; regra 11.26): setores censitários da cidade de São Paulo com o centro e só os agregados do Censo 2022 que o entorno usa (princípio 4). Carregada pelo comando `npm run ingestao -- censo <pasta>` (workflow manual `ingestao-censo`). Leitura só de admin; escrita do service role.

| Coluna | Tipo | Nulo | Default | Observação |
|---|---|---|---|---|
| `cd_setor` | char(15) | não | | pk; código IBGE do setor, sem o sufixo de situação do CNEFE |
| `latitude`, `longitude` | numeric(9,6) | sim | | centro: média das coordenadas dos endereços do setor no CNEFE; nulos se nenhum tem coordenada (o setor conta na cidade, fora de qualquer raio) |
| `moradores` | integer | sim | | básico V0001; nulo = protegido por sigilo ("X") |
| `domicilios` | integer | sim | | básico V0002 |
| `domicilios_ocupados` | integer | sim | | básico V0007 (particulares permanentes ocupados) |
| `apartamentos` | integer | sim | | domicílio 1, V00049 (ocupados do tipo apartamento) |
| `moradores_ate_14` | integer | sim | | demografia V01031 + V01032 + V01033; nulo se alguma faixa é protegida |
| `moradores_60_mais` | integer | sim | | demografia V01040 + V01041 |

**`escolas`** (8.23; regra 11.27): escolas de educação básica da cidade em atividade e de ensino regular, do Censo Escolar do INEP, localizadas pelo CNEFE 2022 (a não localizada fica fora). Leitura só de admin; escrita do service role.

| Coluna | Tipo | Nulo | Default | Observação |
|---|---|---|---|---|
| `id` | uuid | não | `gen_random_uuid()` | pk |
| `carga` | uuid | não | | carga a que a linha pertence; só a ativa (`cargas_vizinhanca`) é consultada; único com `co_entidade` |
| `co_entidade` | integer | não | | código INEP da escola |
| `nome` | text | não | | como o INEP publica |
| `rede` | rede_escola | não | | |
| `infantil`, `fundamental`, `medio` | boolean | não | | etapas oferecidas |
| `latitude`, `longitude` | numeric(9,6) | não | | do CNEFE, pela ordem da 11.26 |
| `metodo` | censo_metodo | não | | como a escola foi localizada |

**`comercios`** (8.23; regra 11.27): estabelecimentos ativos do CNPJ da cidade nos cinco grupos, com grupo, posição e, desde o 8.25, o nome fantasia quando a empresa não é firma de uma pessoa só: sem CNPJ nem razão social (princípio 4). Leitura só de admin; escrita do service role.

| Coluna | Tipo | Nulo | Default | Observação |
|---|---|---|---|---|
| `id` | uuid | não | `gen_random_uuid()` | pk |
| `carga` | uuid | não | | como em `escolas` |
| `grupo` | grupo_comercio | não | | pelo CNAE principal |
| `nome` | text | sim | | nome fantasia como a Receita publica (8.25); nulo se vazio, com CPF/CNPJ colado, de firma de uma pessoa só (natureza 2135 ou 2305) ou com a natureza não achada |
| `latitude`, `longitude` | numeric(9,6) | não | | do CNEFE |
| `metodo` | censo_metodo | não | | |

**`cargas_vizinhanca`** (8.23): a carga ativa de cada fonte. A carga nova é gravada inteira e só então ativada (`m2_ativar_carga_vizinhanca`); a anterior é apagada em lotes (`m2_apagar_cargas_inativas`). Quem consulta nunca vê carga pela metade.

| Coluna | Tipo | Nulo | Default | Observação |
|---|---|---|---|---|
| `fonte` | fonte_vizinhanca | não | | pk |
| `carga` | uuid | não | | |
| `referencia` | text | não | | citada na resposta: "Censo Escolar 2024 (INEP)", "CNPJ da Receita Federal, dez/2026" |
| `linhas` | integer | não | | linhas da carga ativa; > 0 |
| `registros` | integer | sim | | registros da fonte por trás da carga (8.24: ocorrências na janela perto dos prédios da base, somando crimes e celulares); citado no quadro de fontes do site |

**`relatorios`** (8.26; regra 11.29): o relatório do imóvel que qualquer conta gera pelo MCP (para si ou, o corretor, para o cliente). Colunas: `codigo` (único, 22 caracteres base64url), `cliente_id`, `predio_id`, `planta_id`, `unidade`, `publico` (`comprador` | `proprietario`), `preco_pedido`, `preparado_para` (primeiro nome, opcional), `corretor` (jsonb: nome, CRECI, UF, telefone de quem assina, como informados; todos podem ser nulos desde 19/12/2026), `dados` (jsonb: a foto dos números do dia), `versao`, `criado_em`, `apagado_em`. Ninguém lê pela API; o servidor usa as funções `salva_corretor`, `cota_relatorio`, `cria_relatorio`, `relatorio_por_codigo` (só os não apagados), `relatorios_do_cliente` e `apaga_relatorio`. `clientes` ganha `nome`, `creci`, `creci_uf`, `telefone` e `quer_premium_em`; `tokens_mcp` ganha `ui_cliente` (`sim` | `nao`).

**`assinaturas`** e **`eventos_asaas`** (8.27; regra 11.30): a assinatura do Pro (`cliente_id`, `situacao` `aguardando` | `ativa` | `atrasada` | `cancelada`, `valor`, ids do checkout, da assinatura e do cliente no Asaas, `pago_ate`, `pro_ate`, datas) e cada evento do webhook pelo id (tipo, ids, referência, vencimento, resultado), sem dados do cartão nem do pagador. Ninguém lê pela API; o servidor usa `categoria_efetiva`, `cria_assinatura`, `registra_checkout`, `aplica_evento_asaas` e `assinatura_do_cliente`. `usa_token_mcp` e `cota_relatorio` passam a usar a categoria efetiva.

**`vitrines_interessados`** (8.30; regra 11.31; sem uso desde 22/12/2026, quando a Vitrine IA foi estacionada): quem pediu a Vitrine IA pelo formulário de `/vitrine-ia` (`perfil` `corretor` | `imobiliaria`, `nome`, `empresa_ou_creci`, `cidade`, `quantidade_imoveis`, `origem_catalogo`, `email`, `whatsapp`, `mensagem`, `ip_hash`, `criado_em`). Ninguém lê pela API; só o servidor grava.

**`ocorrencias_predio`** (8.24; regra 11.28): contagem por prédio das ocorrências registradas no raio, uma linha por prédio com coordenadas em cada carga. Só contagens: nenhum boletim, endereço ou dado de pessoa é gravado. Leitura só de admin; escrita do service role.

| Coluna | Tipo | Nulo | Default | Observação |
|---|---|---|---|---|
| `carga` | uuid | não | | pk com `predio_id` |
| `predio_id` | uuid | não | | fk `predios`, cascade |
| `roubos`, `furtos`, `roubos_veiculo`, `furtos_veiculo`, `roubos_celular`, `furtos_celular` | integer | não | | ≥ 0 |
| `criado_em` | timestamptz | não | `now()` | |

### 7.3 Relacionamentos

```
bairros 1 ── N predios 1 ── N unidades N ── 1 plantas N ── 1 predios
bairros 1 ── N transacoes N ── 0..1 unidades ; transacoes N ── 0..1 predios
vendas_consolidadas N ── 1 predios / unidades / plantas(0..1) ; 1 ── 1 transacoes (apartamento)
anuncios N ── 0..1 predios ; anuncios N ── 0..1 plantas
editais_leilao N ── 0..1 predios ; editais_leilao N ── 0..1 unidades
plantas 1 ── N calibracoes
execucoes_ingestao 1 ── N transacoes ; 1 ── N anuncios ; 1 ── N editais_leilao
bairros 1 ── N fatores_referencia (bairro_id nulo = geral) ; bairros 1 ── N cobertura_bairros
perfis 1 ── N chaves_api
```

Índices: `transacoes(sql)`, `transacoes(sql) where unidade_id is null`, `unidades(criado_em)` (ligação incremental, 9.2; 8.17), `transacoes(predio_id, data_transacao)`, `transacoes(bairro_id, data_transacao)`, `unidades(predio_id)`, `unidades(planta_id)`, `plantas(predio_id)`, `vendas_consolidadas(predio_id, data_transacao)`, `vendas_consolidadas(planta_id)`, `anuncios(predio_id)`, `editais_leilao(predio_id)`, `editais_leilao(matricula)`, `predios(bairro_id)`, `predios(logradouro, numero)`, e índice trigram (`pg_trgm`) em `predios.logradouro` para a busca de endereço do MCP (regra 11.5).

### 7.4 Lógica no banco

| Nome | Tipo | Onde atua | O que faz |
|---|---|---|---|
| `atualizar_atualizado_em` | trigger (before update) | todas as tabelas com `atualizado_em` | Grava `now()` em `atualizado_em` |
| `eh_admin()` | função SECURITY DEFINER | políticas | Devolve se `auth.uid()` tem perfil admin ativo |
| `confirmar_area_planta(planta_id, area_privativa, vagas_inclusas, observacao)` | função SECURITY DEFINER | `plantas`, `calibracoes` | Exige `eh_admin()` e observação não vazia; grava área, fator e selo `confirmada` com fonte `revisao_manual`; limpa a revisão; insere em `calibracoes` |
| `casar_anuncio(anuncio_id, predio_id, planta_id)` | função SECURITY DEFINER | `anuncios` | Exige `eh_admin()`; grava o vínculo com `casado_manual = true` e status `casado_planta`, `casado_predio` ou `descartado` |
| `casar_edital(edital_id, predio_id, unidade_id)` | função SECURITY DEFINER | `editais_leilao` | Exige `eh_admin()`; grava o vínculo com `casado_manual = true` e status `casado_unidade`, `casado_predio` ou `descartado` |
| `marcar_outlier(venda_id, fora_da_curva)` | função SECURITY DEFINER | `vendas_consolidadas` | Exige `eh_admin()`; grava `fora_da_curva` e `marcado_manual = true` |
| `buscar_predio_por_endereco(texto)` | função | `predios` | Normaliza o texto (regra 11.5) e devolve até 5 prédios por similaridade trigram + número exato |
| `registra_teste_site(ip_hash, predio_id, janela_dias)` (8.13) | função SECURITY DEFINER, só service role | `testes_site` | Regra 11.23: permite a primeira busca do IP na janela e o mesmo prédio de novo; nega outro prédio; apaga as linhas vencidas |

As rotinas pesadas (montar plantas, consolidar vendas, calibrar, calcular cobertura) rodam **no código da ingestão** (`packages/ingestao/src/calibracao/`), não no banco, para ficarem testáveis com Vitest.

### 7.5 Exclusão e versionamento

- **Sem exclusão pela interface.** Nada é apagado no painel nem pelo MCP.
- **Reprocessamento:** ao recarregar um ano do ITBI, a execução nova insere por `hash_linha` (on conflict do nothing). As guias da execução anterior que não aparecem mais no arquivo novo são apagadas, e a execução anterior fica `substituida` (regra 11.1). É a única exclusão física do sistema e é feita pelo pipeline.
- `vendas_consolidadas`, `fatores_referencia` e `cobertura_bairros` (exceto o histórico) são recalculados pelo pipeline. Linhas com `marcado_manual = true` são preservadas.
- **Migrations** versionadas em `supabase/migrations/`; uma migration aplicada nunca é editada (guardrail 18.1).

### 7.6 Seed

- Os 18 bairros em `bairros`, com os prefixos de CEP e padrões de nome da tabela 11.2.
- Primeiro admin (6.2).

### 7.7 Trade-offs declarados

- `vendas_consolidadas` é tabela recalculada, não view: a consolidação (regra 11.15) é complexa demais para view e precisa ser consultada rápido pelo MCP. O custo é ficar defasada entre calibrações, o que é aceitável, porque os dados mudam uma vez por mês.
- `transacoes_vagas_ids` é array, não tabela de ligação: simplifica a leitura, e uma venda raramente tem mais de 3 vagas. A consequência é não conseguir uma FK de integridade nesses ids.

---

## 8. Épicos e critérios de aceite

Ordem de implementação: 8.0 → 8.9.

### 8.0 Guardrails e esqueleto do repositório
**Objetivo:** repositório pronto, com os guardrails do Anexo B ativos antes de qualquer feature.
- [ ] Monorepo criado com a estrutura da 18.3; `npm run typecheck`, `npm test` e `npm run build` rodam e passam (vazios).
- [ ] Arquivos do Anexo B criados, scripts com permissão de execução.
- [ ] Cada hook testado uma vez provocando a violação, com a saída de bloqueio colada no PR.
- [ ] `CLAUDE.md`, `README.md` e `.env.example` criados.

### 8.1 Banco, políticas e seed
**Objetivo:** schema da seção 7 aplicado, com RLS.
- [ ] Todas as tabelas, enums, índices, funções e triggers da seção 7 criados por migrations.
- [ ] Teste de RLS: um usuário autenticado sem perfil recebe 0 linhas em `predios`; um admin recebe as linhas; `anon` recebe 0 linhas.
- [ ] `confirmar_area_planta` chamada por não-admin gera erro; por admin com observação vazia gera erro.
- [ ] Advisors do Supabase (security + performance) sem alerta crítico.
- [ ] Seed dos 18 bairros aplicado.

### 8.2 Ingestão do IPTU e montagem de prédios
**Objetivo:** estrutura de prédios, unidades e plantas dos 18 bairros.

Fluxo: localizar o arquivo da emissão geral → baixar (ou ler do Storage, se enviado manualmente para `brutos/iptu/<ano>.csv`) → gravar o bruto no Storage → ler em stream → filtrar por prefixo de CEP dos 18 bairros → montar prédios e unidades (regras 11.3, 11.4, 11.6, 11.7) → agrupar plantas (regra 11.7) → registrar a execução.
- [ ] Nomes de colunas conferidos contra o `Dicionario_dados_IPTU.xlsx` e registrados em `packages/ingestao/src/iptu/colunas.ts` (resolve PV3).
- [ ] Prédios de teste existem com os valores esperados: Rua Joaquim Antunes, 577 (Pinheiros), com unidades de apartamento de área construída ≈ 132 m² e vagas com cadastro próprio (`vagas_cadastro_proprio = true`); Rua Caiubi, 324 (Perdizes), com unidades de área ≈ 169 m² e `vagas_cadastro_proprio = false`.
- [ ] Rodar duas vezes o mesmo arquivo não duplica nenhuma linha.
- [ ] Nenhuma coluna de nome de contribuinte ou de dado pessoal é gravada (seção 20).
- [ ] Se o download falhar, a execução fica `falhou` com mensagem, e a rotina aceita o arquivo pelo caminho do Storage.

### 8.3 Ingestão do ITBI
**Objetivo:** guias de 2021 até o mês mais recente nos 18 bairros.

Fluxo: abrir a página de dados do ITBI da Fazenda → listar os links .xlsx → para cada ano (2021+), baixar → calcular o hash → pular se for igual ao da última execução concluída daquele ano → ler em stream as 12 abas mensais (ignorar LEGENDA, EXPLICAÇÕES e tabelas auxiliares) → atribuir bairro (regra 11.2) → descartar guias fora dos 18 bairros → gravar (regra 11.1) → ligar a `unidades`/`predios` pelo SQL → marcar unidade sem cadastro próprio (regra 11.14).
- [ ] Planilha de 2025: 13.289 ± 2% guias nos 10 bairros originais (antes do 8.14), 11.355 ± 2% de compra e venda (valores medidos na análise de 20/11/2026).
- [ ] Guias da Joaquim Antunes, 577 em 2025: 6 (3 apartamentos e 3 vagas), com os valores da tabela de teste T1 (seção 22).
- [ ] Planilha de mesmo hash não gera nova execução de gravação (a execução registra "sem mudança" e conclui com 0 linhas gravadas).
- [ ] Abas com 28 ou 29 colunas são lidas pelo nome do cabeçalho, não pela posição.

### 8.4 Consolidação de vendas
**Objetivo:** cada venda de apartamento com suas vagas.
- [ ] Joaquim Antunes, 577, apto 11, 14/11/2025: `valor_total = 1.630.000`, `valor_vagas = 240.000`, `qtd_vagas_separadas = 1`.
- [ ] Caiubi, 324, AP 24, 29/08/2025: `valor_total = 762.600`, `qtd_vagas_separadas = 0`.
- [ ] Nenhuma guia de vaga é agregada a duas vendas.
- [ ] Guias com `unidade_sem_cadastro_proprio = true` não geram venda consolidada.

### 8.5 Coleta de anúncios e páginas de condomínio
**Objetivo:** evidências de área privativa por prédio.

Fluxo: escolher até 150 prédios por prioridade (regra 11.13) → para cada um, buscar no Firecrawl `"<logradouro>, <número>" <bairro> São Paulo` restrito aos domínios da allowlist → descartar, sem raspar, os resultados que são página de busca/listagem, de prédio vizinho (o caminho da URL traz a rua do prédio com outro número) ou já raspados nos últimos 90 dias (8.16) → para até 5 resultados por prédio, fazer `/scrape` só com o markdown (1 crédito) → limpar o markdown (sem imagens nem endereços de link) e cortá-lo em 12 mil caracteres → extrair os campos da 13.3 com a Claude API (Haiku, saída estruturada) → normalizar e gravar em `anuncios` → casar com prédio e planta (regra 11.8).
- [ ] Para a Joaquim Antunes, 577, ao menos uma página coletada com área privativa 94 m² (± 2) casada com o prédio.
- [ ] Nenhum campo além dos da tabela `anuncios` é gravado (teste confere as chaves do objeto antes do insert).
- [ ] Só domínios da allowlist são acessados (teste unitário do filtro).
- [ ] A execução respeita o limite de créditos por rodada (variável `FIRECRAWL_MAX_CREDITOS_EXECUCAO`) e termina como `concluida`, com o total usado, quando o atinge.
- [ ] (8.16) Resultado de busca que é listagem, prédio vizinho ou página já raspada não gasta crédito nem chamada ao Claude.
- [ ] (8.15) A execução respeita o teto de páginas lidas pelo Claude (`ANUNCIO_MAX_PAGINAS_EXECUCAO`, padrão 150) do mesmo jeito. Os anúncios têm tetos próprios, separados dos leilões: `ANUNCIO_MAX_CREDITOS_EXECUCAO` (sem ela, vale `FIRECRAWL_MAX_CREDITOS_EXECUCAO`) e `ANUNCIO_MAX_PAGINAS_EXECUCAO`. Erro permanente da Claude API (4xx que não seja 408/409/429) descarta só a página; erro transitório pula o prédio sem atualizar `ultima_coleta_em`.
- [ ] Prédio coletado tem `ultima_coleta_em` atualizado e não é recoletado antes de 90 dias.

### 8.5.1 Coleta de editais de leilão
**Objetivo:** gabarito oficial e gratuito da área privativa, a partir de editais, laudos e matrículas publicados em leilões. Implementar depois do 8.5 e antes do 8.6.

Fluxo:
1. Montar a lista de alvos (regra 11.19).
2. Para cada alvo, buscar no Firecrawl `"<logradouro>, <número>" leilão São Paulo`, restrito aos domínios da allowlist de leilão.
3. Para até 3 resultados por alvo, fazer `/scrape` da página do lote com o schema da 13.3 estendido (tipo `edital_leilao`).
4. Se a página não trouxer área privativa e houver link de PDF (edital, laudo ou matrícula), baixar o PDF **em memória** e enviar à Claude API com o schema da 13.4.
5. Descartar o PDF.
6. Gravar só os campos de `editais_leilao`.
7. Casar com prédio e unidade (regra 11.20).

Critérios de aceite:
- [ ] Teste de extração com o laudo público do apto 52 da Rua Canário, 906 (Indianópolis, fora dos 18 bairros, usado só como fixture de extração): área privativa = 184,32 m² e vagas = 2.
- [ ] Nenhum nome, CPF, CNPJ, estado civil ou endereço de pessoa chega ao insert: um teste confere as chaves do objeto, e outro, com PDF de exemplo, verifica que a resposta da API passa pelo filtro de campos.
- [ ] Nenhum PDF é gravado em disco nem no Storage (teste do módulo: o buffer não é persistido).
- [ ] Edital cuja matrícula bate com a `matricula` de uma guia do ITBI da mesma unidade casa com `casado_unidade`.
- [ ] Limites por execução respeitados: `LEILAO_MAX_ALVOS_EXECUCAO` (padrão 100) e `CLAUDE_MAX_DOCUMENTOS_EXECUCAO` (padrão 150).
- [ ] Execução registrada em `execucoes_ingestao` com `rotina = 'coleta-leiloes'` e `fonte = 'edital_leilao'`.

### 8.6 Calibração e fatores de referência
**Objetivo:** área privativa e selo em cada planta.
- [ ] (8.17) A ligação tardia das guias (9.2) é incremental: só olha as unidades criadas desde o início da última calibração concluída menos 24 h, e conclui dentro do limite de 8 s do banco.
- [ ] Joaquim Antunes, 577: a planta de ≈132 m² recebe `area_privativa = 94` (± 2), `fator ≈ 0,71`, selo `calibrada` se houver ≥ 2 evidências concordantes ou `indicativa` com 1.
- [ ] Plantas sem evidência recebem selo `estimada`, com o fator do grupo mais específico com ≥ 8 plantas (regra 11.10) e faixa de erro preenchida.
- [ ] Prédio com fatores de plantas divergindo mais que o limite da regra 11.12 entra na fila com `fator_incoerente`.
- [ ] Planta `confirmada` não é alterada por nenhuma execução (teste explícito).
- [ ] Planta com edital casado (unidade da planta) recebe selo `confirmada` com fonte `edital_leilao` e a área do edital (regra 11.9).
- [ ] Edital cuja área diverge mais de 5% da área calibrada por anúncios gera revisão `edital_divergente`, e vale a área do edital.
- [ ] Toda mudança de área gera linha em `calibracoes`.
- [ ] `cobertura_bairros` recebe uma linha por bairro ao fim da calibração.

### 8.7 Painel: autenticação, visão geral e prédios
- [ ] Login, logout e recuperação de senha funcionando; usuário sem perfil vê "Acesso não autorizado".
- [ ] Visão geral mostra, por bairro: vendas dos últimos 24 meses, % de cobertura e distribuição por selo, iguais à última linha de `cobertura_bairros`.
- [ ] Lista de prédios filtra por bairro, selo, "com revisão pendente" e busca por endereço.
- [ ] Ficha do prédio mostra plantas (área IPTU, área privativa, fator, selo, vagas), vendas consolidadas (com m² privativo e selo), anúncios casados (com link), editais casados (com link) e o histórico de calibração.
- [ ] Estados vazio, carregando e erro em todas as telas.

### 8.8 Painel: revisão e operação
- [ ] Fila de revisão lista plantas e vendas pendentes, agrupadas por motivo, ordenadas pelo volume de vendas do prédio.
- [ ] "Confirmar área" chama `confirmar_area_planta`; sem observação, o botão fica desabilitado.
- [ ] Anúncios ambíguos ou sem prédio podem ser casados ou descartados manualmente (`casar_anuncio`); editais sem vínculo também (`casar_edital`).
- [ ] Tela de execuções lista as últimas 50, com status e contagens; o botão "Executar agora" dispara o workflow pelo GitHub API (`workflow_dispatch`).
- [ ] Tela de chaves de API cria a chave (mostrada uma vez), lista pelo prefixo e revoga.

### 8.9 Servidor MCP
- [ ] `/api/mcp` responde às ferramentas da 13.2 com os schemas definidos (5 no MVP; `sobre` e `avaliar_apartamento` vieram depois).
- [ ] Sem chave ou com chave revogada: 401.
- [ ] `buscar_predio("rua caiubi 324")` devolve o prédio da Caiubi, 324 em primeiro lugar.
- [ ] `vendas_predio` da Joaquim Antunes, 577 devolve as 3 vendas de 2025 com `valor_total`, `m2_privativo` e `selo_area`.
- [ ] Toda resposta com m² traz o selo e a área usada (princípio 1).
- [ ] Teste de cliente com `node scripts/test-client.mjs` contra o deploy de preview passa.

### 8.26 Relatório do imóvel para o cliente (teaser do Premium)
Pedido do usuário (19/12/2026): um produto Premium para corretores, começando pelo relatório como "em breve". Plano em `plans/8.26-relatorio-imovel.md`. Decisão de 19/12/2026: o Premium não é só para corretores; qualquer pessoa (comprador, investidor, corretor) assina para ter mais consultas e mais relatórios.
- [ ] Com token OAuth de uma conta, o MCP oferece o relatório: `abrir_formulario_relatorio` (assistente com formulário, MCP Apps) e `registrar_relatorio` (prévia com token HMAC e segunda chamada com `confirmar`; é o caminho de quem não tem formulário e a reserva de quem tem, quando o formulário não aparece), mais `meus_relatorios` e `apagar_relatorio`. A chave do painel não vê essas ferramentas.
- [ ] O formulário vem preenchido com o prédio, as plantas com área, o que a pessoa já disse e os dados do corretor guardados; pede nome, CRECI com UF e telefone, e "quero saber do Premium". Nada é gravado sem o clique (ou sem a prévia confirmada).
- [ ] O relatório grava a foto dos números do dia (avaliação 11.25, história, liquidez, entorno, vizinhança, ocorrências e até 10 vendas do prédio, a mesma planta primeiro) em `m2_relatorios`, com código aleatório de 22 caracteres; o link `/r/<código>` é público, fora dos buscadores, não expira e mostra os números daquele dia.
- [ ] Cota da regra 11.29 conferida no banco, com a linha da conta travada; apagar não devolve a cota; sem avaliação possível, nada é gravado nem conta.
- [ ] A página tem "Baixar PDF" (A4), QR do próprio link, o CRECI como informado ("CRECI informado pelo corretor"), o aviso "não é laudo nem PTAM" e o rodapé "Premium para corretores em breve"; funciona a 390 px sem rolagem lateral.
- [ ] O site ganha a seção "Para corretores · Premium em breve" e a página `/relatorio-exemplo` com os números reais da Alameda Jauaperi, 185.

### 8.25 Nome do comércio perto do prédio
- [x] `npm run ingestao -- vizinhanca <pasta> <AAAA-MM>` lê também os 10 arquivos de Empresas da Receita e grava em `comercios.nome` o nome fantasia só de empresa cuja natureza jurídica não é 2135 (empresário individual, MEI) nem 2305 (EIRELI); falta de uma das 10 Empresas para a carga antes de mexer no banco; o CNPJ fica só em memória.
- [x] `m2_vizinhanca_predio` conta o comércio a até 300 m e devolve, por grupo, os 3 mais próximos com nome e distância; a chamada antiga, de 4 argumentos, continua valendo.
- [x] `ficha_predio` e `avaliar_apartamento` trazem `comercio.mais_proximos` e o texto cita o mais próximo de cada grupo; `sobre` e a descrição da ferramenta citam os nomes e os 300 m.
- [x] Workflow `ingestao-vizinhanca` baixa as Empresas; carga em produção feita, com a % de estabelecimentos com nome registrada no plano.

### 8.24 Ocorrências registradas perto do prédio
- [x] `npm run ingestao -- ocorrencias <pasta>` lê SPDadosCriminais e CelularesSubtraidos da SSP-SP pelo nome do cabeçalho, usa os 12 meses até o último publicado e conta por prédio, a até 500 m, roubos, furtos, roubos e furtos de veículo e roubos e furtos de celular; sem posição ou fora da cidade fica fora; boletim repetido conta uma vez.
- [x] A carga nova só vira a ativa quando está completa (`m2_ativar_carga_vizinhanca`, fonte `ocorrencias`, com o total de boletins em `registros`); a anterior é apagada depois. Layout desconhecido ou planilha de celulares faltando para a carga antes de mexer no banco.
- [x] `m2_ocorrencias_predio` devolve as contagens do prédio, o período, as ocorrências da janela e a mediana dos prédios do mesmo bairro, só da carga ativa.
- [x] `ficha_predio` e `avaliar_apartamento` trazem `ocorrencias` e o parágrafo no fim da `historia`: só números, período, fonte, mediana do bairro e o aviso "São ocorrências registradas em boletim, não todas as que aconteceram"; nenhum adjetivo.
- [x] `sobre` cita a fonte; o quadro de fontes do site ganha a linha da SSP-SP com as ocorrências da carga ativa.
- [x] Workflow `ingestao-ocorrencias` todo mês (dia 28) e manual; carga em produção feita, com os números registrados no plano.

### 8.23 Escolas e comércio perto do prédio
- [x] `escolas` (Censo Escolar do INEP) e `comercios` (Estabelecimentos do CNPJ da Receita, sem CNPJ nem nome) carregadas por `npm run ingestao -- vizinhanca <pasta> <AAAA-MM>`, com a localização pelo CNEFE na ordem da 11.26 e o método gravado.
- [x] A carga nova só vira a ativa quando está completa; a anterior é apagada depois. Falta de um dos 10 arquivos da Receita para a carga antes de mexer no banco.
- [x] `m2_vizinhanca_predio` conta as escolas a até 1 km (públicas e particulares, as 5 mais próximas com distância) e o comércio por grupo a até 500 m, só da carga ativa.
- [x] `ficha_predio` e `avaliar_apartamento` trazem `vizinhanca` com nome e rede das escolas, comércio por grupo, fontes e o parágrafo no fim da `historia`; o texto fala em empresas ativas na Receita, não em lojas abertas.
- [x] Workflow `ingestao-vizinhanca` todo mês (dia 20) e manual; carga em produção feita, com a % localizada por método registrada no plano.

### 8.22 Entorno do prédio pelo Censo 2022
- [x] `censo_setores` com os setores da cidade (centro pelo CNEFE e agregados básico, domicílio 1 e demografia), carregada por `npm run ingestao -- censo <pasta>` ou pelo workflow manual `ingestao-censo`; idempotente.
- [x] Cada prédio ligado ao setor pelo método mais forte (endereço, número vizinho, logradouro, CEP), com o método gravado; sem nenhum, fica sem setor.
- [x] `m2_entorno_predio` soma os setores a até 500 m e a cidade, sem os valores protegidos por sigilo.
- [x] `ficha_predio` e `avaliar_apartamento` trazem `entorno` (com a cidade ao lado e a fonte) e o parágrafo no fim da `historia`; sem setor ou com menos de 1.000 moradores no raio, nada aparece.
- [x] Carga em produção feita, com a % de prédios ligados por método registrada no plano.

### 8.21 Avaliação do apartamento e história do prédio
- [x] `avaliar_apartamento` devolve preço provável, faixa p25–p75, confiança com motivo e o nível usado (mesma planta → mesmo prédio → bairro), com as vendas dos últimos 36 meses corrigidas pelo IPCA (regra 11.25).
- [x] Com `unidade`, a planta é a da unidade; com `area_privativa`, a planta mais próxima a ±20%; sem nada, a planta com mais unidades.
- [x] Com `preco_pedido`, a resposta diz a diferença e se o pedido está abaixo, dentro ou acima da faixa; a margem pedido x fechado aparece só com amostra mínima (3 pares no prédio ou 20 no bairro).
- [x] `liquidez` em `avaliar_apartamento`, `ficha_predio` e `m2_bairro`; `historia` (texto corrido e fatos do prédio) em `avaliar_apartamento` e `ficha_predio`.
- [x] `resumo_whatsapp` de 5 a 8 linhas, sem emoji, com o aviso "não é laudo".
- [x] `vendas_predio` e `comparaveis` trazem `valor_corrigido`, `m2_privativo_corrigido`, `mediana_m2_corrigido` e `ipca_referencia`; as medianas nominais continuam as mesmas.
- [x] `m2_ipca` carregada da série 433 do SGS ao fim de toda carga do ITBI e pelo comando `npm run ingestao -- ipca`; falha do Banco Central não derruba o ITBI.
- [x] Todo m² da resposta com selo e área (princípio 1); textos sem ordens ao modelo (diretório).

### 8.36 Prédios tombados por bairro
- [ ] A `m2_bairro` traz `tombados`: um item por prédio do bairro com registro na carga ativa (nome, endereço, situação, órgãos, link, vendas e última venda na janela), com o aviso de que a camada pode não ter todos os bens; sem carga ou sem registro, o campo não vem e a mediana sai igual.
- [ ] O contrato do MCP não muda (sem reconectar); a `sobre` cita a lista na fonte do tombamento.

### 8.35 Nome, ano e autoria conferidos e tombamento
- [ ] `m2_predios_conferidos` com os prédios da lista do usuário que estão na base (Copan, Parque das Hortênsias, Saint Honoré, Bretagne, Lausanne, Eiffel, Esther, Domus e Piauí; o Louvre fica fora, sem prédio na base); ficha, história, avaliação e relatório usam o nome, a autoria e o ano conferidos, com o ano do IPTU ao lado, e nunca dizem "arquiteto".
- [ ] Sem registro conferido, o nome vem de 2+ anúncios que concordam (regra 11.32), ou o prédio fica sem nome.
- [ ] `npm run ingestao -- tombamento <arquivo>` e o workflow `ingestao-tombamento` (dia 20 e manual) carregam a camada do GeoSampa; Copan, Eiffel, Esther, Bretagne e Lausanne saem tombados; sem registro, a resposta não fala em tombamento.
- [ ] A `sobre` explica a cobertura pelos selos Confirmada e Calibrada e lista os prédios conferidos com autoria; o contrato do MCP não muda (sem reconectar).

### 8.32 Vila Mariana e Paraíso
- [ ] Vila Mariana (com Jardim Vila Mariana e Chácara Klabin) e Paraíso cadastrados (tabela 11.2), na fonte única `config/bairros.ts`, testada contra o seed; Vila Clementino, Aclimação, Saúde e o "Paraíso" do lado da Paulista ficam fora pelo prefixo.
- [ ] IPTU 2026, ITBI 2021+ (com `forcar`), Censo e ocorrências recarregados na nuvem; calibração concluída; prédios e vendas dos dois bairros registrados no plano, com o antes e o depois de Moema, Jardins e Cerqueira César.
- [ ] A ficha de um prédio de cada bairro novo traz vendas, entorno, escolas, comércio e ocorrências.
- [ ] Site, `sobre`, MCP e textos falam em 18 bairros; a grade de bairros do site tem 9 colunas no desktop.

### 8.19 República e Santa Cecília
- [ ] República (com Vila Buarque e o "CENTRO" dos CEPs da República) e Santa Cecília (com Campos Elíseos) cadastrados (tabela 11.2), na fonte única `config/bairros.ts`, testada contra o seed; os CEPs da Sé ficam fora.
- [ ] IPTU 2026 e ITBI 2021+ (com `forcar`) recarregados na nuvem; calibração concluída; prédios e vendas dos dois bairros registrados no plano, com o antes e o depois de Higienópolis e Cerqueira César.
- [ ] Site, `sobre`, MCP e textos falam em 16 bairros; a grade de bairros do site tem 8 colunas no desktop.

### 8.18 Categorias de conta do MCP
- [ ] Toda conta nova nasce Básico; o limite (11.22) é o da categoria: Básico 60/24 h, Pro 600/24 h, ambos 30/min; Admin sem limite, com o uso registrado.
- [ ] No painel (Chaves de API → Contas conectadas), o admin troca Básico/Pro; o painel não concede nem tira Admin.
- [ ] A conta Admin é definida por SQL (`seed/primeiro_admin.sql`); o e-mail não entra no repositório.
- [ ] Site e ferramenta `sobre` seguem citando só o limite do Básico (Pro sem anúncio público, decisão de 30/11/2026).

### 8.14 Bairros da zona sul
- [ ] Moema, Vila Nova Conceição, Brooklin e Campo Belo cadastrados (tabela 11.2), com a lista do código numa fonte só (`config/bairros.ts`) e testada contra o seed.
- [ ] IPTU recarregado: prédios e unidades nos 4 bairros; a recarga mantém a calibração (11.11).
- [ ] ITBI com `--forcar`: reprocessa os anos e reatribui o bairro das guias já gravadas; sem a opção, nada muda.
- [ ] Site, `sobre`, MCP e textos falam em 14 bairros e nas zonas oeste e sul e no centro expandido.

### 8.13 Teste por endereço no site
- [ ] O site tem o "Teste aqui": endereço → prédio e 3 vendas mais recentes, seguidos do convite para conectar.
- [ ] Uma busca por IP a cada 30 dias (11.23): outro prédio mostra o limite; o mesmo prédio repete; endereço não encontrado não gasta.
- [ ] Turnstile conferido no servidor; o IP guardado só como HMAC; evento `fechou_por_quanto_teste_site` (anônimo).

### 8.12 Eventos de produto
- [ ] Conta nova no login com Google gera `fechou_por_quanto_primeira_conexao` (uma vez por conta; id estável).
- [ ] Cada `tools/call` no MCP gera `fechou_por_quanto_pergunta` com só `ferramenta`, `credencial` e `cliente`.
- [ ] Envio depois da resposta, com timeout, e nenhum envio sem `VISAO_INGEST_URL`/`VISAO_API_KEY`.

### 8.11 Site público
- [ ] `/` e `/conectar` abertos, sem login; o painel em `/painel`, com login; o login leva a `/painel`.
- [ ] O site explica o produto em linguagem de negócio, com exemplo de conversa de dados reais, selos, perguntas de exemplo, bairros com vendas em 24 meses e o passo a passo do Claude, do ChatGPT e do Grok.
- [ ] Sem rolagem horizontal em 375 px; imagens otimizadas; `robots.txt` bloqueia `/painel`, `/oauth` e `/api`.
- [ ] Textos fixos do site em `apps/web/src/features/site/conteudo.ts` (seção 15).

### 8.10 MCP com OAuth e cadastro aberto
- [ ] `/mcp` sem credencial responde 401 com `resource_metadata`, e os metadados da 6.5 respondem.
- [ ] Registro de cliente, consentimento e troca de código funcionam com PKCE; pedido inválido não redireciona; código reusado revoga o token.
- [ ] Login com Google cria a conta de cliente com só `sub` e e-mail; limite diário de contas novas (11.21).
- [ ] Token OAuth acessa as 5 ferramentas; acima do limite (11.22), 429 com `Retry-After`; conta bloqueada no painel perde o acesso na hora.
- [ ] A chave de API do painel continua valendo (`scripts/test-client.mjs` passa).
- [ ] Conectar no Claude.ai só com a URL `https://fechouporquanto.com.br/mcp` e chamar `buscar_predio`.

---

## 9. Fluxos principais ponta a ponta

**9.1 Ciclo mensal (caminho feliz)**
1. Dia 8: `ingestao-itbi` baixa a planilha do ano; o hash mudou; grava as guias novas.
2. `calibracao` consolida as vendas, recalcula selos e fatores e grava a cobertura.
3. Na segunda seguinte, `coleta-anuncios` prioriza os prédios com vendas novas e selo fraco; na quarta, `coleta-leiloes` procura editais desses prédios e das guias de arrematação.
4. `calibracao` roda de novo; plantas sobem de `estimada` para `indicativa`/`calibrada`, e as que ganharam edital vão para `confirmada`.
5. O admin abre a fila de revisão e resolve os casos marcados.

**9.2 Exceções**
- Planilha não mudou: a execução conclui com 0 gravadas; a calibração não roda.
- Download falha: execução `falhou`, e o painel mostra o erro na tela de execuções. Nada é apagado.
- Guia com SQL inexistente no IPTU (unidade nova): grava com `unidade_id` nulo; quando o IPTU do ano seguinte trouxer o SQL, a calibração liga a guia à unidade. A ligação é incremental (8.17): olha só as unidades com `criado_em` desde o início da última calibração concluída menos `LIGACAO_MARGEM_HORAS` (24 h), pelo índice `m2_unidades_criado_em_idx`; sem calibração concluída, varre tudo. A ingestão do ITBI já liga na gravação a guia cujo SQL existe.
- Prédio sem anúncio nenhum: fica `estimada` pelo fator de referência, com faixa de erro.
- Pergunta ao MCP sobre endereço fora dos 18 bairros: resposta de "fora da cobertura" (seção 15), não erro.

---

## 10. Inventário de telas

As telas **[Admin]** ficam em `/painel` (épico 8.11; antes ficavam na raiz). A raiz é o site público.

| Tela | Mostra | Filtros | Ações (leitura / escrita) | Lê | Escreve |
|---|---|---|---|---|---|
| [Admin] Login | e-mail, senha, "esqueci a senha" | — | entrar | `perfis` | — |
| [Admin] Visão geral | card por bairro: vendas 24m, % cobertura, barra por selo; data da última execução de cada rotina | — | leitura | `cobertura_bairros`, `execucoes_ingestao` | — |
| [Admin] Prédios | tabela: endereço, bairro, ano, nº unidades, nº plantas, pior selo, vendas 24m, revisão pendente | bairro, selo, revisão pendente, busca por endereço | abrir ficha | `predios`, `plantas`, `vendas_consolidadas` | — |
| [Admin] Ficha do prédio | cabeçalho (endereço, ano, pavimentos, padrão, vagas com cadastro próprio, fator do prédio); abas Plantas, Vendas, Anúncios, Editais, Histórico | período nas vendas | confirmar área da planta; marcar planta especial; marcar/desmarcar venda fora da curva; casar/descartar anúncio ou edital | `predios`, `plantas`, `unidades`, `vendas_consolidadas`, `anuncios`, `editais_leilao`, `calibracoes` | via `confirmar_area_planta`, `casar_anuncio`, `casar_edital`, `marcar_outlier` |
| [Admin] Fila de revisão | itens pendentes agrupados por motivo, com as evidências resumidas | bairro, motivo | abrir ficha na aba certa | `plantas`, `vendas_consolidadas`, `anuncios` | — |
| [Admin] Evidências sem vínculo | duas abas: Anúncios (`ambiguo` e `sem_predio`) e Editais (`sem_predio` e `casado_predio`), com endereço extraído, área e link | domínio, status | casar com prédio/planta ou prédio/unidade; descartar | `anuncios`, `editais_leilao`, `predios`, `plantas`, `unidades` | via `casar_anuncio`, `casar_edital` |
| [Admin] Execuções | últimas 50 execuções: rotina, referência, status, contagens, duração, erro | rotina, status | "Executar agora" por rotina | `execucoes_ingestao` | GitHub API (servidor) |
| [Admin] Chaves de API | lista: nome, prefixo, criada em, último uso, ativa; seção "Contas conectadas" (8.10): e-mail, criada em, último uso, chamadas 24 h, conexões, categoria (8.18), situação | — | criar; revogar; bloquear/desbloquear conta; trocar Básico/Pro | `chaves_api`, `clientes_mcp()` | `chaves_api`, `bloqueia_cliente`, `define_categoria_cliente` |
| [Admin] Pagamentos do Premium (8.27; regra 11.30) | por mês (padrão: o atual em São Paulo; últimos 12): data, nome, CPF/CNPJ, e-mail, valor, situação e cobrança das assinaturas do Premium, como o Asaas registrou; totais (valor e líquido, sem estornos); decisão do usuário, 19/12/2026: as notas são emitidas à mão na Contabilizei | mês | baixar planilha (CSV) | API do Asaas (`/payments`, `/customers`), `assinaturas` | — |
| [Cliente MCP] Entrar | "Entrar com Google" e mensagens de erro (8.10) | — | entrar | — | `clientes` (servidor) |
| [Cliente MCP] Autorizar conexão | nome do cliente, o que pode e não pode, host de volta, conta | — | permitir; cancelar; usar outra conta | `oauth_clientes` | `oauth_codigos` (servidor) |
| [Público] Privacidade e Termos | texto legal (8.10) | — | — | — | — |
| [Público] Site (`/`) | o que é, o problema, como funciona, atualização mensal com a venda mais recente, selos, perguntas de exemplo, os 18 bairros com vendas em 24 meses, "Teste aqui" (8.13, regra 11.23; embaixo do campo, um exemplo fixo de como digitar), resumo de como conectar, perguntas frequentes; rodapé "Um produto DabLab" (8.11); no menu do topo, Como funciona, Perguntas, Bairros, Imprensa (`/imprensa`), Premium (`/premium`, 8.27) e Conectar, com Premium e Conectar visíveis também no celular | — | copiar pergunta; ir para Conectar | `cobertura_atual()`, `vendas_consolidadas` (data mais recente), `execucoes_ingestao` (última conferência do ITBI), pelo servidor | — |
| [Público] Imprensa (`/imprensa`) | o que é, pioneirismo do MCP (no ar desde 22/11/2026, antes de BTG Pactual e Nubank, 14/12/2026), a tecnologia, a paixão por arquitetura, como jornalistas usam o plano gratuito e o contato do fundador; no menu do topo e no rodapé (pedido do usuário, 27/12/2026) | — | ir para Conectar; e-mail e telefone | — | — |
| [Público] Conectar (`/conectar`) | endereço do MCP com botão de copiar e passo a passo do Claude, do ChatGPT e do Grok em abas (8.10/8.11) | assistente | copiar endereço | — | — |

---

## 11. Regras de negócio

| # | Regra | Detalhe | Onde |
|---|---|---|---|
| 11.1 | Idempotência e substituição do ITBI | Cada guia tem `hash_linha` = SHA-256 das 28 colunas originais concatenadas com `|`. Insert com on conflict do nothing. Depois de gravar o ano, apagar as guias daquele ano cuja execução é anterior e cujo hash não apareceu no arquivo novo; marcar a execução anterior como `substituida` | ingestão |
| 11.2 | Bairro da guia | Ordem: (1) campo bairro normalizado (maiúsculas, sem acento, espaços simples) bate com um dos `padroes_nome` → `campo`; (2) senão, o SQL existe em `unidades` → bairro do prédio → `iptu`; (3) senão, voto por CEP de 8 dígitos entre guias do mesmo ano com bairro conhecido, aceito se o vencedor tem ≥ 60% dos votos e ≥ 2 votos → `cep`; (4) senão, voto por setor+quadra (6 primeiros dígitos do SQL), mesmo critério → `quadra`. Em todos os casos o CEP da guia precisa começar com um dos `prefixos_cep` do bairro; se não começar, a guia é descartada | ingestão |
| 11.3 | Tipo de unidade | Uso IPTU começando com "APARTAMENTO EM CONDOMÍNIO" → `apartamento`; contendo "GARAGEM" → `vaga`; demais → `outro` | ingestão |
| 11.4 | Prédio | Unidades do IPTU com o mesmo setor, quadra e número de condomínio formam um prédio; `chave_predio = setor-quadra-condominio`. Só viram prédio os grupos com ≥ 4 unidades `apartamento` | ingestão |
| 11.5 | Normalização de endereço | Maiúsculas, sem acento, abreviações padronizadas (R→RUA, AV→AVENIDA, AL→ALAMEDA, PCA→PRACA, DR→DOUTOR, PROF→PROFESSOR, CEL→CORONEL, MIN→MINISTRO, CAP→CAPITAO, SEN→SENADOR, VER→VEREADOR), sem pontuação. Busca: similaridade trigram ≥ 0,4 no logradouro e número exato; sem número, devolve os 5 mais similares. Com número, também acha o prédio pelo endereço com que as vendas do ITBI foram declaradas, se ele aparece em pelo menos 2 guias ligadas ao prédio (decisão do usuário, 19/12/2026: esquinas e prédios com mais de uma entrada, como o Conjunto Nacional, no IPTU pela Rua Augusta, 1819, e nas vendas pela Av. Paulista, 2073); a resposta mostra o endereço do IPTU e o das vendas que bateu. Formatos (correção de 24/12/2026, depois de 114 de 233 testes do site sem resultado): o CEP sai do texto; apartamento, bloco, conjunto, sala e unidade, e o que vier depois, também; o número do prédio é o primeiro número do texto e a rua é o que vem antes dele. Sem número, a busca tenta também o nome do prédio pelo nome do condomínio dos anúncios casados (sem "Condomínio", "Edifício", "Residencial"). Sem resultado e sem número no texto, a mensagem pede a rua e o número em vez de dizer que o endereço está fora da cobertura | banco + MCP |
| 11.6 | Vagas com cadastro próprio | `predios.vagas_cadastro_proprio = true` se o prédio tem ≥ 1 unidade `vaga` | ingestão |
| 11.7 | Plantas | Dentro do prédio, ordenar as unidades `apartamento` pela área construída; abrir um grupo novo quando a área se afasta mais de 3% da mediana do grupo corrente. `andar_inferido` = dígitos do complemento sem os 2 últimos ("APTO 72" → 7; "AP 24" → 2; "APTO 1201" → 12); nulo se o complemento não tem número | ingestão |
| 11.8 | Casamento anúncio → prédio → planta | Prédio: logradouro normalizado com similaridade ≥ 0,6 e número exato, ou nome do condomínio igual ao de outra página já casada no mesmo endereço → `casado_predio`. Planta: estimar a área IPTU esperada = área do anúncio ÷ fator (do prédio se houver, senão o de referência do grupo); a planta cuja `area_iptu_referencia` está a até 12% dessa estimativa é escolhida. Se só uma planta se qualifica → `casado_planta`; mais de uma → `ambiguo`; nenhuma → `casado_predio`. Prédio com uma planta só: casa direto. Página de condomínio com faixa (min–max) casa a menor área com a menor planta e a maior com a maior, se o número de plantas for 2; senão `casado_predio` | ingestão |
| 11.9 | Selo da área privativa | `confirmada`: revisão manual com observação, **ou** edital de leilão com `status_casamento = casado_unidade` e área privativa extraída (a área da planta passa a ser a do edital; com 2+ editais na mesma planta, a mediana, desde que concordem a 3%; se não concordarem, revisão `edital_divergente`). `calibrada`: ≥ 2 evidências (anúncios ou páginas) casadas com a planta, de URLs distintas, cujas áreas ficam a até 3% da mediana delas. `indicativa`: 1 evidência, ou ≥ 2 que não concordam a 3% mas concordam a 8% (a área é a mediana). Evidência de anúncio com área privativa maior que a área IPTU (construída) da planta casada é desprezada: o anúncio está errado ou casou com a planta errada (`ANUNCIO_FATOR_MAX`; decisão de 01/12/2026). `estimada`: sem evidência; área = área IPTU × fator de referência. `sem_dado`: sem evidência e sem fator de referência com ≥ 8 plantas | ingestão |
| 11.10 | Fator de referência | Calculado sobre plantas `calibrada`/`confirmada`, não especiais. Grupos, do mais específico ao mais geral: (bairro, década, vagas_cadastro_proprio) → (década, vagas_cadastro_proprio) → (vagas_cadastro_proprio). Usa o grupo mais específico com ≥ 8 plantas. `faixa_erro_pct` = (p75 − p25) / mediana × 100 / 2 | ingestão |
| 11.11 | Precedência humana | O pipeline nunca altera planta com selo `confirmada` e fonte `revisao_manual`, edital com `casado_manual = true`, anúncio com `casado_manual = true` ou venda com `marcado_manual = true` | ingestão |
| 11.12 | Coerência no prédio e plantas especiais | Em prédio com ≥ 2 plantas com selo ≥ indicativa, cada fator deve ficar a até 10% do `fator_predio`; fora disso → `revisao_pendente` com `fator_incoerente`. A planta de maior área com `qtd_unidades ≤ 2` e área ≥ 1,4 × a da planta seguinte é marcada `especial` (provável cobertura) e vai para a revisão com `planta_especial` | ingestão |
| 11.13 | Prioridade de coleta | `prioridade_coleta` = vendas de compra e venda dos últimos 24 meses × peso do pior selo das plantas (`sem_dado` 4, `estimada` 3, `indicativa` 2, `calibrada`/`confirmada` 0). Coletar os 150 de maior prioridade com `ultima_coleta_em` nula ou mais antiga que 90 dias. **Desde o 8.20 (01/12/2026), esta prioridade só escolhe os prédios da rodada manual de `coleta-anuncios`; a coleta automática é a da fila (11.24), por ordem de chegada.** Prioridade 0 não é coletado. **Partida (8.16):** enquanto o grupo do prédio (11.10) não tem fator de referência, prédio com 1 ou 2 plantas não especiais tem a prioridade × 10 (nele o casamento da 11.8 não depende de fator); o bônus some sozinho quando a calibração grava o fator. **Busca pelo nome (8.16):** prédio com planta `indicativa` e `busca_nome_em` nula recebe, antes dos prédios da rodada e no máximo 50 por rodada, uma busca `"<nome do condomínio>" <bairro> São Paulo` (o nome mais frequente das páginas já casadas), para achar a 2ª evidência; marca `busca_nome_em` e não se repete. Prédio sem nome conhecido fica de fora | ingestão |
| 11.14 | Unidade sem cadastro próprio | Guia com fração ideal ≥ 1 (ou nula) e complemento que indica unidade (regex `\b(AP|APTO|APART|UNID|TORRE|T\s?\d|BL|CJ|SALA)\b`) → `unidade_sem_cadastro_proprio = true`. Não entra em vendas consolidadas nem em medianas | ingestão |
| 11.15 | Consolidação de vagas | Para cada guia de compra e venda de unidade `apartamento`: agregar as guias de compra e venda de unidades `vaga` do mesmo prédio, com a mesma `data_transacao`, ainda não agregadas, até no máximo 3. Se houver mais vagas que apartamentos vendidos no mesmo prédio e data, distribuir pela proximidade da matrícula (menor diferença numérica). Vagas sem apartamento ficam fora | ingestão |
| 11.16 | Venda fora da curva | Com ≥ 3 vendas do prédio nos 36 meses: fora se `m2_privativo` < 0,6 × ou > 1,6 × a mediana do prédio. Com menos: usar a mediana do bairro no mesmo selo. Vendas com `valor_declarado` < 0,5 × o valor venal de referência também são marcadas. Ficam fora das medianas devolvidas pelo MCP, mas aparecem na lista de vendas com a marca | ingestão |
| 11.17 | Medianas do MCP | m² mediano de prédio ou bairro = mediana de `m2_privativo` das vendas de compra e venda não fora da curva, com selo ≥ `estimada`, na janela pedida (padrão 24 meses). Sempre devolver junto: n de vendas, distribuição por selo e se há vagas inclusas na área | MCP |
| 11.19 | Alvos da coleta de leilões | (a) Prédios com guia do ITBI de natureza "4.Arrematação" ou "17.Resolução da alienação fiduciária" nos últimos 36 meses; (b) os 100 prédios de maior `prioridade_coleta` (regra 11.13) sem nenhuma planta `confirmada`. Cada prédio é buscado no máximo uma vez a cada 180 dias (`ultima_coleta_leilao_em`) | ingestão |
| 11.20 | Casamento edital → prédio → unidade | Prédio: mesmo critério de endereço da regra 11.8. Unidade, por ordem de força: (1) `matricula` igual à de uma guia do ITBI de uma unidade do prédio → `casado_unidade`; (2) complemento normalizado igual ao de uma unidade do prédio ("APTO 52" = "AP 52" = "APARTAMENTO 52") → `casado_unidade`; (3) senão → `casado_predio`, sem efeito na área (vai para a lista de evidências sem vínculo). Edital de prédio fora dos 18 bairros é descartado | ingestão |
| 11.21 | Limite de contas novas | No máximo 50 contas de cliente criadas nas últimas 24 h. Acima disso, o login mostra a mensagem da seção 15. Quem já tem conta entra sempre; conta bloqueada não entra | OAuth (8.10) |
| 11.23 | Teste do site | O "Teste aqui" mostra o prédio e as 3 vendas mais recentes (36 meses), com data, valor e vaga. Uma busca por IP a cada 30 dias: repetir o mesmo prédio não conta e endereço não encontrado não gasta. Turnstile (Cloudflare) contra robôs. O IP nunca é guardado, só o HMAC dele (`m2_testes_site`), apagado depois da janela | site (8.13) |
| 11.22 | Limite de uso do MCP | Por conta de cliente, somando todos os tokens OAuth dela (inclusive os revogados), conforme a categoria (8.18, decisão do usuário em 30/11/2026): **Básico** até 30 chamadas no minuto corrente e 60 nas últimas 24 h, cerca de 20 perguntas ao assistente; **Pro** até 30 no minuto e 600 em 24 h; **Admin** sem limite (o uso continua registrado). Histórico do Básico (8.17, decisão do usuário em 30/11/2026; antes, 30 e 1.000 por token; o limite por minuto foi de 10 para 30 no mesmo dia, para o teste do revisor do diretório de conectores não cair no limite numa rajada). Só conta a chamada de ferramenta (`tools/call`): mensagens de protocolo (`initialize`, `notifications/*`, `tools/list`, `ping`) só conferem o token, para que conectar um assistente não gaste o limite (correção de 30/11/2026). A chamada recusada não conta e recebe 429 com o tempo de espera. Chaves do painel não têm limite | MCP (8.10) |
| 11.24 | Calibração sob demanda | O prédio consultado pelo MCP (`ficha_predio`, `vendas_predio` e o prédio de referência de `comparaveis`) que tem planta não especial com selo `estimada` ou `sem_dado` entra na fila de calibração (`m2_fila_calibracao`), uma vez só, se não foi coletado nos últimos 90 dias (11.13). Só token OAuth enfileira (a chave do painel não); cada conta põe no máximo 10 prédios novos em 24 h. A rotina `coleta-fila` (de hora em hora) coleta até 30 prédios por execução, do mais antigo, com até 150 créditos do Firecrawl em 24 h; prédio que parou no teto volta para a fila. A resposta ganha `calibracao` com a situação (`na_fila`, `coletado` ou `estimada`) e a mensagem da seção 15. Substitui a coleta semanal automática de anúncios (decisão do usuário, 01/12/2026) | MCP e ingestão (8.20) |
| 11.25 | Avaliação do apartamento | `avaliar_apartamento` usa as vendas das medianas (11.17) dos últimos 36 meses, com valor e m² corrigidos pelo IPCA (índice do último mês publicado ÷ índice do mês da venda; série 433 do SGS em `m2_ipca`). Nível: `mesma_planta` com 3+ vendas; senão `mesmo_predio` (área privativa ±20%) com 3+; senão `comparaveis_bairro` (a seleção de `comparaveis`) com 5+; senão não avalia. Área: com a unidade achada, a da planta dela (com o selo da planta); senão a informada (selo `informada`); senão a da planta com mais unidades. Preço provável = mediana do m² corrigido × área privativa; faixa = p25 e p75 × área; arredondados a R$ 1.000. Confiança `alta`: mesma planta, 5+ vendas, área `calibrada` ou `confirmada` e (p75 − p25) / mediana ≤ 15%; `media`: 5+ vendas com dispersão ≤ 30%, ou mesma planta; `baixa`: o resto. Margem pedido x fechado: mediana de (m² pedido no anúncio de venda dos últimos 180 dias ÷ m² fechado corrigido da mesma planta, com 3+ vendas na janela de 36 meses) − 1, mostrada com 3+ pares no prédio ou 20+ no bairro; preço de anúncio sugerido = preço provável × (1 + margem). Liquidez: vendas do prédio nos últimos 12 meses ÷ unidades residenciais, vendas por mês do bairro (vendas de 24 meses da cobertura ÷ 24) e posição entre os bairros. História do prédio: nome (o mais frequente nos anúncios), idade, vendas registradas, maior venda e valorização do m² mediano do 1º ano com 3+ vendas antes dos últimos 12 meses para os últimos 12 meses (3+ vendas), nominal e acima da inflação, com a distribuição por selo das vendas usadas. Não é laudo (NBR 14653) | MCP (8.21) |
| 11.26 | Entorno do prédio (Censo 2022) | Setor do prédio pelo CNEFE 2022, nesta ordem: `endereco` (CEP + número exatos, com o número do IPTU ou um dos números do imóvel), `numero_vizinho` (mesmo CEP, número a até 30), `logradouro` (logradouro normalizado pela 11.5 + número), `cep` (setor com mais endereços do CEP); sem nenhum, sem entorno. Coordenadas do prédio = média das dos endereços que ligaram. Entorno = soma dos setores cujo centro fica a até 500 m (decisão do usuário, 17/12/2026); valores protegidos por sigilo saem da soma e de cada denominador. Entorno com menos de 1.000 moradores não é mostrado. Indicadores, sempre com a cidade ao lado: moradores, domicílios, % de apartamentos entre os domicílios ocupados, moradores por domicílio ocupado, % até 14 anos e % com 60 anos ou mais. Domicílios vagos e renda ficam fora (decisão do usuário). Fonte citada: "Censo 2022 (IBGE), setores censitários a até 500 m do prédio" | MCP e ingestão (8.22) |
| 11.27 | Escolas e comércio perto do prédio | Cada escola e cada empresa é localizada pelo CNEFE 2022 na ordem da 11.26 (`endereco`, `numero_vizinho`, `logradouro`, `cep`); a não localizada fica fora e entra na contagem da carga. **Escolas**: do Censo Escolar do INEP, as de São Paulo em atividade e de ensino regular, a até 1 km do prédio; rede pública (federal, estadual ou municipal) ou particular; etapas infantil, fundamental e médio. Mostra-se quantas há, quantas públicas e particulares, e as 5 mais próximas com nome, rede, etapas e distância (decisão do usuário, 17/12/2026: "é importante ter nome e se é privada ou pública"). **Comércio**: empresas com situação ativa na Receita, município 7107, a até 300 m (decisão do usuário, 18/12/2026: "o raio de 500m esta grande...pode ser 300"; era 500 m no 8.23), menos os mercados, contados a até `VIZINHANCA_RAIO_MERCADOS_M` = 500 m (decisão do usuário, 21/12/2026: "pode colocar 500 m só pro mercado"; uma segunda chamada da mesma função, sem mudar o banco), pelo CNAE principal: mercados (4711-3/01, 4711-3/02, 4712-1/00, 4724-5/00), padarias (1091-1/02, 4721-1/02), farmácias (4771-7/01 a 03), restaurantes e bares (5611-2/01, 03, 04 e 05) e academias (9313-1/00); no 8.31 (lista aprovada pelo usuário, 25/12/2026), papelarias (4761-0/03), bancas de jornal (4761-0/02), açougues (4722-9/01), pet shops (4789-0/04 e 9609-2/08), veterinários (7500-1/00), lavanderias (9601-7/01 e 02), salões de beleza (9602-5/01 e 02), chaveiros (9529-1/02), clínicas (8630-5/01 a 04), laboratórios (8640-2/02), postos de combustível (4731-8/00) e agências bancárias (6421-2/00 e 6422-1/00), a até 300 m; creche fica de fora porque já sai do Censo Escolar, e hospital também (decisão do usuário, 25/12/2026: "tira o hospital"): o CNAE 8610-1/01 é usado também por firmas de médicos, e a primeira carga contou 45 "hospitais" a até 1 km de um prédio de Pinheiros, quase todos consultórios; o valor `hospital` do enum ficou sem uso; fica de fora a empresa com apartamento no complemento. **Nomes** (8.25, decisão do usuário, 18/12/2026): por grupo, os 3 mais próximos com nome fantasia, com a distância; o texto cita o mais próximo de cada um dos cinco grupos do 8.23; os grupos do 8.31 vão no texto só na contagem ("Também a até 300 m: ..."), e os nomes de todos ficam no campo. O nome só é gravado se a natureza jurídica da empresa (arquivo Empresas da Receita) não é de firma de uma pessoa só: empresário individual (2135, que inclui todo MEI) e EIRELI (2305) entram na contagem sem nome, porque o nome costuma ser o da pessoa (princípio 4); sem a natureza achada, também sem nome; se menos de 95% dos CNPJs do comércio forem achados nas Empresas com natureza legível, a carga para (layout mudou ou faltou arquivo). Nome com CPF ou CNPJ colado (11 dígitos ou mais) também fica de fora. CNPJ e razão social nunca são gravados. O texto diz "empresas ativas registradas na Receita", nunca "lojas abertas" (ativa não quer dizer aberta hoje). Fontes citadas: o ano do Censo Escolar e o mês do arquivo da Receita, localizados pelo CNEFE 2022 | MCP e ingestão (8.23) |
| 11.28 | Ocorrências registradas perto do prédio | Fonte: planilhas anuais da SSP-SP (SPDadosCriminais e CelularesSubtraidos), lidas pelo nome do cabeçalho. **Janela**: os 12 meses que terminam no último mês publicado (mês estatístico nos crimes, mês de registro nos celulares). **Grupos** pela natureza apurada: roubos ("ROUBO - OUTROS"), furtos ("FURTO - OUTROS"), roubo de veículo e furto de veículo; nos celulares, pela rubrica: roubo (art. 157) e furto (art. 155), sem perda ou extravio. Boletim (delegacia, ano e número) repetido no mesmo grupo conta uma vez. Fica fora a ocorrência sem posição (latitude ou longitude nula ou zero, como as de divulgação vedada) e a longe de todo prédio. **Contagem**: por prédio, a até 500 m. **Comparação**: a mediana dos prédios do mesmo bairro na base, só com 2+ prédios. **Texto**: só números, período, fonte e a mediana; nenhum adjetivo, nota ou ranking (decisão do usuário, 18/12/2026: "o Fechou é um site de dados, se o dado existe não preciso enfeitar"); sempre com o aviso de que são ocorrências registradas, não todas as que aconteceram; celular em frase separada, porque o mesmo boletim pode estar nos roubos e furtos | MCP e ingestão (8.24) |
| 11.29 | Relatório do imóvel | Por mês do calendário de São Paulo: **Básico** 3 relatórios, **Pro** 30, **Admin** sem cota (decisão do usuário, 19/12/2026: o relatório é o teaser do Premium). Conta todo relatório criado no mês, inclusive os apagados. A cota é conferida e o relatório gravado numa transação com a linha da conta travada (dois cliques não passam da cota). O código do link é base64url de 16 bytes aleatórios (22 caracteres). Os números são os do dia em que foi gerado e não mudam. As vendas listadas são até 10 do prédio nos 36 meses, sem as fora da curva, só as de tamanho parecido (área privativa até 25% acima ou abaixo da avaliada; decisão do usuário, 19/12/2026), as da planta avaliada primeiro e cada grupo da mais recente. O CRECI não é conferido (a consulta do CRECI-SP tem reCAPTCHA; decisão do usuário, 19/12/2026: "vamos acreditar"); a página diz que foi informado pelo corretor. **Quem assina é opcional** (decisão do usuário, 19/12/2026: "relatório do imóvel e não relatório do corretor"; quem compra ou investe gera o seu): nome, CRECI e telefone podem ficar em branco; CRECI exige nome; o estado só vale com CRECI (sem ele, SP). Sem nome nem telefone, o relatório sai sem cartão; sem CRECI, o cartão do topo diz "Preparado por"; o cartão de contato do fim ("Quer visitar ou fazer uma proposta?") só vai com CRECI e telefone. Campo deixado em branco é gravado em branco no perfil; com o Premium aberto o formulário não pergunta da lista de espera, que fica como estava. O cliente aparece só pelo primeiro nome, se quem gera quiser. Sem avaliação possível (11.25), nada é gravado | MCP e site (8.26) Capítulos (decisão do usuário, 19/12/2026): vendas do prédio, o prédio, quem mora perto, escolas e comércio e ocorrências vão por padrão e o corretor desmarca o que não quer; desmarcado não é gravado. "Quanto vale" sempre vai. O PDF sai do servidor (`/r/<código>/pdf`), porque o navegador embutido dos assistentes não imprime. A seção de vendas tem um gráfico (decisão do usuário, 19/12/2026): o m² declarado de cada venda listada pela data, contra a faixa e o preço provável de hoje por m² da área avaliada e, se houver, o preço pedido (tracejado). O relatório é uma apresentação do corretor, não um laudo (decisão do usuário, 19/12/2026): corretor no topo e no fim, resumo com números grandes e destaques, lugares em grupos de até 5 (`RELATORIO_LUGARES_POR_GRUPO`; no 8.31, mais os grupos "Saúde" e "Serviços"), ocorrências com barras e selo contra o prédio típico do bairro ("parecido" até `RELATORIO_OCORRENCIAS_FAIXA_MEDIANA`), tom leve, fontes e método no fim; os números são os mesmos e nada desfavorável é omitido. |
| 11.30 | Assinatura Premium | **Pro por R$ 50 por mês** (`PREMIUM_PRECO_MENSAL`), **só cartão de crédito**, recorrente mensal, pelo checkout hospedado do Asaas (decisão do usuário, 19/12/2026); o cartão e os dados do pagador ficam no Asaas. Assina no site (`/premium`, com a conta do Google) ou pelo MCP. O link do checkout vale `PREMIUM_CHECKOUT_MINUTOS`. Quem libera o Pro é o webhook do Asaas (token conferido em tempo constante; cada evento aplicado uma vez), nunca a volta do checkout. A categoria gravada continua a do admin (8.18); a efetiva é Pro enquanto uma assinatura cobre a conta: pagamento confirmado cobre um mês a partir do vencimento pago, mais `PREMIUM_CARENCIA_DIAS` (3) de carência se a renovação falhar; cancelada segue Pro até o fim do mês pago, sem carência; estorno encerra na hora. A assinatura não rebaixa Admin nem o Pro dado pelo admin, e Admin e Pro do admin não assinam. Sem período grátis (os 3 relatórios do Básico servem de teste). Nota fiscal fora do 8.27. **No ChatGPT, o MCP não vende nem divulga o Premium** (decisão do usuário, 22/12/2026; as regras de plugins da OpenAI não permitem vender assinatura digital): sem as 3 ferramentas da assinatura e sem citar o Premium no `sobre`, na cota esgotada e no relatório; quem já assina mantém os limites e administra a assinatura no site. O ChatGPT é reconhecido pelo endereço de retorno do OAuth | MCP e site (8.27) |
| 11.31 | Vitrine IA (estacionada) | Linha de produto para corretores autônomos e imobiliárias: um MCP com a marca de quem anuncia, com as vendas registradas no prédio em cada imóvel. Lançada como oferta em 21/12/2026 (página `/vitrine-ia` com formulário de interesse) e **estacionada em 22/12/2026** por decisão do usuário: o setup manual e o suporte do dia a dia tendem a custar mais do que a receita sem cadastro self-service. A página, o formulário e o link do rodapé saíram do ar; a tabela `m2_vitrines_interessados` ficou (vazia). Planos, decisões e retomada em `plans/8.30-vitrine-ia.md` | Site (8.30) |
| 11.32 | Nome, autoria e ano do prédio | O nome que a ficha, a história, a avaliação e o relatório mostram vem, nesta ordem: do **registro conferido** (`m2_predios_conferidos`: nome, autoria do projeto, ano de início e de fim da obra e fonte, por migration de dados; os primeiros vieram dos livros "Prédios de São Paulo", lista do usuário de 26/12/2026); senão do nome de condomínio que aparece em pelo menos `NOME_PREDIO_MIN_ANUNCIOS` (2) anúncios do prédio, sem empate; senão o prédio fica sem nome (um anúncio só já trouxe o nome de outro prédio). Com registro conferido, o ano da obra (o de fim, ou o único) vale no lugar do ano do IPTU, que registra reformas e regularizações; o do IPTU aparece ao lado (`ano_iptu` na ficha e na avaliação; "Construído em 1952 (no IPTU, 1970)" no relatório), e a história diz "É um projeto de <autoria>, construído de <início> a <fim>, há N anos (fonte: …)". Nunca "arquiteto": nem todo autor era arquiteto formado (pedido do usuário). Os comparáveis continuam pela década do IPTU. A `sobre` lista os prédios conferidos (`predios_conferidos`, com autoria e anos), para perguntas por autor sem ferramenta nova | MCP e relatório (8.35) |
| 11.33 | Tombamento | Pela camada de bens tombados do GeoSampa (`geoportal:patrimonio_cultural_bem_tombado`, WFS, carga mensal): o registro casa com o prédio por setor, quadra e os dois dígitos do condomínio (a base tem "07-8"; a camada, "07"). Condomínio "00" (lote sem condomínio) e registro sem lote nunca casam. Situações guardadas: TOMBADO, APT e APT / ESTUDO (as duas últimas: processo aberto); em branco fica fora. A ficha e a avaliação trazem `tombamento` (situação, órgãos com esfera, resolução e ano, link e fonte) e a frase "O prédio é tombado pelo Conpresp (municipal; RES. 03/95, de 1995) e pelo Condephaat (…)" no fim da história do prédio (depois das vendas e da valorização), antes do entorno; com só APT, "tem processo de tombamento aberto no …". **Sem registro, nada**: a camada pode não ter o bem, e a resposta nunca diz que o prédio não é tombado. A `m2_bairro` lista os prédios do bairro com registro (`tombados`): nome (conferido ou de 2+ anúncios), endereço, situação, órgãos, link e as vendas e a última venda na janela da consulta, tombados antes, depois os com mais vendas; sem registro no bairro, o campo não vem (8.36). Troca de carga como na 11.27 (fonte `tombamento`); a carga para, sem mexer no banco, se a camada vier cortada, vazia ou sem nenhum prédio casado | MCP e relatório (8.35) |
| 11.34 | Calculadora de venda | Tela dentro do assistente (MCP Apps) e, em todo assistente, a mesma calculadora em texto (`estimar_venda`; decisão do usuário, 02/01/2027). **Caminho principal: só a rua ou o bairro, e o tamanho** (decisão do usuário, 02/01/2027: "a calculadora serve para a pessoa que só sabe a rua e bairro, mas se ela souber o prédio, o andar, pode ser mais específica"). **Sem prédio**: as vendas que entram na mediana (11.17) dos últimos 36 meses com área privativa a ±20% da informada, na rua (`mesma_rua`, com `AVALIACAO_MIN_VENDAS_BAIRRO`, 5, ou mais) ou, com menos, no bairro (`mesmo_bairro`, e a tela diz que trocou); com menos de 5 no bairro, sem preço. Preço, faixa, correção pelo IPCA e confiança são os da 11.25 (selo da área `informada`, sem margem de anúncio). **Com prédio**: a avaliação da 11.25, com o apartamento, a planta escolhida (área e selo dela) ou outra área. Número que não existe cai na rua, com aviso. O andar não muda o preço: nas vendas de prédios de 8+ andares (43,7 mil, comparadas com a mediana da mesma planta, medição de 02/01/2027), os andares mais altos saem 0,6% acima e os mais baixos 0,9% abaixo; o que o número do apartamento melhora é achar a planta certa. **Cota** por mês do calendário de São Paulo: **Básico** `CALCULO_POR_MES_BASICO` (3), **Pro** `CALCULO_POR_MES_PRO` (30), **Admin** sem cota (decisão do usuário: "x consultas grátis por mês e y no premium, sempre com limite pra evitar abuso de agentes"; os números são os da 11.29, propostos). Sem prédio, quando mais da metade das vendas é de um prédio só (`CALCULADORA_FRACAO_PREDIO_DOMINANTE`), a tela diz qual é, no lugar do aviso de estimativa geral; preço e confiança não mudam (medição de 02/01/2027, com dispersão de até 30%: para um apartamento de outro prédio da rua, o erro típico foi de 15,1% com vendas concentradas, 87 casos, e de 14,5% com vendas espalhadas, 187). Só conta quando sai um preço; conferida e registrada numa transação com a conta travada. Guarda só a conta e a hora (`m2_calculos`) | MCP (8.38) |
| 11.18 | O que não é automático | A **descontar o valor das vagas inclusas** no preço não é feito no MVP: o m² é devolvido com a informação `vagas_inclusas_area` e o agente decide. Os preços antigos ficam como declarados no ITBI; a correção pelo IPCA (8.21) só acrescenta campos (`valor_corrigido`, `m2_privativo_corrigido`) e é usada na avaliação da regra 11.25 | — |

**Tabela 11.2: bairros, CEPs e grafias aceitas**

| Bairro | Prefixos de CEP | Padrões aceitos no campo bairro |
|---|---|---|
| Perdizes (8.37: inclui R. Atibaia, R. Traipu, R. Cons. Fernandes Torres e R. Gustavo Teixeira, que os Correios dão como Pacaembu) | 050, 0125, 01235, 01236 | `^PERDIZES$`, `^PACAEMBU$` |
| Pompeia | 050 | `^(VILA \|VL\.? \|V\. )?POMPEIA$` |
| Pinheiros | 054 | `^PINHEIROS$` |
| Vila Madalena | 054 | `^(VILA\|VL\.?) MADALENA$` |
| Alto de Pinheiros | 054 | `^ALTO (DE \|DOS )?PINHEIROS$` |
| Alto da Lapa | 050, 054 | `^ALTO DA LAPA$` |
| Higienópolis | 012, 013 | `^HIGIENOPOLIS$` |
| Jardins | 014 | `^(JARDIM\|JD\.?) (PAULISTA\|AMERICA\|EUROPA\|PAULISTANO)$` |
| Cerqueira César | 013, 014, 0540 | `^CERQUEIRA CE[SZ]AR$` |
| Itaim Bibi | 045 | `^(ITAIM ?BIBI\|ITAIM\|VL\.? ITAIM\|VILA ITAIM)$` |
| Moema (8.14) | 04029, 04075 a 04090 (exceto 04085), 04514 a 04517, 04520 a 04524 | `^MOEMA$` |
| Vila Nova Conceição (8.14) | 04505, 04507 a 04513, 04535, 04537, 04543, 04545 | `^(VILA\|VL\.?) NOVA CONCEICAO$` |
| Brooklin (8.14) | 04555 a 04571, 04575, 04576, 04578, 04580 a 04583, 04601, 04602, 04610, 04620 a 04623, 04634, 04702 a 04705, 04707, 04710 | `^BROOKLIN( PAULISTA\| NOVO\| VELHO\| PAULISTA NOVO\| PTA\.?( NOVO)?)?$` |
| Campo Belo (8.14) | 04601 a 04603, 04605 a 04620, 04624, 04625 | `^CAMPO BELO$` |
| República (8.19; inclui Vila Buarque e, só nestes CEPs, o "CENTRO" do IPTU) | 01035, 01037, 01038, 01041 a 01048, 01219 a 01226 | `^(REPUBLICA\|(VILA\|VL\.?) BUARQUE\|CENTRO)$` |
| Santa Cecília (8.19; inclui Campos Elíseos) | 01150, 01201 a 01206, 01211, 01214 a 01219, 01221 a 01233, 01238 | `^((SANTA\|STA\.?) CECILIA\|CAMPOS EL[IY]S[EI]OS)$` |
| Vila Mariana (8.32; inclui Jardim Vila Mariana e Chácara Klabin) | 04001 a 04021, 04023, 04035, 04101, 04102, 04104, 04106, 04107, 04110 a 04120, 04122, 04126, 04128 | `^(((JARDIM\|JD\.?) )?(VILA\|VL\.?\|V\.?) ?MARIANA\|CHACARA KLABIN)$` |
| Paraíso (8.32) | 04001 a 04008, 04010, 04011, 04013, 04101, 04102, 04104 | `^PARA[IY][SZ]O$` |

---

## 12. Máquinas de estado e tratamento de erro

**`execucoes_ingestao.status`**

| De | Para | Quando |
|---|---|---|
| (nova) | `em_andamento` | início da rotina |
| `em_andamento` | `concluida` | fim sem erro (inclusive "sem mudança") |
| `em_andamento` | `falhou` | erro não recuperado; `mensagem_erro` preenchida; as gravações daquela execução ficam (inserts idempotentes), mas a substituição (11.1) **não** roda |
| `concluida` | `substituida` | outra execução do mesmo ano/fonte concluiu depois |
| `falhou` / `substituida` | qualquer | proibido |

Execução `em_andamento` há mais de 6 horas é marcada `falhou` ("tempo esgotado") pela rotina seguinte.

**`anuncios.status_casamento`**: `sem_predio` → `casado_predio` → `casado_planta` | `ambiguo`; qualquer → `descartado` (só manual). O pipeline pode reclassificar enquanto `casado_manual = false`.

**Erros de coleta (Firecrawl):** 429 ou 5xx → até 3 tentativas com espera de 10, 30 e 90 s; depois, pular o prédio sem atualizar `ultima_coleta_em`. Página sem nenhum campo de área → não grava.

---

## 13. Contratos de API e tipos

### 13.1 Rotas de servidor do painel

| Rota | Método | Valida | Faz |
|---|---|---|---|
| `/api/execucoes/disparar` | POST `{rotina}` | sessão de admin; rotina na lista da 4.4 | chama `workflow_dispatch` do GitHub com `GITHUB_TOKEN_DISPATCH` (servidor) |
| `/api/chaves` | POST `{nome}` | sessão de admin; nome com 3–60 caracteres | gera 32 bytes aleatórios em base64url, grava o hash e o prefixo e devolve a chave uma vez |
| `/api/chaves/[id]/revogar` | POST | sessão de admin | `ativa = false` |

### 13.2 Ferramentas do MCP (`/api/mcp`, somente leitura)

Autenticação: token OAuth (6.5), com os limites da regra 11.22, ou chave de API do painel (6.3). Também responde em `/mcp`.

| Ferramenta | Entrada (zod) | Saída |
|---|---|---|
| `sobre` (acréscimo de 23/11/2026) | `{}` | o que é o serviço, os bairros (nomes e, desde o 8.33, `slugs_bairros`), as fontes, o método, os 5 selos explicados, a cobertura atual por bairro, as ferramentas, os limites e os avisos; o servidor também manda um resumo no campo `instructions` do initialize, sem a lista nem a contagem de bairros (8.33) |
| `buscar_predio` | `{ endereco: string (3–200) }` | até 5 `{ predio_id, endereco, bairro, ano_construcao, total_unidades, similaridade }`; vazio + mensagem "fora da cobertura" se nada casar |
| `ficha_predio` | `{ predio_id: uuid }` | prédio + plantas `{ area_iptu, area_privativa, fator, selo, fonte_area, faixa_erro_pct, vagas_inclusas, quartos, qtd_unidades, especial }` + `vagas_cadastro_proprio` |
| `vendas_predio` | `{ predio_id: uuid, meses?: int 1–120 = 36 }` | lista `{ data, unidade, valor_total, valor_apartamento, valor_vagas, area_privativa, selo_area, m2_privativo, m2_iptu, vagas_inclusas_area, fora_da_curva }` + mediana (regra 11.17) |
| `m2_bairro` | `{ bairro: slug de um bairro coberto (texto conferido no servidor desde o 8.33; o erro lista os aceitos), meses?: int 1–60 = 24, quartos?: int }` | `{ mediana_m2_privativo, p25, p75, n_vendas, distribuicao_selos, pct_cobertura }` |
| `comparaveis` | `{ predio_id: uuid, area_privativa?: number, meses?: int = 24, limite?: int 1–30 = 10 }` | vendas do mesmo bairro com área privativa ±20% da informada (ou da planta mais comum do prédio), década de construção ±1, ordenadas por mesma rua, depois mais recentes; mesmos campos de `vendas_predio` |
| `avaliar_apartamento` (8.21) | `{ predio_id: uuid, unidade?: string (1–30), area_privativa?: number > 0, preco_pedido?: number > 0 }` | `{ predio_id, endereco, bairro, nome, planta { area_privativa, selo, quartos, origem }, avaliacao { nivel, preco_provavel, faixa_min, faixa_max, area_privativa, selo_area, m2_privativo, p25, p75, n_vendas, distribuicao_selos, confianca, motivo_confianca, margem_negociacao_pct, preco_anuncio_sugerido, origem_margem, preco_pedido?, diferenca_pedido_pct?, posicao_pedido? }, vendas_base (até 10), ipca_referencia, historia, liquidez, resumo_whatsapp, aviso }`; sem vendas suficientes, a mensagem da seção 15 com `historia` e `liquidez` (regra 11.25) |

Todas as respostas incluem `fonte: "ITBI Prefeitura de SP + IPTU GeoSampa + calibração Fechou por Quanto"` e `atualizado_em` (última calibração concluída).

**Inflação, liquidez e história (8.21; regra 11.25):** `vendas_predio` e `comparaveis` ganham `valor_corrigido` e `m2_privativo_corrigido` em cada venda, `mediana_m2_corrigido` na mediana e `ipca_referencia` (AAAA-MM do último IPCA); sem a série, o fator é 1. `ficha_predio` ganha `historia { nome, idade_anos, vendas_registradas, primeira_venda, ultima_venda, maior_venda, valorizacao { de, m2_inicio, m2_recente, nominal_pct, acima_da_inflacao_pct, distribuicao_selos }, texto }` e `liquidez { vendas_12m_predio, giro_anual_pct, vendas_mes_bairro, posicao_bairro }`; `m2_bairro` ganha `liquidez { vendas_mes_bairro, posicao_bairro }`.

**Entorno pelo Censo 2022 (8.22; regra 11.26):** `ficha_predio` e `avaliar_apartamento` ganham `entorno { raio_m, setores, moradores, domicilios, pct_apartamentos, moradores_por_domicilio, pct_ate_14_anos, pct_60_anos_ou_mais, cidade { pct_apartamentos, moradores_por_domicilio, pct_ate_14_anos, pct_60_anos_ou_mais }, fonte, texto }`, e o `texto` fecha o `historia.texto`. Sem setor, com menos de 1.000 moradores no raio ou com a leitura do entorno fora do ar, o campo não vem e a história fica como antes. O `resumo_whatsapp` não muda.

**Escolas e comércio por perto (8.23; regra 11.27; grupos novos no 8.31):** `ficha_predio` e `avaliar_apartamento` ganham `vizinhanca { escolas { raio_m, total, publicas, particulares, mais_proximas [{ nome, rede, publica, etapas, distancia_m }] (até 5), fonte }, comercio { raio_m, raio_mercados_m, mercados, padarias, farmacias, restaurantes_e_bares, academias, papelarias, bancas_de_jornal, acougues, pet_shops, veterinarios, lavanderias, saloes_de_beleza, chaveiros, clinicas, laboratorios, postos_de_combustivel, agencias_bancarias (8.31), mais_proximos { <grupo>: [{ nome, distancia_m }] } (8.25: até 3 por grupo, só os grupos com nome), fonte, aviso, nomes }, texto }`, e o `texto` fecha o `historia.texto`, depois do entorno; desde o 8.25 ele termina com "Os mais próximos com nome: mercado X, a 60 m; ..." (o mais próximo de cada grupo). Sem coordenadas do prédio, sem nenhuma carga ou com a leitura fora do ar, o campo não vem; sem a carga de uma das fontes, só a outra aparece. O `resumo_whatsapp` não muda.

**Ocorrências por perto (8.24; regra 11.28):** `ficha_predio` e `avaliar_apartamento` ganham `ocorrencias { raio_m, roubos, furtos, roubos_veiculo, furtos_veiculo, roubos_celular, furtos_celular, mediana_bairro { bairro, predios, ... os seis grupos }, fonte, aviso, texto }`, e o `texto` fecha o `historia.texto`, depois da vizinhança. Sem carga, com o prédio fora dela ou com a leitura fora do ar, o campo não vem; com bairro de um prédio só, sem `mediana_bairro`. O `resumo_whatsapp` não muda.

**Relatório do imóvel (8.26; regra 11.29).** Só com token OAuth de uma conta; não são somente leitura. Assistente com formulário (MCP Apps: anunciou a extensão `io.modelcontextprotocol/ui`, guardado em `tokens_mcp.ui_cliente` no `initialize`): `abrir_formulario_relatorio { predio_id, unidade?, preco_pedido?, publico?, preparado_para? }` devolve o formulário (recurso `ui://fechouporquanto/formulario-<hash>.html`) e `salvar_relatorio` (só o formulário chama) gera. Sem formulário, ou quando o formulário não aparece (o assistente anunciou formulários mas não pediu o HTML), `registrar_relatorio` está disponível para todos: `registrar_relatorio { predio_id, planta_id?, unidade?, publico: comprador|proprietario, preco_pedido?, preparado_para?, nome?, creci?, creci_uf?, telefone?, quer_premium?, confirmar?, token_previa? }`: sem `confirmar`, devolve `{ previa, token_previa }` (HMAC do token OAuth, da ação e dos dados normalizados, válido por 10 minutos) e nada grava; com `confirmar: true` e o mesmo token, gera. Gerado: `{ ok, resumo, link { rotulo, url }, codigo, texto_whatsapp }`; recusado: `{ ok: false, erros [{ campo, mensagem }] }`. `meus_relatorios {}` devolve `{ relatorios [{ codigo, endereco, publico, preparado_para, criado_em, url }] (até 20), cota_do_mes { usados, limite } }`; `apagar_relatorio { codigo }` (código ou link) apaga um relatório da própria conta.

**Calculadora de venda (8.38; regra 11.34).** Só com token OAuth de uma conta. Em todo assistente, `estimar_venda { endereco?, bairro?, predio_id?, unidade?, area_privativa?, preco_pedido? }` responde em texto, com a mesma conta e a mesma cota: o resultado com `notas` e `calculos_do_mes`, ou `{ mensagem, opcoes [{ lugar, detalhe, chamar_com }] }` quando há mais de um lugar (não conta). Num assistente com formulário, `abrir_calculadora_venda { endereco?, bairro?, predio_id?, unidade?, area_privativa?, preco_pedido? }` abre a tela (recurso `ui://fechouporquanto/calculadora-<hash>.html`) com o que a pessoa já disse e a lista de bairros na resposta (nunca no HTML nem no schema, 8.33). Só a tela chama `calculadora_buscar_local { endereco?, bairro?, logradouro?, predio_id? }` → `{ ok, local, opcoes, aviso }` e `calcular_venda { predio_id | logradouro + bairro | bairro, unidade?, planta_id?, area_privativa?, preco_pedido? }` → `{ ok, resultado, cota { usados, limite } }`. Recusa: `{ ok: false, erros: [{ campo, mensagem }] }`.

**Premium (8.27; regra 11.30).** Só com token OAuth de uma conta. `assinar_premium {}` devolve `{ ok, link { rotulo, url }, valor_mensal }` (checkout do Asaas, só cartão, válido por 1 hora); `minha_assinatura {}` devolve `{ categoria, pro_por, situacao, valor_mensal, pago_ate, pro_ate, pode_assinar, pode_cancelar, resumo }`; `cancelar_assinatura { confirmar?, token_previa? }` sem `confirmar` devolve `{ previa, token_previa }` e, confirmada, cancela no Asaas e devolve `{ ok, mensagem }`. Recusa: `{ ok: false, mensagem }`. A recusa da cota esgotada do relatório (11.29) aponta para `assinar_premium` e `/premium`. As ferramentas só aparecem com o Asaas em produção (`ASAAS_AMBIENTE=producao`); com a chave de teste (sandbox), só para as contas de `ASAAS_EMAILS_TESTE`, e o resto (site, `/premium`, cota esgotada, `sobre`) segue "Premium em breve".

**Calibração sob demanda (8.20; regra 11.24):** `ficha_predio`, `vendas_predio` e `comparaveis` ganham o campo `calibracao: { situacao, mensagem }` quando o prédio tem planta com área só estimada. `situacao` = `na_fila` (entrou ou já estava na fila), `coletado` (pesquisado em anúncios nos últimos 90 dias, sem metragem melhor) ou `estimada` (chave do painel ou limite da conta). Sem planta estimada, o campo não aparece.

### 13.3 Schema de extração dos anúncios

Desde o épico 8.15, o schema abaixo é a saída estruturada pedida à Claude API sobre o markdown da página (todos os campos anuláveis). Nos editais de leilão, as páginas de lote continuam com a extração JSON do Firecrawl.

```json
{
  "type": "object",
  "properties": {
    "tipo_pagina": { "type": "string", "enum": ["anuncio", "pagina_condominio", "outro"] },
    "logradouro": { "type": "string" },
    "numero": { "type": "integer" },
    "nome_condominio": { "type": "string" },
    "finalidade": { "type": "string", "enum": ["venda", "aluguel"] },
    "area_privativa_m2": { "type": "number", "description": "área útil ou privativa; nunca área total" },
    "area_privativa_min_m2": { "type": "number" },
    "area_privativa_max_m2": { "type": "number" },
    "quartos": { "type": "integer" },
    "vagas": { "type": "integer" },
    "andar": { "type": "integer" },
    "preco": { "type": "number" }
  }
}
```

Na coleta de leilões, `tipo_pagina` aceita também o valor `edital_leilao`, e o schema ganha `complemento`, `matricula`, `area_total_m2`, `valor_avaliacao`, `data_leilao` e `links_documentos` (lista de URLs de PDF).

Páginas com `tipo_pagina = "outro"` são descartadas. Se o texto traz "área total" e "área privativa/útil", só a privativa/útil é aceita. Isso vai no prompt da extração e é verificado por teste com uma página de exemplo salva.

---

### 13.4 Schema de extração de PDF (Claude API)

O prompt instrui a extrair **apenas** os campos abaixo e a não transcrever nomes, documentos de pessoas ou qualquer outro trecho. A resposta passa por um filtro que descarta chaves fora da lista antes do insert.

```json
{
  "type": "object",
  "properties": {
    "origem_documento": { "type": "string", "enum": ["edital", "laudo", "matricula", "outro"] },
    "logradouro": { "type": "string" },
    "numero": { "type": "integer" },
    "complemento": { "type": "string" },
    "matricula": { "type": "string" },
    "cartorio": { "type": "string" },
    "area_privativa_m2": { "type": "number" },
    "area_comum_m2": { "type": "number" },
    "area_total_m2": { "type": "number" },
    "fracao_ideal": { "type": "number" },
    "vagas": { "type": "integer" },
    "vagas_vinculadas_area": { "type": "boolean" },
    "valor_avaliacao": { "type": "number" },
    "data_leilao": { "type": "string", "format": "date" }
  },
  "required": ["origem_documento"]
}
```

Documento com `origem_documento = "outro"` ou sem nenhuma área é descartado.

---

## 15. Copy e tom de voz

Português claro, sem jargão. Mensagens fixas:

| Situação | Texto |
|---|---|
| MCP sem chave/chave inválida | "Chave de API inválida ou revogada." |
| MCP fora da cobertura | "Este endereço não está na base do Fechou por Quanto, que hoje cobre Perdizes, Pompeia, Pinheiros, Vila Madalena, Alto de Pinheiros, Alto da Lapa, Higienópolis, Jardins, Cerqueira César, Itaim Bibi, Moema, Vila Nova Conceição, Brooklin, Campo Belo, República, Santa Cecília, Vila Mariana e Paraíso." (a lista sai de `packages/ingestao/src/config/bairros.ts`) |
| MCP e site sem número (regra 11.5) | "Não achamos o prédio. Digite a rua e o número, por exemplo: Rua João Ramalho, 586." (quando o texto não tem número e nada foi achado) |
| MCP prédio na fila de calibração (11.24) | "A área privativa deste prédio ainda é estimada. Ele entrou na fila de calibração; a metragem pode estar atualizada em cerca de 2 horas." |
| MCP prédio já pesquisado (11.24) | "A área privativa deste prédio ainda é estimada. Ele foi pesquisado em anúncios em dd/mm/aaaa e não há metragem melhor por enquanto." (sem a data conhecida: "…pesquisado em anúncios recentemente…") |
| MCP prédio com área estimada, sem fila (11.24) | "A área privativa deste prédio ainda é estimada." |
| MCP sem vendas para avaliar (11.25) | "Ainda não há vendas suficientes da mesma planta, do mesmo prédio ou de prédios parecidos do bairro para estimar o preço deste apartamento. A ferramenta vendas_predio mostra as vendas registradas." |
| MCP avaliação sem área (11.25) | "O prédio ainda não tem área privativa em nenhuma planta. A ferramenta avaliar_apartamento aceita a área privativa do apartamento (area_privativa)." |
| MCP aviso da avaliação (11.25) | "Estimativa de mercado feita com vendas reais registradas no ITBI, corrigidas pelo IPCA. Não é laudo nem avaliação técnica (NBR 14653)." |
| Calculadora: rua não achada (11.34) | "Não achamos esta rua nos bairros cobertos. Confira o nome, ou deixe a rua em branco e escolha o bairro." |
| Calculadora em texto: mais de um lugar (11.34) | "Há mais de um lugar com esse nome. Mostre as opções à pessoa e chame de novo com a escolhida. Nada foi contado na cota." |
| Calculadora: poucas vendas na rua (11.34) | "A rua tem poucas vendas registradas desse tamanho, então a conta usou o bairro todo." |
| Calculadora: sem vendas (11.34) | "Ainda não há vendas suficientes de apartamentos parecidos para calcular um preço. Este cálculo não contou." |
| MCP prédio sem vendas no período | "Nenhuma venda registrada neste prédio no período. A ferramenta comparaveis mostra vendas parecidas no bairro." (antes "Use a ferramenta comparaveis…"; o diretório de conectores do Claude reprova textos que dão ordens ao modelo, 30/11/2026) |
| Painel sem perfil | "Acesso não autorizado. Fale com o administrador do Fechou por Quanto." |
| Lista vazia de revisão | "Nada para revisar agora." |
| Chave criada | "Copie a chave agora. Ela não será mostrada de novo." |
| MCP no limite de uso (11.22) | "Limite de uso atingido. Tente de novo em N segundos." (ou "N minutos" a partir de 2 min) |
| Login: falha no Google | "Não foi possível entrar com o Google. Tente de novo." |
| Login: cadastros pausados (11.21) | "Os cadastros novos estão pausados por hoje. Tente de novo amanhã." |
| Login: conta bloqueada | "Esta conta está bloqueada. Fale com o administrador do Fechou por Quanto." |
| Consentimento | "<cliente> quer acessar o Fechou por Quanto"; "Poderá: buscar prédios e consultar vendas, fichas, comparáveis e o m² dos bairros cobertos."; "Não poderá: alterar dados nem ver qualquer informação pessoal." |
| Teste do site: endereço inválido | "Digite o endereço do prédio, com rua e número (3 a 200 caracteres)." |
| Teste do site: robô | "Não conseguimos confirmar que você não é um robô. Recarregue a página e tente de novo." |
| Teste do site: limite (11.23) | "O teste no site é de um prédio por pessoa. Para consultar outros, conecte o Fechou por Quanto no seu assistente: é grátis e leva três minutos." |
| Teste do site: convite | "Essas são as três vendas mais recentes. No seu assistente você vê todas, compara prédios e pergunta do seu jeito." |
| Pedido OAuth inválido | "Pedido de conexão inválido. Volte ao seu assistente e comece a conexão de novo." |

Rótulos dos selos no painel e no MCP: Confirmada, Calibrada, Indicativa, Estimada, Sem dado.

---

## 16. Direção visual

- **Navegação: menu lateral estilo App Store Connect.** Grupos com título em negrito escuro e caixa normal (nunca MAIÚSCULAS): **Base** (Visão geral, Prédios), **Qualidade** (Fila de revisão, Evidências sem vínculo), **Operação** (Execuções, Chaves de API, Pagamentos do Premium). Itens indentados sob o grupo, sem marcador. Traço fino (hairline) entre os grupos. Um item ativo por vez, com o texto na cor primária e uma pílula clara da mesma cor ao fundo. No rodapé, o e-mail do usuário, "Sair" e um selo discreto de ambiente (dev/prod).
- **Cor primária:** azul (`#0071E3`). **Cores semânticas, só para selos:** Confirmada verde escuro (com a fonte indicada: "revisão" ou "edital"), Calibrada verde, Indicativa âmbar, Estimada cinza-azulado, Sem dado cinza claro. Nenhuma outra coisa usa essas cores.
- Fundo branco, texto quase preto (`#1D1D1F`), hairlines em vez de bordas pesadas, cantos arredondados suaves, espaçamento generoso. Tipografia: Inter.
- Tabelas densas para listas (Prédios, Vendas), cards só na Visão geral.
- Valores em reais e m² com separador brasileiro (R$ 1.630.000; 94 m²; R$ 17.340/m²).
- Sem marca da empresa nem logotipo próprio no MVP (produto interno).
- **Livre para o agente:** ícones, gráficos da visão geral (barra empilhada simples por selo), modo escuro (opcional).

---

## 17. Requisitos não-funcionais

| Item | Alvo |
|---|---|
| Ingestão de um ano do ITBI | ≤ 15 min no GitHub Actions (runner padrão) |
| Ingestão do IPTU | ≤ 45 min |
| Calibração completa | ≤ 10 min |
| Resposta do MCP | p95 ≤ 1,5 s por ferramenta |
| Painel: abrir ficha do prédio | ≤ 2 s |
| Volume esperado | ~6 mil prédios, ~150 mil unidades, ~80 mil guias (2021–2026), ~10 mil anúncios/ano, algumas centenas de editais/ano |
| Armazenamento | caber no plano Supabase Pro (8 GB); os brutos ficam no Storage com retenção de 2 versões por fonte/ano |
| Custo Firecrawl | teto por execução em `FIRECRAWL_MAX_CREDITOS_EXECUCAO` (padrão 600). Anúncios (8.15): busca de 2 créditos + 1 crédito por página, ~6 por prédio (no máximo 7). Busca pelo nome do condomínio (8.16): 2 créditos + 1 por página nova, uma vez por prédio com planta indicativa; resultados filtrados antes do scrape não custam nada |
| Custo Claude API (leilões e anúncios) | leilões: teto de PDFs por execução em `CLAUDE_MAX_DOCUMENTOS_EXECUCAO` (padrão 150). Anúncios: teto próprio de páginas em `ANUNCIO_MAX_PAGINAS_EXECUCAO` (padrão 150); Haiku, ~4 mil tokens de entrada por página, menos de US$ 0,01 |
| Navegadores | Chrome, Safari e Edge, versões atuais; desktop (≥ 1280 px); celular só leitura |
| Idioma | pt-BR |
| Acessibilidade | contraste AA; foco visível; selos com texto, não só cor |

---

## 18. Convenções de código, documentação e estrutura do repositório

### 18.1 Guardrails executáveis

| Regra | Origem | Mecanismo |
|---|---|---|
| Credencial de serviço do Supabase, token do GitHub e chave do Firecrawl nunca em código de cliente do painel | 6.3, 20 | Hook `guard-secrets.sh` |
| Migration versionada não se edita | 7.5 | Hook `guard-migrations.sh` |
| Em correção de bug, teste não se edita | 22.1 | Hook `guard-tests.sh` (modo `.claude/fix-mode`) |
| Advisors do Supabase após cada migration | 20 | Hook `remind-advisors.sh` |
| A coleta só grava os campos permitidos de anúncio e de edital, e nenhum PDF é gravado | 0.4, 20 | Hook `guard-coleta.sh` (em `packages/ingestao/src/anuncios/` e `leiloes/`: bloqueia campos de foto, contato, corretor, descrição, nome, CPF/CNPJ e devedor, e escrita de arquivo) |
| Critérios de aceite, matriz de permissões, regras 11.x | 5, 8, 11 | `REVIEW.md` + subagente `verifier` |
| Convenções de idioma e comentários | 18.2 | `CLAUDE.md` |

### 18.2 Convenções
- **Idioma:** banco em português `snake_case`; código, variáveis e arquivos em inglês. Os tipos gerados do banco (`packages/db/src/types.ts`, via `supabase gen types`) mantêm os nomes em português.
- **Comentários obrigatórios:** toda função, rotina, rota, trigger e política com cabeçalho em português (o que faz, o que recebe, o que devolve, regra do spec com número). Lógica não óbvia com comentário inline citando a regra (`// regra 11.15: distribui vagas pela matrícula mais próxima`).
- **Números do spec no código:** limites (3%, 12%, 60%, 8 plantas, 150 prédios, 90 dias…) ficam em `packages/ingestao/src/config/regras.ts`, um por constante, com o número da regra no comentário. Nenhum número mágico espalhado.

### 18.3 Estrutura
```
m2-real/
  apps/web/                    Next.js (painel + /api/mcp)
    src/app/(painel)/...       telas da seção 10
    src/app/api/mcp/route.ts   servidor MCP
    src/app/api/...            rotas da 13.1
    src/server/                acesso ao banco com service role (só servidor)
    src/features/<tela>/       componentes + hooks + tipos por tela
  packages/ingestao/src/
    itbi/  iptu/  anuncios/  leiloes/  calibracao/  bairros/  config/  shared/
    cli.ts                     ponto de entrada: tsx src/cli.ts <rotina>
  packages/db/                 tipos gerados e cliente
  supabase/migrations/  supabase/seed/
  .github/workflows/           ingestao-itbi.yml, ingestao-iptu.yml, coleta-anuncios.yml, coleta-leiloes.yml, ci.yml
  plans/                       planos aprovados por épico
  CLAUDE.md  README.md  REVIEW.md  DOCUMENTACAO-TECNICA.md  schema.sql
```

### 18.4 Variáveis de ambiente

| Variável | Onde | Pública? |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | web | sim |
| `SUPABASE_SERVICE_ROLE_KEY` | web (servidor), Actions | **secreta** |
| `GITHUB_TOKEN_DISPATCH`, `GITHUB_REPO` | web (servidor) | **secreta** / não |
| `FIRECRAWL_API_KEY` | Actions | **secreta** |
| `FIRECRAWL_MAX_CREDITOS_EXECUCAO` | Actions | não (leilões; anúncios, se `ANUNCIO_MAX_CREDITOS_EXECUCAO` faltar) |
| `ANUNCIO_MAX_CREDITOS_EXECUCAO`, `ANUNCIO_MAX_PAGINAS_EXECUCAO` | Actions | não (8.15: tetos da coleta de anúncios) |
| `ANTHROPIC_API_KEY` | Actions | **secreta** |
| `CLAUDE_MAX_DOCUMENTOS_EXECUCAO`, `LEILAO_MAX_ALVOS_EXECUCAO` | Actions | não |
| `LEILAO_DOMINIOS` | Actions | não (allowlist, assunção A10) |
| `ITBI_PAGINA_URL` | Actions | não (padrão: página da Fazenda) |
| `IPTU_ARQUIVO_URL` | Actions | não (opcional; vazio = ler do Storage) |
| reservadas: `ONR_API_KEY` (28.2) | — | secreta |

### 18.5 Documentação viva
- `schema.sql` na raiz, gerado do banco (`supabase db dump --schema-only`) a cada migration.
- `README.md`: setup local, variáveis, como rodar migrations e cada rotina (`npm run ingestao -- itbi 2025`).
- `CLAUDE.md` (cabe numa página): convenções, mapa da arquitetura, comandos com exemplo de saída saudável, pegadinhas. Quando o agente errar a mesma coisa duas vezes, a correção entra em "Pegadinhas". Pegadinhas iniciais:
  - vaga é vendida em guia separada (11.15);
  - a área da guia é a do IPTU, não a privativa;
  - as abas do ITBI têm 28 ou 29 colunas: ler pelo nome do cabeçalho;
  - 40% das guias vêm sem bairro (11.2).
- `DOCUMENTACAO-TECNICA.md` (seção 19), atualizada no mesmo commit de qualquer mudança de schema, regra ou tela.

---

## 19. Documento de documentação técnica

Ao fim da implementação, o agente gera `DOCUMENTACAO-TECNICA.md` em português, descrevendo o sistema **como ficou**, nesta ordem:
1. Modelo de dados explicado: cada tabela, o que cada coluna significa no negócio e os valores dos enums.
2. Relacionamentos, com cardinalidade em linguagem de negócio ("um prédio tem várias plantas; cada apartamento pertence a uma planta").
3. Regras no banco: nome exato de cada trigger, função e política, tabela, quando dispara e o que faz.
4. Mapa tela → tabelas (lidas, escritas, funções usadas), e ferramenta MCP → tabelas.
5. Lógica das funcionalidades por tela e de cada rotina de ingestão: o que valida, grava e calcula, onde, e o que aparece em caso de erro.
6. Divergências em relação ao spec, com o porquê.

Regra: toda mudança de schema, regra ou tela atualiza este documento no mesmo commit.

---

## 20. Privacidade, segurança e conformidade

- **Dados pessoais:** o ITBI publicado não traz nomes. A base do IPTU pode trazer nome do contribuinte, que **não é lido nem gravado** (a coluna é ignorada no parser, com teste). Dos anúncios não se guardam corretor, telefone, e-mail, fotos nem descrição. Com isso, o sistema não trata dado pessoal identificável; a matrícula e o SQL são dados do imóvel.
- **Editais de leilão:** editais, laudos e matrículas trazem nomes, CPF e situação de dívida de pessoas. O PDF é lido só em memória, enviado à Claude API para extrair os campos da 13.4 e descartado. Nada além desses campos é gravado; o link fica como referência. A extração pede explicitamente para não transcrever dados de pessoas, e um filtro de chaves garante isso antes do insert (hook `guard-coleta.sh` e teste do 8.5.1). Conferir os termos de uso de dados da API comercial da Anthropic antes de ir para produção.
- **Uso de páginas de terceiros:** coleta pontual por endereço, nos três domínios da allowlist, com limite por execução, respeitando o `robots.txt` (o Firecrawl respeita por padrão; não desligar), sem burlar bloqueio nem login. Guarda-se o link da origem. Se algum domínio pedir para parar, ele sai da allowlist (variável de configuração).
- **Licença dos dados públicos:** os dados do IPTU no GeoSampa são publicados em formato aberto sob licença livre (Decreto 56.701/2015). O ITBI é publicado pela Secretaria da Fazenda. Citar as duas fontes em toda resposta do MCP (13.2).
- **Segredos:** credencial de serviço, token do GitHub, chave do Firecrawl e chave da Claude API só no servidor (Vercel, rotas) e nos segredos do Actions. Hook `guard-secrets.sh`.
- **RLS** em todas as tabelas (6.4); o MCP lê pelo servidor depois de validar a chave.
- **Supabase:** rodar `get_advisors` (security e performance) depois de cada DDL; nenhum alerta crítico pendente.
- **Teste do site (8.13):** o IP do visitante vai ao Turnstile da Cloudflare só para checar robô e nunca é guardado. O banco guarda só o HMAC do IP (com `SESSION_SECRET`) e o prédio consultado, apagados na primeira limpeza depois de 30 dias (regra 11.23). O evento do Visão de Produto usa os 12 primeiros caracteres desse HMAC.
- **Retenção:** brutos no Storage, 2 versões por fonte/ano; anúncios com mais de 3 anos são apagados pelo pipeline (a calibração que eles geraram fica em `calibracoes`).

---

## 21. Métricas de sucesso

| Métrica | Alvo | Prazo |
|---|---|---|
| Cobertura (vendas dos últimos 24 meses com área `calibrada` ou `confirmada`) em Pinheiros, Itaim Bibi e Jardins | ≥ 70% | 3 meses após o épico 8.6 |
| Cobertura nos 18 bairros, somados | ≥ 55% | 3 meses após o épico 8.6 |
| Erro da área calibrada por anúncios contra o gabarito dos editais de leilão (plantas que têm os dois) | mediana ≤ 3% | a cada calibração |
| Plantas com selo `confirmada` vindo de edital | ≥ 150 nos 18 bairros | 6 meses após o épico 8.5.1 |
| Respostas do MCP que devolvem m² com selo `estimada` ou melhor | ≥ 90% das consultas sobre prédios dos 18 bairros | 3 meses após o épico 8.9 |

**Eventos de produto (épico 8.12; decisão do usuário em 23/11/2026).** Vão para o Visão de Produto, o produto de analytics da DabLab (`POST {VISAO_INGEST_URL}` com `x-api-key: VISAO_API_KEY`), depois da resposta e sem nunca atrasá-la. Sem essas variáveis, nada é enviado.

| Evento | Quando | `distinct_id` | Tela | Propriedades |
|---|---|---|---|---|
| `fechou_por_quanto_primeira_conexao` | a pessoa entra com o Google pela primeira vez (conta nova) | e-mail da conta | Entrar com Google | nenhuma |
| `fechou_por_quanto_teste_site` | cada busca no "Teste aqui" do site (8.13) | `anon_<12 primeiros caracteres do HMAC do IP>` | Site | `encontrou`, `permitido`, `vendas` (quantidade) |
| `fechou_por_quanto_pergunta` | cada consulta de um assistente a uma ferramenta (`tools/call`); uma pergunta pode gerar mais de uma | e-mail da conta (token OAuth) ou `chave_<id>` (chave do painel) | MCP | `ferramenta`, `credencial` (`oauth`/`chave`), `cliente` (nome do app: Claude, ChatGPT…) |

O catálogo é fechado: o endereço, o texto da pergunta e os argumentos da ferramenta nunca saem. O nome do app (`cliente`) vem do registro dinâmico OAuth, limitado a 100 caracteres. A política de privacidade (`/privacidade`) informa esses eventos, e o e-mail como identificador; a seção 20 vale com essa ressalva. O uso operacional continua no banco: `execucoes_ingestao`, `cobertura_bairros`, `ultimo_uso_em` e `m2_uso_mcp`.

---

## 22. Estratégia de teste

**Automatizados (Vitest):**
- Regras 11.2, 11.3, 11.5, 11.7, 11.8, 11.9, 11.10, 11.12, 11.14, 11.15, 11.16 com fixtures pequenas.
- **T1, fixture real:** guias de 2025 da Joaquim Antunes, 577 e da Caiubi, 324:

| Prédio | Data | Unidade | Apartamento (R$) | Vaga (R$) | Total esperado (R$) |
|---|---|---|---|---|---|
| Joaquim Antunes, 577 | 15/07/2025 | Apto 72 | 1.256.081,09 | 43.918,91 | 1.300.000,00 |
| Joaquim Antunes, 577 | 30/07/2025 | Apto 14 | 1.130.000,00 | 100.000,00 | 1.230.000,00 |
| Joaquim Antunes, 577 | 14/11/2025 | Apto 11 | 1.390.000,00 | 240.000,00 | 1.630.000,00 |
| Caiubi, 324 | 29/08/2025 | AP 24 | 762.600,00 | — | 762.600,00 |

- **T2, calibração:** planta de 132 m² com 2 anúncios de 94 m² e 95 m² → `calibrada`, área 94,5, fator 0,716. Com um terceiro anúncio de 107 m² (fora de 3%) → continua `calibrada` pela mediana, desde que ≥ 2 concordem.
- RLS: testes SQL com `set role` para `anon`, `authenticated` sem perfil e admin.
- Parser do IPTU: a coluna de nome do contribuinte nunca chega ao insert.
- Coleta: o filtro de domínios e o filtro de campos permitidos.
- Leilões: extração do laudo da Rua Canário, 906 (fixture), filtro de dados pessoais, não persistência do PDF e casamento por matrícula (regra 11.20).

**Manuais:** fluxo do painel (login, revisão, chave), teste do MCP pelo cliente de exemplo e por um Claude conectado.

### 22.1 Loop de verificação
- Comandos únicos (raiz): `npm run typecheck`, `npm test`, `npm run build`. Banco: `npm run db:test` (testes de RLS e funções).
- Nenhum épico é declarado pronto sem colar a saída dos quatro comandos e o relatório do `verifier`.
- Critério por épico: os critérios da seção 8 do épico, cada um com evidência.
- Bug se corrige com teste primeiro: escrever o teste que reproduz o bug, ver falhar, commitar, `touch .claude/fix-mode`, corrigir o código, `rm .claude/fix-mode`.
- UI: com ferramenta de navegador disponível, capturar cada tela e comparar com o design aprovado no Claude Design.
- **Regra de ouro (no `CLAUDE.md`):** se um teste falhar, corrija o código, não o teste; nunca pule nem apague teste que falha.

---

## 23. Riscos e mitigação

| Risco | Impacto | Prob. | Mitigação |
|---|---|---|---|
| PV2: download do IPTU exige interação no GeoSampa | Alto (épico 8.2 parado) | Média | Caminho alternativo de upload manual para `brutos/iptu/<ano>.csv` no Storage; a rotina lê de lá |
| PV1: site da prefeitura bloqueia o IP do GitHub Actions | Alto | Baixa | Retentativas; fallback igual ao do IPTU (upload manual da planilha) |
| Mudança de layout da planilha do ITBI (colunas renomeadas) | Médio | Média | Leitura pelo nome do cabeçalho com mapa de sinônimos; execução falha com mensagem clara se faltar coluna obrigatória |
| Portais bloqueiam ou mudam termos | Alto (calibração para) | Média | Allowlist configurável; limite por execução; sem burlar bloqueio; o fator de referência mantém os prédios estimados |
| Anúncio com área errada (área total no lugar da útil) | Médio | Alta | Regra 11.9 exige concordância de ≥ 2; regra 11.12 de coerência; fila de revisão |
| Prédios antigos com poucos anúncios → cobertura baixa em Perdizes | Médio | Alta | Prioridade de coleta (11.13) por volume de vendas; páginas de condomínio; meta de cobertura por bairro (21) |
| Agrupamento por condomínio do IPTU junta dois prédios do mesmo condomínio com plantas iguais | Baixo | Média | Plantas agrupam por área; se necessário, separar por número do imóvel (pergunta P3) |
| Vagas inclusas distorcem o m² entre prédios | Médio | Alta | `vagas_inclusas_area` devolvido em toda resposta (11.18); desconto de vagas no roadmap |
| Custo do Firecrawl sobe | Baixo | Média | Teto por execução; recoleta só a cada 90 dias |
| Dado pessoal de edital vaza para o banco | Alto (LGPD) | Média | PDF só em memória; schema fechado; filtro de chaves; hook `guard-coleta.sh`; teste com documento real |
| Poucos editais nos prédios antigos priorizados | Médio | Alta | Os editais complementam os anúncios, não os substituem; incluir as guias de arrematação e de consolidação fiduciária como alvos (11.19); medir pela métrica da seção 21 |
| PDF escaneado ilegível ou matrícula com muitas averbações confunde a extração | Médio | Média | Exigir área privativa explícita; edital divergente vai para revisão (11.9); a área de edital só vale casada à unidade |
| Sites de leilão exigem login ou bloqueiam (PV4) | Médio | Média | Allowlist configurável; site com login fica fora |

---

## 24. Assunções declaradas

**Assunção não revisada vira verdade no minuto em que o agente começa a programar.**

| # | Assunção | Por quê | Se discordar |
|---|---|---|---|
| A1 | Nome definitivo "Fechou por Quanto" (domínio principal `fechouporquanto.com.br`). O repositório, as pastas, os pacotes e o banco continuam com `m2-real` / `m2_` | Nome escolhido na v1.2; os identificadores técnicos não mudam para não mexer em banco, deploys e variáveis | Trocar os identificadores técnicos exige migration nova e renomear os projetos Supabase e Vercel |
| A2 | Histórico do ITBI a partir de 2021 | 5 anos dão vendas suficientes por prédio sem pesar no banco | Dá para voltar a 2006; aumenta volume e tempo |
| A3 | Só apartamentos residenciais entram nas análises | Foco da tese | As outras guias já ficam gravadas |
| A4 | Coleta em 3 domínios: Lopes, Loft e Attria (a Attria entrou em 01/12/2026: no teste com 4 prédios, as páginas de condomínio e de imóvel trazem endereço com número e área útil exata; as listagens dela são descartadas antes do scrape. A DreamCasa ficou de fora: a busca só devolve listagens de rua, com vários prédios por página. O QuintoAndar saiu em 01/12/2026: nas rodadas de 30/11, 406 das 854 páginas lidas eram dele e só 4 deram área exata casada a uma planta, contra 55 em 293 da Loft e 22 em 155 da Lopes) | Foram os que apareceram com páginas de condomínio e área útil nos testes | Acrescente domínios na allowlist |
| A5 | Firecrawl para busca e leitura das páginas; extração dos anúncios pela Claude API (8.15) | Já usado pelo usuário; a extração do Firecrawl custava 5 vezes mais por página | Trocar o Firecrawl exige reescrever a busca e a leitura em `anuncios/` |
| A6 | Limiares: 3% (planta e concordância), 8% (indicativa), 12% (casamento), 10% (coerência), 8 plantas (grupo de fator), 0,6–1,6 (fora da curva) | Tirados da análise dos dois prédios e de bom senso; ajustáveis em `config/regras.ts` | Ajustar depois de ver a fila de revisão real |
| A7 | Prédio = mesmo setor + quadra + número de condomínio, com ≥ 4 apartamentos | É como o IPTU agrupa condomínios; ≥ 4 tira casas geminadas | Ver P3 |
| A8 | Admin no painel; clientes MCP entram com Google pelo OAuth (revista em 23/11/2026, épico 8.10) | A chave manual impedia qualquer pessoa de instalar o MCP sozinha | Planos pagos continuam no 28.5 |
| A10 | Allowlist inicial de leilões: `venda-imoveis.caixa.gov.br`, `portalzuk.com.br`, `megaleiloes.com.br`, `sodresantoro.com.br`, `frazaoleiloes.com.br`, `biasileiloes.com.br`, `lancejudicial.com.br` | Leiloeiros conhecidos com atuação em São Paulo; não conferi se todos publicam PDFs sem login | Ajuste em `LEILAO_DOMINIOS` depois do primeiro teste |
| A11 | Edital casado à unidade vale como `confirmada` | É documento oficial (matrícula ou laudo); fica abaixo só da revisão manual | Se preferir um selo próprio ("oficial"), é um valor novo no enum `selo_area` |
| A9 | Supabase Pro | O plano gratuito (500 MB) fica apertado com unidades + guias + brutos | Dá para começar no gratuito sem os brutos no Storage |

---

## 25. Perguntas abertas

O agente de código deve **perguntar em vez de assumir** quando cruzar com estes itens.

| # | Pergunta | Quem decide | Até quando |
|---|---|---|---|
| P1 | Entra orçamento para dados do cartório (ONR) como auditoria por amostra ou para preço registrado? | Alexandre | Antes de planejar a v2 |
| P2 | O m² devolvido ao agente deve descontar um valor estimado das vagas inclusas? Se sim, de onde vem o valor da vaga (vendas de vagas separadas do mesmo bairro?) | Alexandre | Antes do épico 8.9 |
| P3 | Condomínios com mais de uma torre e números diferentes devem virar um prédio ou vários? | Alexandre | Durante o épico 8.2, depois de ver os casos reais |
| P4 | O selo `indicativa` (1 evidência) deve entrar no indicador de cobertura? | Alexandre | Antes do épico 8.7 |

---

## 26. Definition of Done

- [ ] Épicos 8.0 a 8.9, incluindo o 8.5.1, com todos os critérios cumpridos, saída dos comandos colada e `verifier` sem item "não cumprido".
- [ ] Banco em português `snake_case`, sem tabela ou coluna fora do padrão.
- [ ] Todas as rotinas, triggers, funções e políticas comentadas com a regra que implementam.
- [ ] Limiares das regras em `config/regras.ts`, sem números mágicos.
- [ ] Advisors do Supabase rodados após a última DDL, sem alerta crítico.
- [ ] Guardrails do Anexo B instalados e cada hook testado uma vez.
- [ ] Os 5 workflows rodando no GitHub Actions, com uma execução concluída de cada.
- [ ] Indicador de cobertura calculado para os 18 bairros.
- [ ] MCP conectado a um Claude e respondendo às 5 ferramentas.
- [ ] `plans/` com o plano aprovado de cada épico, consistente com o código.
- [ ] `DOCUMENTACAO-TECNICA.md` gerado e conferido; `CLAUDE.md` e `README.md` em dia; `schema.sql` atualizado.

---

## 27. Próximos passos operacionais

1. Revisar as seções 24 e 25.
2. Criar o projeto Supabase (Pro) e o repositório `m2-real` no GitHub.
3. Conferir à mão o download do IPTU no GeoSampa (PV2) e anotar a URL.
4. Gerar as telas no Claude Design com `prompt-design-m2-real.md` e salvar em `design/`.
5. Colar o prompt de implementação no Claude Code.
6. Depois do épico 8.3, olhar os números de 2025 contra os da análise (critério do 8.3).

---

## 28. Roadmap: próximas releases

**28.1 Editais de leilão: movido para o MVP na versão 1.1 (épico 8.5.1, regras 11.19 e 11.20).** Texto original preservado: Coletar editais de leilão judicial e bancário dos 10 bairros (os sites publicam a matrícula e às vezes um laudo com área privativa). Extrair área privativa, vagas e endereço por OCR/LLM, casar com a planta e dar selo `confirmada` com fonte própria (`edital_leilao`, novo valor do enum `fonte_dado`). O próprio ITBI aponta os casos: natureza "4.Arrematação". Exemplo encontrado: laudo de um apartamento na Rua Canário, 906, apto 52, com 184,32 m² privativos e 2 vagas.

**28.2 Cartório (ONR).** O Provimento CNJ 195/2025 (art. 343-J do Provimento 149/2023) criou a informação eletrônica de transações registradas, com data, preço, fração, tipo, matrícula e endereço, cobrada por transação (o menor valor entre uma pesquisa e 1/20 da certidão digital). Usos: auditoria mensal por amostra (medir o erro da base) e preço registrado para outras cidades. Depende de P1.

**28.3 Modelo do fator.** Substituir a mediana por grupo (11.10) por um modelo com ano, padrão, pavimentos, área do terreno, número de unidades e vagas, treinado nas plantas calibradas, com intervalo de erro por prédio.

**28.4 Expansão geográfica.** Novos bairros de São Paulo (basta incluir na tabela `bairros` e em `config/bairros.ts`; Moema, Vila Nova Conceição, Brooklin e Campo Belo entraram no 8.14) e, depois, Rio de Janeiro (ITBI do Rio via transparência), BH e Porto Alegre.

**28.5 Produto externo.** Planos por chave de API com preço fixo e página pública. (Perfis de cliente e limites de uso gratuitos foram antecipados no 8.10. O relatório do imóvel entrou no 8.26 como teaser do Premium; a assinatura pelo Asaas entrou no 8.27 (regra 11.30), a carteira e o radar para o 8.28, o comparativo e a mensagem ao cliente para o 8.29. Validação periódica do CRECI em lote: só por um caminho permitido, como API ou convênio com o COFECI.)

**28.6 Preço pedido x preço fechado: antecipado no épico 8.21 (regra 11.25).** Texto original preservado: Usar os anúncios de venda coletados para medir, por prédio, a diferença entre o preço pedido e o fechado.

**28.7 Desconto de vagas.** Depende de P2.

**28.8 Plano pago do Firecrawl (backlog; decisão adiada pelo usuário em 26/11/2026).** Hoje, no plano gratuito, a coleta usa 1.000 créditos/mês divididos com o otcb e o Prelo, com teto de 50 créditos por execução semanal em anúncios e em leilões (`FIRECRAWL_MAX_CREDITOS_EXECUCAO`). Com 18 bairros, mais prédios disputam o mesmo teto, e a área privativa (e com ela as medianas de m², 11.10 e 11.17) demora mais para aparecer. O plano Hobby (R$ 106/mês, 5.000 créditos; busca a 2 créditos, página a 1; 1.000 créditos extras por R$ 28) permitiria subir o teto para ~200 por execução e calibrar cerca de quatro vezes mais rápido. Só a variável muda; nenhum código. Gatilho para decidir: quando as medianas por bairro forem prioridade de produto. **Atualização do épico 8.15 (27/11/2026):** a coleta de anúncios passou a ler só o markdown (1 crédito por página) e a extrair os campos com o Claude. O custo caiu de ~23 para ~6 créditos por prédio. No plano gratuito, os 50 créditos semanais passam de ~2 para ~8 prédios por rodada. Com o Hobby e ~4.000 créditos/mês para a coleta (1.000 ficam para outros usos), seriam ~600 a 650 prédios por mês, o que já encosta no teto de 150 prédios por rodada semanal (8.5): os prédios com 50% das vendas (942) em ~1,5 mês, os com 80% (2.696) em ~4,5 meses e todos os 5.763 com venda em ~9 a 10 meses. Para isso, além de `FIRECRAWL_MAX_CREDITOS_EXECUCAO` (~1.000 por rodada semanal), é preciso subir `CLAUDE_MAX_DOCUMENTOS_EXECUCAO` para ~700 (150 prédios × até 5 páginas; o padrão de 150 páginas dá ~35 prédios por rodada). Essa variável hoje vale também para os PDFs de leilão, que usam o Sonnet e custam mais; separar o teto por rotina é uma decisão a tomar junto. **Decisão (27/11/2026):** o usuário assinou o Hobby e pediu os tetos separados. Os anúncios ganharam `ANUNCIO_MAX_CREDITOS_EXECUCAO` = 800 e `ANUNCIO_MAX_PAGINAS_EXECUCAO` = 700. São 3.200 créditos num mês de 4 segundas e 4.000 num de 5. Os leilões continuam em `FIRECRAWL_MAX_CREDITOS_EXECUCAO` = 50 e `CLAUDE_MAX_DOCUMENTOS_EXECUCAO` = 150. Com ~7 créditos por prédio, são ~115 prédios por rodada e ~500 por mês: os prédios com 50% das vendas em ~2 meses e os com 80% em ~5,5 meses. **Partida da calibração (épico 8.16, 29/11/2026):** a 1ª rodada com o Hobby (103 prédios, 409 páginas) rendeu 33 plantas indicativas e 1 calibrada. Os prédios de 4+ plantas, escolhidos pelas vendas, não rendem nada sem fator de referência, e a partida da 11.13 passa a coletar primeiro os de 1 ou 2 plantas até nascerem os fatores (8 calibradas por grupo). Depois disso, com as plantas Estimada, a ordem volta a ser a das vendas. **Fim da coleta semanal (épico 8.20, 01/12/2026):** a rodada semanal automática de anúncios foi desligada; os créditos do Hobby passam a ir para a fila de calibração sob demanda (regra 11.24, até 150 créditos em 24 h, ~4.500 por mês), e a `coleta-anuncios` fica manual para rodadas avulsas.

**28.9 Comparáveis para PTAM (backlog; ideia de 23/12/2026, aguardando demanda).** Um corretor perguntou, num comentário do Instagram, se o Fechou por Quanto tem o PTAM (Parecer Técnico de Avaliação Mercadológica, Resolução COFECI 1.066/2007). O PTAM só pode ser assinado por corretor inscrito no CNAI, então o Fechou por Quanto não o emite. A ideia é um relatório no formato da amostra de comparáveis do parecer (vendas registradas no ITBI no prédio e na vizinhança, com data, valor, m² privativo e selo de área), para o corretor anexar ao PTAM que ele assina, no lugar dos preços de anúncio. Gatilho para decidir (usuário, 23/12/2026): mais corretores pedirem o mesmo.

**Épico 8.17 (30/11/2026): ligação incremental e limite do MCP por conta.** A rodada de 29/11 (129 prédios pelo endereço, 19 buscas pelo nome, 799 créditos) levou as plantas a 61 calibradas, 116 indicativas e 22.933 estimadas, com 5 grupos de fator de referência. A calibração automática, porém, falhava toda vez no 1º passo: a ligação tardia cruzava as ~92 mil guias sem unidade com as ~403 mil unidades e passava dos 8 s. Ela passou a ser incremental (9.2). No mesmo épico, o limite do MCP (11.22) passou a ser por conta, com 60 chamadas por dia e 10 por minuto, para que ninguém multiplique o limite reconectando assistentes nem automatize cópias da base.

**Épico 8.18 (30/11/2026): categorias de conta do MCP.** A pedido do usuário, as contas de cliente MCP ganharam categoria: Básico (padrão, 60 chamadas por dia), Pro (600 por dia, concedido pelo admin no painel, sem pagamento por enquanto) e Admin (sem limite, só a conta do responsável de produto). O limite por minuto é 30 nas duas categorias com teto. O Pro não é anunciado no site.

**Épico 8.38 (02/01/2027): calculadora de venda dentro da IA.** O usuário pediu uma calculadora de estimativa de venda como a de outros portais, aberta na conversa por MCP App ("a proposta do app é ser tudo via MCP"). O caminho principal é a estimativa geral, só com rua ou bairro e tamanho; o prédio e o apartamento são opcionais e deixam a conta mais específica. Entra a regra 11.34, com cota por mês (3 no Básico, 30 no Pro). As telas do chat (calculadora e formulário do relatório) passam a usar a paleta da marca no post do Instagram (decisão do usuário). Muda o contrato do MCP, mas no Claude não é preciso reconectar (teste de 02/01/2027: o Claude e o Muse buscam a lista nova sozinhos; o ChatGPT guarda a lista e só a troca com o Refresh da conexão, no computador (documentação da OpenAI), ou com uma versão nova do plugin revisada); o formulário do relatório continua respondendo também no endereço antigo. Plano em `plans/8.38-calculadora-de-venda.md`.

**Épico 8.37 (01/01/2027): Rua Atibaia em Perdizes.** O usuário perguntou pela Rua Atibaia, que o mercado chama de Perdizes, e ela não estava na base: o CEP 01235-010 é Pacaembu para os Correios e não cabia em nenhum prefixo. A medição no IPTU 2026 passou a rodar na nuvem (comando `medir-iptu`, workflow manual `medicao-iptu`, só leitura) e mostrou que o Pacaembu é quase todo de casas: os prefixos com o nome têm zero apartamentos, menos o 01235 (205 apartamentos, campo PERDIZES 170, PACAEMBU 66) e o 01236 (R. Gustavo Teixeira). Decisão do usuário: em vez de um bairro Pacaembu, os prefixos 01235 e 01236 entram em Perdizes, e o nome PACAEMBU casa com Perdizes dentro dos prefixos dele. Continuam 18 bairros; o contrato do MCP não muda. Plano em `plans/8.37-pacaembu.md`.

**Épico 8.36 (26/12/2026): prédios tombados por bairro.** Depois da primeira carga de tombamento, o usuário pediu a lista dos prédios tombados de cada bairro. Ela entra na resposta da `m2_bairro` (campo `tombados`), com as vendas de cada prédio na janela da consulta, sem ferramenta nova e sem mudar o contrato do MCP. Na carga de 14/12/2026: República 29 prédios com registro, Pinheiros 28, Santa Cecília 26, Vila Mariana 18, Higienópolis 16, Cerqueira César 14, Perdizes 3 e Jardins 1. Plano em `plans/8.36-tombados-por-bairro.md`.

**Épico 8.35 (26/12/2026): nome, ano e autoria conferidos e tombamento.** O usuário trouxe, de outro chat, erros nas histórias: a Av. Higienópolis, 938 (Bretagne) aparecia como "Edifício Califórnia Gardens" e a Av. Paulista, 1195 (Saint Honoré) como "Edifício Saint Thomas", porque o nome era o mais frequente nos anúncios, mesmo de um anúncio só; e o ano era o do IPTU, que registra reformas (o Piauí aparecia com 1970; a obra é de 1952). Entram a regra 11.32 (registro conferido com nome, autoria e anos, primeiro; nome dos anúncios só com 2+ que concordam) e a 11.33 (tombamento pela camada de bens tombados do GeoSampa, ligada por setor, quadra e condomínio). Os primeiros conferidos são os prédios da lista do usuário, pelos livros "Prédios de São Paulo"; o Esther foi confirmado pelo endereço que a camada de tombamento dá ao condomínio (Praça da República, 64, 76 e 80). Na primeira leitura da camada (dados de 14/12/2026, 6.410 registros), 135 prédios da base casaram, 123 tombados. A pergunta "quais prédios do Artacho Jurado tiveram venda este ano?" se responde pela lista `predios_conferidos` da `sobre` e pela `vendas_predio`, sem ferramenta nova. O texto da cobertura da `sobre` foi corrigido: a conta usa só os selos Confirmada e Calibrada. Nada disso muda o contrato do MCP. Plano em `plans/8.35-predios-conferidos-e-tombamento.md`.

**Épico 8.34 (26/12/2026): planilhas da SSP pelo Supabase.** Desde 26/12/2026 o portal da SSP-SP recusa conexões dos servidores do GitHub Actions (três tentativas da carga de ocorrências falharam ao conectar; o portal responde a outros provedores). A carga continua no GitHub, mas o download passou a ter um plano B: o workflow tenta o portal por 30 s e, se não conectar, chama a função `m2-ssp-espelho` do Supabase, que alcança o portal, copia a planilha em partes de 40 MB para `m2_brutos/ssp/` e devolve quantas partes gravou; o workflow junta as partes e segue igual. Nada muda na leitura nem na regra 11.28. A função só aceita a chave de serviço (a legada ou uma `sb_secret_`; correção de 01/01/2027) e só os quatro nomes de arquivo que a carga usa. Plano em `plans/8.34-ssp-pelo-supabase.md`.

**Épico 8.33 (26/12/2026): bairro novo sem reconectar.** Ao conectar, os assistentes guardam as instruções do servidor e os schemas das ferramentas; até o 8.32, os dois traziam a lista de bairros (texto e enum da `m2_bairro`), e todo bairro novo obrigava a reconectar, sem que o usuário tivesse como avisar quem usa. Decisão do usuário: tirar a lista do contrato. As instruções dizem que a lista atual está no `sobre`, o campo `bairro` da `m2_bairro` virou texto conferido no servidor (o erro lista os slugs aceitos) e o `sobre` passou a devolver `slugs_bairros`. Um teste em `contrato.test.ts` falha se um nome ou slug de bairro, ou a contagem, voltar ao contrato. A mudança mexe no contrato uma última vez; depois dela, bairro novo não pede reconexão. No mesmo PR, o exemplo de endereço do `buscar_predio` deixou de ser um endereço pessoal. Plano em `plans/8.33-bairro-sem-reconectar.md`.

**Épico 8.32 (26/12/2026): Vila Mariana e Paraíso.** A pedido do usuário, a cobertura passou a 18 bairros. Por decisão dele, Jardim Vila Mariana e Chácara Klabin entram como Vila Mariana. Os prefixos de CEP foram medidos no IPTU 2026 com o critério do 8.19 (o nome do bairro novo tem ao menos 10 imóveis no prefixo e não perde para um vizinho não coberto) e cobrem 88% dos imóveis com nome de Vila Mariana e 81% dos de Paraíso; ficam de fora Vila Clementino, Aclimação, Saúde e o "Paraíso" do lado da Paulista e da Bela Vista. Os dois bairros dividem prefixos, e o campo de nome decide (11.2). Escolas e comércio já cobrem a cidade inteira; os prédios novos ganham coordenadas pela carga do Censo, e as ocorrências são recontadas. Plano em `plans/8.32-vila-mariana-paraiso.md`.

**Épico 8.19 (30/11/2026): República e Santa Cecília.** A pedido do usuário, a cobertura passou a 16 bairros. Por decisão dele, Vila Buarque entra como República e Campos Elíseos como Santa Cecília. Como o IPTU chama quase todo o centro de "CENTRO", essa grafia conta como República só nos CEPs em que os nomes República/Vila Buarque superam os da Sé, da Luz e de Santa Efigênia; o resto fica fora.

**Épico 8.21 (11/12/2026): avaliação do apartamento e história do prédio.** Depois da análise de um concorrente com MCP, o usuário pediu a avaliação de um apartamento específico (saiu do anti-escopo a restrição "não emite valor de um imóvel específico"), a correção pelo IPCA, a liquidez, o preço pedido x fechado e um resumo para WhatsApp. Pediu também que as respostas contem a história do prédio ("o meu produto está charmoso; tenho uma pegada de contar história, falar dos prédios"): nome, idade, vendas registradas, maior venda e valorização. O diferencial sobre o concorrente, que converte a área do IPTU por um fator único, é a área privativa por planta com selo e as vendas da mesma planta.

**Épico 8.22 (17/12/2026): entorno do prédio pelo Censo 2022.** Depois da pesquisa dos dados públicos do IBGE, o usuário pediu o Censo por setor censitário para contar quem mora em volta do prédio. O setor sozinho é pequeno demais (o da Rua Camburiu, 651 tem 253 moradores), então o entorno soma os setores num raio de 500 m (24 setores e 6.764 moradores no Camburiu). Com os 8.256 prédios de 17/12/2026, 71,1% ligam pelo endereço exato no CNEFE e cerca de 89% com os métodos seguintes. Renda não vem nos agregados por setor; domicílios vagos ficaram fora por decisão do usuário. Plano em `plans/8.22-censo-entorno.md`.

**Épico 8.23 (17/12/2026): escolas e comércio perto do prédio.** Depois do entorno, o usuário pediu o que há por perto. Escolas vêm do Censo Escolar do INEP e comércio do CNPJ da Receita (o CNEFE foi medido e descartado: escolas repetidas, sem rede, e comércio misturado com loja vaga e escritório); os dois são localizados pelo CNEFE. Raios de 1 km para escolas e 500 m para comércio; nome e rede das escolas mais próximas e comércio atualizado todo mês, por decisão do usuário. Plano em `plans/8.23-escolas-comercio.md`.

**Épico 8.24 (18/12/2026): ocorrências registradas perto do prédio.** O usuário perguntou por estatística pública de segurança de ruas e bairros. As planilhas da SSP-SP trazem cada boletim com posição; medidas (jan–out/2026, cidade), 87% dos crimes e 92% dos celulares têm coordenada válida. Por decisão do usuário, a resposta mostra o dado cru com a fonte, sem enfeite: "o Fechou não é um site de vendas, é um site de dados". Plano em `plans/8.24-ocorrencias.md`.

**Épico 8.25 (18/12/2026): nome do comércio perto do prédio.** O usuário notou que não dava para perguntar o nome dos supermercados e padarias perto de um prédio: no 8.23 o comércio era só contado, sem nome, para não gravar nome de pessoa (razão social de MEI). Agora vem o nome fantasia dos 3 mais próximos de cada grupo, sem o de firma de uma pessoa só (natureza jurídica pelo arquivo Empresas da Receita), e o raio do comércio caiu de 500 m para 300 m, por decisão do usuário. Plano em `plans/8.25-nomes-comercio.md`.
**Épico 8.30 (21/12/2026): Vitrine IA.** Depois de analisar a FindEstate, que prepara o catálogo de imobiliárias para as IAs, o usuário pediu um produto para corretores e imobiliárias: um MCP com a marca de quem anuncia, com as vendas reais do prédio em cada imóvel (desligáveis), mantido conversando com o ChatGPT, Claude, Muse ou qualquer IA ou por um painel. Sem cliente ainda, a Vitrine IA é lançada como oferta: a página `/vitrine-ia` com os planos (R$ 60 e R$ 300 por mês) e o formulário de interesse. O resto (MCP por vitrine, gestão e painel) seria construído quando o primeiro cliente topasse. **Estacionada em 22/12/2026** (decisão do usuário): sem self-service, o setup manual e o suporte tendem a dar mais trabalho do que receita; a página, o formulário e o link do rodapé saíram do ar. Plano em `plans/8.30-vitrine-ia.md`.

**Épico 8.31 (25/12/2026): mais comércio e serviços perto do prédio.** O usuário perguntou se dava para saber, por exemplo, as papelarias mais próximas. O comércio da regra 11.27 só tinha cinco grupos; entram mais doze, pelo CNAE principal da mesma carga mensal da Receita, a até 300 m: papelarias, bancas de jornal, açougues, pet shops, veterinários, lavanderias, salões de beleza, chaveiros, clínicas, laboratórios, postos de combustível e agências bancárias. Creche fica de fora (já sai do Censo Escolar). Hospital entrou a até 1 km e saiu no mesmo dia ("tira o hospital"): o CNAE de atendimento hospitalar é usado também por firmas de médicos. Sem ferramenta nova: tudo vem na `vizinhanca` da `ficha_predio` e da `avaliar_apartamento`, e no relatório nos grupos "Saúde" e "Serviços". Muda a descrição da `ficha_predio` (quem não reconectar o MCP recebe os grupos novos assim mesmo). Plano em `plans/8.31-comercio-servicos.md`.

Correção da busca (19/12/2026): o usuário pesquisou o Conjunto Nacional (Av. Paulista, 2073) e recebeu "fora da cobertura", embora o prédio estivesse na base pelo endereço do IPTU (Rua Augusta, 1819). Na produção, 140 dos 8.256 prédios têm vendas declaradas por outra rua (978 de 111.703 guias). A regra 11.5 passou a aceitar o endereço das vendas que aparece em pelo menos 2 guias do prédio (migration `20261219010000_m2_busca_endereco_vendas.sql`; teste `250_busca_endereco_vendas`).

**Épico 8.20 (01/12/2026): calibração sob demanda.** Com ~40 plantas de área exata por rodada semanal, cobrir os ~8.000 prédios com venda levaria anos, e boa parte do crédito ia para prédios que ninguém consulta. A pedido do usuário, a coleta semanal automática de anúncios foi desligada (fica manual) e o prédio consultado pelo MCP com área estimada entra numa fila (regra 11.24), coletada de hora em hora; a resposta avisa que a metragem pode estar atualizada em cerca de 2 horas. Antes, no mesmo dia, o QuintoAndar saiu da coleta (406 de 854 páginas, 4 áreas úteis) e a Attria entrou (A4); o Chaves na Mão ficou de fora (os termos de uso proíbem coleta automatizada). A saúde (O2) passou a aceitar rotina sob demanda, sem cobrança de atraso; a calibração é cobrada a cada 35 dias. Cada execução passou a registrar os créditos do Firecrawl (`creditos_firecrawl`).

---

## 29. Protocolo de mudanças incrementais

1. Commit de checkpoint antes de qualquer mudança.
2. Não colar o spec inteiro de novo: só o trecho novo ou um spec adicional da feature.
3. Escrever a instrução como diff: o projeto existe e funciona.
4. Dizer nominalmente o que **não** muda.
5. Pedir o plano em plan mode (arquivos, ordem, testes), aprovar e commitar em `plans/<feature>.md`. Bug: o plano começa pelo teste que reproduz a falha.
6. Revisar o `git diff` contra o plano; reverter o que passou do escopo.
7. Atualizar `DOCUMENTACAO-TECNICA.md` (e `CLAUDE.md`, se for o caso) no mesmo commit.

Modelo de prompt:
```
O Fechou por Quanto já está implementado e funcionando (ver spec.md e DOCUMENTACAO-TECNICA.md).
Quero esta mudança: <descrição ou trecho do spec adicional>.
Não altere: <telas/rotinas/tabelas que não mudam>.
Antes de codar, entre em plan mode, me mostre o plano (arquivos, ordem, testes) e,
depois de aprovado, salve em plans/<feature>.md. Rode typecheck, test, build e db:test,
cole as saídas, acione o verifier e atualize a DOCUMENTACAO-TECNICA.md no mesmo commit.
```

---

## Anexo: Fontes (consultadas em 20/11/2026)

- Prefeitura de São Paulo, Secretaria da Fazenda: Dados das Transações Imobiliárias com recolhimento de ITBI. https://prefeitura.sp.gov.br/fazenda/w/acesso_a_informacao/31501
- GeoSampa, metadados do IPTU (TPCL / IPTU-EG, atualização anual, dicionário de dados). https://metadados.geosampa.prefeitura.sp.gov.br/geonetwork/srv/api/records/b971efa1-aad5-42f3-ad28-18f1f4efe270
- Gestão Urbana SP: base do IPTU em formato aberto no GeoSampa. https://gestaourbana.prefeitura.sp.gov.br/noticias/prefeitura-disponibiliza-base-do-iptu-em-formato-aberto-no-geosampa/
- Decreto 56.701/2015 (disponibilização do cadastro fiscal). https://prefeitura.sp.gov.br/web/licenciamento/w/disponibiliza%C3%A7%C3%A3o-do-cadastro-fiscal
- Vercel `mcp-handler` 2.x. https://github.com/vercel/mcp-handler e https://vercel.com/changelog/latest-mcp-spec-now-supported-in-mcp-handler
- Provimento CNJ 149/2023, art. 343-J (incluído pelo Provimento CNJ 195/2025). https://www.legjur.com/legislacao/art/out_2026020900001492023-343-J
- Lopes, página do Condomínio Edifício Mondrian (R. Joaquim Antunes, 577). https://www.lopes.com.br/condominios/sp/sao-paulo/pinheiros/REC37887/condominio-edificio-mondrian-r-joaquim-antunes-577
- Bel Radar Pro (referência de mercado). https://bel.vc/belradar-pro
- Análise própria da planilha "GUIAS DE ITBI PAGAS (28012026)" (2025), 20/11/2026.
- IBGE, Censo Demográfico 2022: agregados por setores censitários (CSV) e dicionário de dados, consultados em 17/12/2026. https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios/
- IBGE, Cadastro Nacional de Endereços para Fins Estatísticos (CNEFE) 2022, município de São Paulo, consultado em 17/12/2026. https://ftp.ibge.gov.br/Cadastro_Nacional_de_Enderecos_para_Fins_Estatisticos/Censo_Demografico_2022/Arquivos_CNEFE/
- INEP, microdados do Censo Escolar 2024 (educação básica), consultados em 17/12/2026. https://download.inep.gov.br/dados_abertos/microdados_censo_escolar_2024.zip
- Receita Federal, dados abertos do CNPJ (Estabelecimentos, dez/2026) e layout dos arquivos, consultados em 17/12/2026. https://arquivos.receitafederal.gov.br/
- Secretaria da Segurança Pública de SP, Transparência: SPDadosCriminais e CelularesSubtraidos (2025 e 2026) com o dicionário de campos das próprias planilhas, consultados em 18/12/2026. https://www.portal.ssp.sp.gov.br/assets/estatistica/transparencia/ (pastas spDados e baseDados/celularesSub)

---

## Anexo B: Kit de guardrails do Claude Code

### `.claude/settings.json`
```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Write|Edit",
        "hooks": [
          { "type": "command", "command": "\"$CLAUDE_PROJECT_DIR\"/.claude/hooks/guard-secrets.sh" },
          { "type": "command", "command": "\"$CLAUDE_PROJECT_DIR\"/.claude/hooks/guard-migrations.sh" },
          { "type": "command", "command": "\"$CLAUDE_PROJECT_DIR\"/.claude/hooks/guard-tests.sh" },
          { "type": "command", "command": "\"$CLAUDE_PROJECT_DIR\"/.claude/hooks/guard-coleta.sh" }
        ]
      }
    ],
    "PostToolUse": [
      {
        "matcher": "Write|Edit",
        "hooks": [
          { "type": "command", "command": "\"$CLAUDE_PROJECT_DIR\"/.claude/hooks/remind-advisors.sh" }
        ]
      }
    ]
  }
}
```

### `.claude/hooks/guard-secrets.sh`
```bash
#!/bin/bash
# Bloqueia credencial privilegiada em código que roda no navegador (painel).
# Implementa as seções 6.3 e 20: service role, token do GitHub e chave do Firecrawl só no servidor.
command -v jq >/dev/null || { echo "Guardrail inativo: jq não está instalado. Instale o jq (brew install jq) antes de continuar." >&2; exit 2; }
input=$(cat)
path=$(echo "$input" | jq -r '.tool_input.file_path // empty')
content=$(echo "$input" | jq -r '.tool_input.content // .tool_input.new_string // empty')

# Código de cliente do painel: telas e features. src/server/ e src/app/api/ são servidor e ficam liberados.
case "$path" in
  */apps/web/src/app/\(painel\)/*|*/apps/web/src/features/*|*/apps/web/src/components/*) ;;
  *) exit 0 ;;
esac

if echo "$content" | grep -qE 'SUPABASE_SERVICE_ROLE_KEY|service_role|GITHUB_TOKEN_DISPATCH|FIRECRAWL_API_KEY|ANTHROPIC_API_KEY'; then
  echo "Bloqueado: credencial privilegiada em código de cliente (seções 6.3 e 20). Mova a operação para apps/web/src/server/ ou para uma rota em src/app/api/ e chame-a do cliente." >&2
  exit 2
fi
# Arquivo de cliente marcado com 'use client' não pode importar o acesso de servidor.
if echo "$content" | grep -q "use client" && echo "$content" | grep -qE "from ['\"].*server/"; then
  echo "Bloqueado: componente 'use client' importando src/server/ (seção 20). Use uma rota de API ou server action." >&2
  exit 2
fi
exit 0
```

### `.claude/hooks/guard-migrations.sh`
```bash
#!/bin/bash
# Impede editar migration já versionada; mudança de schema vira migration nova (seção 7.5).
command -v jq >/dev/null || { echo "Guardrail inativo: jq não está instalado. Instale o jq (brew install jq) antes de continuar." >&2; exit 2; }
input=$(cat)
path=$(echo "$input" | jq -r '.tool_input.file_path // empty')
case "$path" in
  */supabase/migrations/*) ;;
  *) exit 0 ;;
esac
rel="${path#"$CLAUDE_PROJECT_DIR"/}"
if git -C "$CLAUDE_PROJECT_DIR" ls-files --error-unmatch "$rel" >/dev/null 2>&1; then
  echo "Bloqueado: $rel já está versionada. Não se edita migration aplicada; crie uma nova migration com a alteração (seção 7.5)." >&2
  exit 2
fi
exit 0
```

### `.claude/hooks/guard-tests.sh`
```bash
#!/bin/bash
# Em correção de bug (arquivo .claude/fix-mode presente), impede editar testes (seção 22.1).
[ -f "$CLAUDE_PROJECT_DIR/.claude/fix-mode" ] || exit 0
command -v jq >/dev/null || { echo "Guardrail inativo: jq não está instalado. Instale o jq (brew install jq) antes de continuar." >&2; exit 2; }
input=$(cat)
path=$(echo "$input" | jq -r '.tool_input.file_path // empty')
case "$path" in
  *.test.ts|*.test.tsx|*.spec.ts|*/__tests__/*|*/tests/*|*/supabase/tests/*|*/fixtures/*)
    echo "Bloqueado: modo de correção ativo (.claude/fix-mode). Corrija o código, não o teste (seção 22.1). Se o teste estiver errado de fato, pare e explique ao humano." >&2
    exit 2 ;;
esac
exit 0
```

### `.claude/hooks/guard-coleta.sh`
```bash
#!/bin/bash
# Garante a coleta mínima de anúncios e editais (princípio 4 e seção 20): nenhum campo pessoal ou de conteúdo, nenhum PDF gravado.
command -v jq >/dev/null || { echo "Guardrail inativo: jq não está instalado. Instale o jq (brew install jq) antes de continuar." >&2; exit 2; }
input=$(cat)
path=$(echo "$input" | jq -r '.tool_input.file_path // empty')
content=$(echo "$input" | jq -r '.tool_input.content // .tool_input.new_string // empty')
case "$path" in
  */packages/ingestao/src/anuncios/*|*/packages/ingestao/src/leiloes/*) ;;
  *) exit 0 ;;
esac
# Ignora arquivos de teste, que podem citar os termos para provar que são filtrados.
case "$path" in *.test.ts) exit 0 ;; esac
if echo "$content" | grep -qiE '\b(foto|fotos|imagem|imagens|telefone|whatsapp|email|e-mail|corretor|creci|descricao|description|photos|phone|nome_proprietario|nome_devedor|cpf|cnpj|devedor|executado|proprietario|estado_civil)\b'; then
  echo "Bloqueado: a coleta só pode gravar os campos das tabelas anuncios e editais_leilao (seção 7.2, princípio 4 e seção 20). Remova campos de foto, contato, corretor, descrição ou dados de pessoas." >&2
  exit 2
fi
# PDF de leilão só em memória (seção 20).
if echo "$content" | grep -qE 'writeFile|createWriteStream|\.upload\('; then
  echo "Bloqueado: documentos de leilão não podem ser gravados em disco nem no Storage (seção 20). Processe o PDF em memória e descarte." >&2
  exit 2
fi
exit 0
```

### `.claude/hooks/remind-advisors.sh`
```bash
#!/bin/bash
# Depois de escrever uma migration, lembra de rodar os advisors do Supabase (seção 20).
command -v jq >/dev/null || { echo "Guardrail inativo: jq não está instalado. Instale o jq (brew install jq) antes de continuar." >&2; exit 2; }
input=$(cat)
path=$(echo "$input" | jq -r '.tool_input.file_path // empty')
case "$path" in
  */supabase/migrations/*)
    echo "Migration escrita. Depois de aplicá-la, rode get_advisors (security e performance), resolva alertas críticos e regenere o schema.sql (seções 18.5 e 20)." >&2
    exit 2 ;;
esac
exit 0
```

### `.claude/agents/verifier.md`
```markdown
---
name: verifier
description: Confere em contexto limpo se o épico implementado cumpre os critérios de aceite do spec do Fechou por Quanto. Use ao terminar cada épico, antes de declarar pronto.
tools: Bash, Read, Grep
---
Você verifica; não corrige nada.

1. Leia no spec.md a seção 8.X do épico indicado, a matriz de permissões (seção 5), as políticas (6.4) e as regras da seção 11 que o épico toca.
2. Leia o plano em plans/ correspondente e o git diff do épico.
3. Rode npm run typecheck, npm test, npm run build e npm run db:test e guarde a saída.
4. Para cada critério de aceite, responda: cumprido / não cumprido / não verificável, sempre com evidência (saída de comando ou arquivo:linha).
5. Confira se os limiares usados no código vêm de packages/ingestao/src/config/regras.ts e batem com a seção 11.
6. Para telas e rotas tocadas, confira se só o admin acessa (seção 5) e se nenhuma credencial privilegiada chega ao cliente.
7. Liste divergências entre o diff e o plano.

Termine com uma linha: PRONTO ou NÃO PRONTO, e os itens que impedem.
```

### `REVIEW.md`
```markdown
# Instruções de revisão (Fechou por Quanto)

## Passes
Marque cada achado com o passe:
- Bugs: erro de lógica, caso de borda quebrado (vaga sem apartamento, guia sem bairro, prédio de uma planta), regressão.
- Segurança: matriz da seção 5 e políticas da 6.4 respeitadas; service role, token do GitHub, chave do Firecrawl e chave da Claude API só no servidor; coleta só com os campos de `anuncios` e `editais_leilao`; nenhum PDF de leilão persistido; nenhum dado de pessoa (princípio 4, seção 20).
- Conformidade: bate com spec.md (épicos da seção 8, regras da seção 11), com o plano em plans/ e com a seção 18: banco em português snake_case, rotinas comentadas com a regra, limiares em config/regras.ts.

## O que é Importante
O que quebra comportamento, devolve m² sem selo, vaza segredo ou viola regra do spec. Estilo e nome são detalhe.

## Limite de detalhes
No máximo cinco detalhes por revisão; resuma o resto como contagem.

## Não reportar
Arquivos gerados (types.ts, schema.sql) e o que o lint/CI já garante.
```
