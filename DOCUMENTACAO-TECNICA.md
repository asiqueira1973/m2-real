# Documentação técnica — Fechou por Quanto

**Atualizado em:** 23/11/2026 · **Spec:** versão 1.3 · **Regra da seção 19:** toda mudança de schema, regra de negócio ou tela atualiza este documento **no mesmo commit**.

Este documento descreve o sistema **como ficou** ao fim dos épicos 8.0 a 8.10 (`main` depois do PR #3). Fontes: `schema.sql`, as 16 migrations de `supabase/migrations/`, `packages/ingestao/src/**`, `apps/web/src/**`, `.github/workflows/*.yml` e os planos em `plans/`.

Visão rápida das peças:

| Peça | Onde | O que faz |
|---|---|---|
| Banco | Supabase (Postgres) — local (Docker) e o projeto remoto **BANCO DE TESTE** | 27 tabelas `m2_*`, 15 enums, 39 funções, 17 triggers, 23 políticas RLS (contagem do banco local em 18/12/2026, depois do 8.24) |
| Ingestão | `packages/ingestao/src/`, entrada em `cli.ts` | Rotinas `ingestao-iptu`, `ingestao-itbi`, `coleta-anuncios`, `coleta-leiloes`, `calibracao`, `coleta-fila` (8.20) e a `vigia` |
| Automação | `.github/workflows/` | Agenda as rotinas no GitHub Actions; CI |
| Painel | `apps/web/src/app/(auth)` e `(painel)` | Telas do admin (Next.js 16), leitura com a sessão do usuário (RLS) |
| MCP | `apps/web/src/app/api/mcp/route.ts` → `src/server/mcp/` | 5 ferramentas somente leitura para agentes, com token OAuth ou chave de API |
| OAuth do MCP | `apps/web/src/app/{.well-known,oauth,api/auth/google}` → `src/server/{oauth,auth}/` | Cadastro aberto com login Google, consentimento e token `fpq_mcp_…` (épico 8.10) |
| Páginas públicas | `apps/web/src/app/(publico)/{privacidade,termos}` | Textos legais exigidos pela tela de consentimento do Google |
| Brutos | Storage do Supabase (`m2_brutos`, local) ou Cloudflare R2 (`m2-brutos`, Actions/produção) | Arquivos de origem do IPTU e do ITBI, 2 versões por ano |

Nomenclatura: todo objeto do banco tem o prefixo `m2_` (divergência declarada, seção 6). Colunas e valores de enum seguem o spec. O nome visível do produto é **Fechou por Quanto**; identificadores técnicos continuam `m2-real` / `m2_`.

---

## 1. Modelo de dados

Convenções que valem para todas as tabelas, e por isso não se repetem abaixo:
- `criado_em timestamptz not null default now()` em todas.
- `atualizado_em timestamptz not null default now()` nas que mudam, mantido pelo trigger `m2_<tabela>_atualizado_em`. Não têm `atualizado_em`: as duas só de inserção (`m2_calibracoes` e `m2_cobertura_bairros`) e quatro tabelas do OAuth (`m2_oauth_clientes`, `m2_oauth_codigos`, `m2_tokens_mcp`, `m2_uso_mcp`), que só mudam por colunas de evento (`usado_em`, `revogado_em`, `ultimo_uso_em`, `chamadas`). O pgTAP `010_estrutura` confere `criado_em` em toda tabela `m2_` e o trigger em toda tabela com `atualizado_em`.
- `id uuid default gen_random_uuid()` como chave primária, exceto `m2_bairros` (smallint identity), `m2_perfis` (o id do usuário do Auth), `m2_oauth_codigos` (o hash do código) e `m2_uso_mcp` (chave composta `token_id` + `janela`).

### 1.1 Enums

| Enum | Valores | Significado |
|---|---|---|
| `m2_fonte_dado` | `itbi`, `iptu`, `anuncio`, `pagina_condominio`, `edital_leilao`, `revisao_manual`, `fator_referencia`, `calibracao` | De onde veio um dado (execução, área da planta, histórico). `calibracao` só é usado em `m2_execucoes_ingestao.fonte` (acréscimo do 8.4) |
| `m2_status_execucao` | `em_andamento`, `concluida`, `falhou`, `substituida` | Ciclo de vida de uma execução de rotina (seção 12) |
| `m2_tipo_unidade` | `apartamento`, `vaga`, `outro` | Classificação da unidade pelo uso do IPTU (regra 11.3) |
| `m2_selo_area` | `confirmada`, `calibrada`, `indicativa`, `estimada`, `sem_dado` | Confiança da área privativa (regra 11.9). Ordem do pior para o melhor usada no sistema: `sem_dado` < `estimada` < `indicativa` < `calibrada` < `confirmada`. Rótulos exibidos (seção 15): Confirmada, Calibrada, Indicativa, Estimada, Sem dado |
| `m2_status_casamento` | `casado_planta`, `casado_predio`, `ambiguo`, `sem_predio`, `descartado` | Vínculo de um anúncio (regra 11.8). `descartado` só por ação do admin |
| `m2_status_casamento_edital` | `casado_unidade`, `casado_predio`, `sem_predio`, `descartado` | Vínculo de um edital de leilão (regra 11.20). `descartado` só por ação do admin |
| `m2_finalidade_anuncio` | `venda`, `aluguel` | Finalidade do anúncio |
| `m2_origem_bairro` | `campo`, `cep`, `quadra`, `iptu` | Como o bairro da guia do ITBI foi definido (regra 11.2) |
| `m2_papel_usuario` | `admin` | Papel no painel (só existe um) |
| `m2_motivo_revisao` | `fator_incoerente`, `anuncios_divergentes`, `anuncio_ambiguo`, `planta_especial`, `venda_fora_da_curva`, `edital_divergente` | Por que um item está na fila de revisão. `anuncio_ambiguo` existe no enum mas a calibração não o grava (o anúncio ambíguo aparece em "Evidências sem vínculo"); `venda_fora_da_curva` não é gravado em planta, é o motivo que a fila atribui às vendas fora da curva |
| `m2_censo_metodo` | `endereco`, `numero_vizinho`, `logradouro`, `cep` | Como o prédio foi ligado ao setor censitário (regra 11.26; épico 8.22); também como a escola e a empresa foram localizadas (11.27; 8.23) |
| `m2_rede_escola` | `federal`, `estadual`, `municipal`, `particular` | Rede da escola, pelo `TP_DEPENDENCIA` (1 a 4) do INEP (regra 11.27) |
| `m2_grupo_comercio` | `mercado`, `padaria`, `farmacia`, `restaurante_bar`, `academia`; no 8.31, `papelaria`, `banca_jornal`, `acougue`, `pet_shop`, `veterinario`, `lavanderia`, `salao_beleza`, `chaveiro`, `hospital` (sem uso desde 25/12/2026), `clinica`, `laboratorio`, `posto_combustivel`, `banco` | Grupo do comércio pelo CNAE principal (`VIZINHANCA_CNAES`) |
| `m2_fonte_vizinhanca` | `escolas`, `comercios`, `ocorrencias`, `tombamento` | Fonte de uma carga da vizinhança (8.23; `ocorrencias` no 8.24; `tombamento` no 8.35) |

### 1.2 Tabelas

#### `m2_bairros` — os 18 bairros cobertos
Seed em `supabase/seed.sql` (tabela 11.2), idempotente por `slug`.

| Coluna | Tipo | Significado |
|---|---|---|
| `id` | smallint identity | Identificador do bairro |
| `nome` | text, unique | Nome de exibição ("Perdizes") |
| `slug` | text, unique, check `^[a-z0-9-]+$` | Identificador em URL e no MCP ("perdizes") |
| `prefixos_cep` | text[] | Prefixos de CEP aceitos para o bairro (regra 11.2). Ex.: Perdizes `050`, `0125` |
| `padroes_nome` | text[] | Regex aplicadas ao campo bairro já normalizado (regra 11.2) |
| `ativo` | boolean, default true | Bairro em uso (a montagem do IPTU e a atribuição de bairro do ITBI leem só os ativos) |

Bairros e prefixos: Perdizes (050, 0125), Pompeia (050), Pinheiros (054), Vila Madalena (054), Alto de Pinheiros (054), Alto da Lapa (050, 054), Higienópolis (012, 013), Jardins (014), Cerqueira César (013, 014, 0540), Itaim Bibi (045); os da zona sul (8.14; Vila Mariana e Paraíso, 8.32) e do centro (República e Santa Cecília, 8.19) usam prefixos de 5 dígitos, listados na tabela 11.2 do spec e nas migrations `20261126100000`, `20261201110000` e `20261226100000`. Vila Mariana e Paraíso dividem prefixos; o campo de nome decide.

#### `m2_perfis` — quem entra no painel
| Coluna | Tipo | Significado |
|---|---|---|
| `id` | uuid, pk, fk `auth.users` on delete cascade | O usuário do Supabase Auth |
| `email` | text | E-mail (usado como `autor` nas confirmações manuais) |
| `papel` | `m2_papel_usuario`, default `admin` | Papel |
| `ativo` | boolean, default true | Só perfil admin **ativo** entra (seção 6.1) |

Criado por `supabase/seed/primeiro_admin.sql` (o usuário precisa existir no Auth antes). Não há tela de gestão de usuários.

#### `m2_execucoes_ingestao` — uma linha por execução de rotina
| Coluna | Tipo | Significado |
|---|---|---|
| `fonte` | `m2_fonte_dado` | `iptu` (ingestao-iptu), `itbi` (ingestao-itbi), `anuncio` (coleta-anuncios), `edital_leilao` (coleta-leiloes), `calibracao` (calibracao) |
| `rotina` | text | Nome da rotina da seção 4.4 |
| `referencia` | text, nulo | Ano do ITBI ou exercício do IPTU ("2026"); nulo nas coletas e na calibração |
| `arquivo_url` | text, nulo | URL de origem do arquivo (ITBI baixado da página, IPTU por URL); nulo em carga de arquivo local ou do armazém |
| `arquivo_hash` | text, nulo | SHA-256 do arquivo (ITBI e IPTU). No ITBI, hash igual ao da última execução concluída do ano = "sem mudança" |
| `caminho_storage` | text, nulo | Caminho do bruto no armazém (`itbi/2025.xlsx`, `iptu/2026.zip`) |
| `status` | `m2_status_execucao`, default `em_andamento` | Situação (seção 12) |
| `linhas_lidas` / `linhas_gravadas` / `linhas_descartadas` | integer, default 0 | Contagens; o significado por rotina está na seção 5.10 |
| `mensagem_erro` | text, nulo | Mensagem quando `falhou` (até 2.000 caracteres); "tempo esgotado" quando expirou |
| `iniciada_em` | timestamptz | Início |
| `concluida_em` | timestamptz, nulo | Fim (também preenchido quando falha) |

#### `m2_predios` — condomínio residencial vertical, montado do IPTU
| Coluna | Tipo | Significado |
|---|---|---|
| `chave_predio` | text, unique | `setor-quadra-condominio` (regra 11.4), ex. `015-014-01-9`. O número de condomínio pode ter hífen |
| `setor`, `quadra` | char(3) | Os 3 + 3 primeiros dígitos do SQL |
| `numero_condominio` | text | Número de condomínio do IPTU, como veio |
| `bairro_id` | smallint, fk | Bairro do prédio (decidido pela lógica da 11.2 adaptada ao IPTU; seção 5.11) |
| `logradouro` | text | Logradouro normalizado (regra 11.5), o mais frequente entre os apartamentos |
| `numero` | integer, nulo | Número do imóvel mais frequente entre os apartamentos (exibição) |
| `numeros_imovel` | integer[], default `{}` | Todos os números de imóvel das unidades do condomínio (P3); a busca de endereço acha o prédio por qualquer um |
| `cep` | char(8) | CEP mais frequente dos apartamentos |
| `ano_construcao` | smallint, nulo | Ano (corrigido) mais frequente dos apartamentos |
| `qtd_pavimentos` | smallint, nulo | Maior número de pavimentos informado |
| `padrao_iptu` | text, nulo | Descrição do padrão de construção mais frequente |
| `total_unidades_residenciais` | integer, default 0 | Quantidade de apartamentos |
| `vagas_cadastro_proprio` | boolean, default false | Verdadeiro se o prédio tem ao menos uma unidade `vaga` (regra 11.6): a vaga é vendida em guia separada e não está na área do apartamento |
| `fator_predio` | numeric(5,3), nulo | Mediana dos fatores das plantas `indicativa`/`calibrada`/`confirmada`; nulo sem calibração |
| `prioridade_coleta` | integer, default 0 | Prioridade da coleta de anúncios (regra 11.13), recalculada a cada coleta |
| `ultima_coleta_em` | timestamptz, nulo | Última coleta de anúncios concluída para o prédio |
| `ultima_coleta_leilao_em` | timestamptz, nulo | Última busca em sites de leilão (regra 11.19) |
| `exercicio_iptu` | smallint | Exercício do IPTU que gerou o registro (o maior das unidades) |
| `censo_setor` | char(15), fk `m2_censo_setores` on delete set null, nulo | Setor censitário do prédio (regra 11.26) |
| `censo_metodo` | `m2_censo_metodo`, nulo | Como a ligação foi feita |
| `latitude`, `longitude` | numeric(9,6), nulo | Centro do prédio pelos endereços do CNEFE. Check `m2_predios_censo_completo`: setor, método e coordenadas vêm juntos ou ficam todos nulos |

#### `m2_plantas` — grupo de apartamentos de mesmo tamanho dentro de um prédio
| Coluna | Tipo | Significado |
|---|---|---|
| `predio_id` | uuid, fk | Prédio |
| `area_iptu_referencia` | numeric(10,2) | Mediana da área construída (IPTU) das unidades do grupo (regra 11.7) |
| `qtd_unidades` | integer | Quantos apartamentos têm essa planta |
| `area_privativa` | numeric(8,2), nulo | Área privativa (útil) calibrada; nula com `sem_dado` |
| `vagas_inclusas` | smallint, nulo | Vagas somadas à área do IPTU (0 quando o prédio tem vaga com cadastro próprio; senão das evidências; nulo se desconhecido) |
| `quartos` | smallint, nulo | Mediana dos quartos dos anúncios casados |
| `fator` | numeric(5,3), nulo | `area_privativa / area_iptu_referencia` |
| `selo` | `m2_selo_area`, default `sem_dado` | Confiança da área (regra 11.9) |
| `fonte_area` | `m2_fonte_dado`, nulo | De onde veio a área: `anuncio`, `pagina_condominio`, `edital_leilao`, `revisao_manual` ou `fator_referencia` |
| `faixa_erro_pct` | numeric(5,1), nulo | Faixa de erro em %, só no selo `estimada` (regra 11.10) |
| `especial` | boolean, default false | Provável cobertura, duplex ou unificada (regra 11.12) |
| `revisao_pendente` | boolean, default false | Planta na fila de revisão |
| `motivo_revisao` | `m2_motivo_revisao`, nulo | Um motivo por planta |

#### `m2_unidades` — uma linha por SQL (cadastro do IPTU) dentro de um prédio
| Coluna | Tipo | Significado |
|---|---|---|
| `sql` | char(11), unique | Número do contribuinte com zeros à esquerda |
| `predio_id` | uuid, fk | Prédio |
| `planta_id` | uuid, fk, nulo | Planta (só apartamentos; nulo para vagas e outros usos) |
| `tipo_unidade` | `m2_tipo_unidade` | Regra 11.3 |
| `complemento` | text, nulo | "APTO 72" |
| `uso_iptu` | text | Descrição do uso no IPTU |
| `area_construida` | numeric(10,2) | Área construída do IPTU (não é a privativa) |
| `fracao_ideal` | numeric(8,6), nulo | Fração ideal |
| `andar_inferido` | smallint, nulo | Andar tirado do complemento (regra 11.7, ver 5.11) |

#### `m2_transacoes` — uma guia de ITBI dos 18 bairros (todas as naturezas e usos)
| Coluna | Tipo | Significado |
|---|---|---|
| `hash_linha` | text, unique | SHA-256 dos valores originais da linha, unidos por `\|` (regra 11.1, idempotência) |
| `execucao_id` | uuid, fk | Execução que **gravou** a guia (uma guia "sem mudança" continua apontando para a carga original) |
| `sql` | char(11) | SQL da guia |
| `unidade_id`, `predio_id` | uuid, fk, nulos | Unidade e prédio do IPTU com o mesmo SQL; nulos se o SQL não existe no IPTU carregado (ligação tardia, seção 9.2) |
| `bairro_id` | smallint, fk | Bairro (regra 11.2) |
| `origem_bairro` | `m2_origem_bairro` | Passo da 11.2 que decidiu o bairro |
| `logradouro`, `numero`, `complemento`, `cep` | — | Endereço como veio na guia (CEP com 8 dígitos) |
| `natureza` | text | "1.Compra e venda" etc. |
| `eh_compra_venda` | boolean | Natureza começa com "1." |
| `data_transacao` | date | Data da transação |
| `mes_referencia` | date | 1º dia do mês da aba da planilha (mês de pagamento) |
| `valor_declarado` | numeric(14,2) | Valor declarado pelo contribuinte |
| `valor_venal_referencia` | numeric(14,2), nulo | Valor venal de referência **proporcional** |
| `base_calculo` | numeric(14,2), nulo | Base de cálculo adotada |
| `proporcao_transmitida` | numeric(6,4), nulo | Fração transmitida (a planilha traz %, gravada como fração: 100% → 1,0000) |
| `tipo_financiamento`, `valor_financiado` | text / numeric (default 0) | Financiamento |
| `cartorio`, `matricula` | text, nulos | Cartório e matrícula (só dígitos, sem zeros à esquerda) |
| `uso_iptu_guia` | text, nulo | **Descrição** do uso do IPTU na guia (não o código) |
| `area_construida_guia` | numeric(10,2), nulo | Área do IPTU informada na guia (construída, não privativa) |
| `fracao_ideal_guia` | numeric(8,6), nulo | Fração ideal da guia |
| `unidade_sem_cadastro_proprio` | boolean, default false | Regra 11.14: guia de unidade dentro de um SQL de lote inteiro; fica fora das vendas consolidadas |

#### `m2_vendas_consolidadas` — venda de apartamento com as vagas vendidas junto
Recalculada inteira a cada calibração (as linhas com `marcado_manual` são preservadas).

| Coluna | Tipo | Significado |
|---|---|---|
| `transacao_apartamento_id` | uuid, fk, unique | Guia do apartamento |
| `transacoes_vagas_ids` | uuid[], default `{}` | Guias de vaga agregadas (regra 11.15), sem FK (trade-off 7.7) |
| `predio_id`, `unidade_id` | uuid, fk | Prédio e unidade |
| `planta_id` | uuid, fk, nulo | Planta da unidade |
| `data_transacao` | date | Data da venda |
| `valor_apartamento` | numeric(14,2) | Valor declarado da guia do apartamento |
| `valor_vagas` | numeric(14,2), default 0 | Soma das guias de vaga agregadas |
| `valor_total` | numeric(14,2) | Apartamento + vagas |
| `qtd_vagas_separadas` | smallint, default 0 | Vagas agregadas (até 3) |
| `vagas_inclusas_area` | smallint, nulo | Copiado da planta: vagas já dentro da área |
| `area_privativa` | numeric(8,2), nulo | Área privativa da planta; nula com `sem_dado` |
| `selo_area` | `m2_selo_area` | Selo da planta no momento do cálculo (`sem_dado` se a unidade não tem planta) |
| `m2_privativo` | numeric(10,2), nulo | `valor_total / area_privativa` |
| `m2_iptu` | numeric(10,2) | `valor_apartamento / area_construida` da unidade |
| `fora_da_curva` | boolean, default false | Regra 11.16 |
| `marcado_manual` | boolean, default false | O admin forçou ou desfez o "fora da curva"; o pipeline mantém o valor do admin |

#### `m2_anuncios` — anúncio ou página de condomínio, só com os campos mínimos
| Coluna | Tipo | Significado |
|---|---|---|
| `url` | text, unique | Página coletada (recoleta atualiza a linha) |
| `dominio` | text | Domínio da allowlist (`lopes.com.br`, `quintoandar.com.br`, `loft.com.br`) |
| `fonte` | `m2_fonte_dado` | `anuncio` ou `pagina_condominio` |
| `execucao_id` | uuid, fk | Execução que gravou |
| `logradouro_extraido`, `numero_extraido`, `nome_condominio` | — | Endereço e nome extraídos |
| `finalidade` | `m2_finalidade_anuncio`, nulo | Venda ou aluguel |
| `area_privativa` | numeric(8,2), nulo | Área útil/privativa declarada (nunca a total) |
| `area_privativa_min` / `_max` | numeric(8,2), nulos | Faixa da página de condomínio ("70 a 89 m²") |
| `quartos`, `vagas`, `andar` | smallint, nulos | Atributos declarados |
| `preco_pedido` | numeric(14,2), nulo | Preço pedido |
| `predio_id` / `planta_id` | uuid, fk, nulos | Vínculo (regra 11.8) |
| `status_casamento` | `m2_status_casamento`, default `sem_predio` | Situação do vínculo |
| `confianca_casamento` | numeric(4,3), nulo | Similaridade do endereço (0–1); nula no vínculo manual |
| `casado_manual` | boolean, default false | O admin definiu o vínculo; o pipeline não altera mais a linha (regra 11.11) |
| `coletado_em` | timestamptz | Momento da coleta |

#### `m2_editais_leilao` — edital de leilão, só campos extraídos (o PDF não é guardado)
| Coluna | Tipo | Significado |
|---|---|---|
| `url` | text, unique | Página do lote |
| `url_documento` | text, nulo | PDF lido (edital, laudo ou matrícula); nulo se os dados vieram só da página |
| `dominio` | text | Site de leilão da allowlist |
| `execucao_id` | uuid, fk | Execução que gravou |
| `logradouro_extraido`, `numero_extraido`, `complemento_extraido` | — | Endereço da unidade |
| `matricula`, `cartorio` | text, nulos | Matrícula (dígitos) e cartório |
| `area_privativa`, `area_comum`, `area_total` | numeric(8,2), nulos | Áreas declaradas. A total menor que a privativa vira nula (coerência) |
| `fracao_ideal` | numeric(8,6), nulo | Fração ideal |
| `vagas` | smallint, nulo | Vagas |
| `vagas_vinculadas_area` | boolean, nulo | O documento diz que as vagas estão na área da unidade |
| `valor_avaliacao` | numeric(14,2), nulo | Valor de avaliação |
| `data_leilao` | date, nulo | 1ª praça |
| `origem_documento` | text | `pagina`, `edital`, `laudo` ou `matricula` |
| `predio_id` / `unidade_id` | uuid, fk, nulos | Vínculo (regra 11.20) |
| `status_casamento` | `m2_status_casamento_edital`, default `sem_predio` | Situação do vínculo |
| `casado_manual` | boolean, default false | O admin definiu o vínculo (regra 11.11) |
| `coletado_em` | timestamptz | Momento da coleta |

#### `m2_calibracoes` — histórico de toda mudança de área de uma planta (só inserção)
| Coluna | Tipo | Significado |
|---|---|---|
| `planta_id` | uuid, fk | Planta |
| `area_privativa`, `vagas_inclusas`, `fator` | nulos | Estado gravado (área nula quando a calibração apagou a área) |
| `selo` | `m2_selo_area` | Selo resultante |
| `fonte` | `m2_fonte_dado` | Fonte da área (quando a área é apagada, a fonte anterior da planta) |
| `anuncios_ids`, `editais_ids` | uuid[], default `{}` | Evidências usadas |
| `observacao` | text, nulo | Obrigatória na revisão manual |
| `autor` | text | `pipeline` ou e-mail do admin |

#### `m2_fatores_referencia` — fator típico por grupo (regra 11.10)
Substituída inteira a cada calibração. Unique (`bairro_id`, `decada_construcao`, `vagas_cadastro_proprio`) com `nulls not distinct`.

| Coluna | Tipo | Significado |
|---|---|---|
| `bairro_id` | smallint, fk, nulo | Bairro; nulo = os 18 bairros |
| `decada_construcao` | smallint, nulo | 1970, 1980…; nulo = todas |
| `vagas_cadastro_proprio` | boolean | Grupo de prédios com ou sem vaga com cadastro próprio |
| `fator_mediano`, `fator_p25`, `fator_p75` | numeric(5,3) | Mediana e quartis (interpolação linear) dos fatores |
| `qtd_plantas` | integer | Plantas `calibrada`/`confirmada` não especiais no grupo (só se grava com ≥ 8) |
| `calculado_em` | timestamptz | Momento do cálculo |

#### `m2_cobertura_bairros` — foto do indicador de cobertura (D12), só inserção
Uma linha por bairro a cada calibração.

| Coluna | Tipo | Significado |
|---|---|---|
| `bairro_id` | smallint, fk | Bairro |
| `calculado_em` | timestamptz | Momento da foto |
| `vendas_24m` | integer | Vendas consolidadas dos últimos 24 meses |
| `vendas_confirmada` … `vendas_sem_dado` | integer | Essas vendas por selo |
| `pct_cobertura` | numeric(5,1) | `(confirmada + calibrada) / vendas_24m × 100` (indicativa não entra, P4); 0 sem vendas |

#### `m2_chaves_api` — chaves do cliente MCP
| Coluna | Tipo | Significado |
|---|---|---|
| `nome` | text | Nome dado pelo admin (3 a 60 caracteres) |
| `prefixo` | char(8) | Primeiros 8 caracteres da chave, para reconhecê-la na lista |
| `hash_chave` | text, unique | SHA-256 da chave; a chave em si nunca é guardada |
| `ativa` | boolean, default true | Falso depois de revogada |
| `ultimo_uso_em` | timestamptz, nulo | Último uso no MCP |
| `criada_por` | uuid, fk `m2_perfis` | Admin que criou |

#### Tabelas do OAuth do MCP (épico 8.10; migrations `20261123100000` e `20261123110000`)
As cinco ficam fora do alcance do `anon` e do `authenticated` (RLS ligado, sem política, `revoke all`). Só o servidor escreve e lê, pela service role e pelas funções da seção 3.3.

#### `m2_clientes` — conta de cliente MCP (quem entrou com Google)
| Coluna | Tipo | Significado |
|---|---|---|
| `google_sub` | text, unique | Identificador estável da conta Google (`sub` do `id_token`) |
| `email` | text | E-mail verificado do Google, em minúsculas; atualizado a cada entrada se mudou |
| `bloqueado_em` | timestamptz, nulo | Preenchido quando o admin bloqueia: a conta não entra, não autoriza e os tokens dela param na hora |

Não guarda foto (princípio 4). Fica fora do Supabase Auth: o painel continua só para admin.

Desde o 8.26 (regra 11.29), os dados de quem assina o relatório (opcionais desde 19/12/2026; em branco grava nulo), gravados só quando a conta gera um: `nome` (3 a 80), `creci` (`^[0-9]{1,7}(-[FJ])?$`), `creci_uf` (duas letras), `telefone` (10 ou 11 dígitos) e `quer_premium_em` (quando marcou "quero saber do Premium"; nulo se desmarcou). O CRECI não é conferido.

#### `m2_relatorios` — relatório do imóvel (épico 8.26; regra 11.29)
| Coluna | Tipo | Significado |
|---|---|---|
| `codigo` | text, unique | 22 caracteres base64url (16 bytes aleatórios); o link é `/r/<codigo>` |
| `cliente_id` | uuid, fk | Conta do corretor que gerou |
| `predio_id`, `planta_id` | uuid, fk | Prédio e, se escolhida, a planta |
| `unidade` | text, nulo | Apartamento informado (1 a 20) |
| `publico` | `m2_publico_relatorio` | `comprador` ou `proprietario` |
| `preco_pedido` | numeric(14,2), nulo | Preço pedido informado |
| `preparado_para` | text, nulo | Primeiro nome do cliente (1 a 40) |
| `corretor` | jsonb | Nome, CRECI, UF e telefone de quem assina, como informados no dia; cada um pode ser nulo (relatório sem assinatura) |
| `dados` | jsonb | A foto dos números do dia (`imovel`, `avaliacao`, `vendas_predio`, `aviso`); a página só formata |
| `versao` | smallint | Formato de `dados` (1) |
| `criado_em`, `apagado_em` | timestamptz | Apagado sai do link, mas continua contando na cota do mês |

RLS ligado, sem política, `revoke all` de anon e authenticated: só o servidor, pelas funções da seção 3. Índices em `(cliente_id, criado_em desc)`, `predio_id` e `planta_id`.

#### `m2_calculos` — cota da calculadora de venda (épico 8.38; regra 11.34)
| Coluna | Tipo | Significado |
|---|---|---|
| `cliente_id` | uuid, fk | Conta que calculou |
| `criado_em` | timestamptz | Quando; conta na cota do mês de São Paulo |

Nada do imóvel nem do preço é guardado. RLS ligado, sem política, `revoke all` de anon e authenticated. Índice em `(cliente_id, criado_em desc)`.

#### `m2_oauth_clientes` — app que se registrou sozinho (RFC 7591)
| Coluna | Tipo | Significado |
|---|---|---|
| `nome` | text | `client_name` informado (até 100 caracteres; padrão "Cliente MCP"). Aparece na tela de consentimento |
| `redirect_uris` | text[] | 1 a 5 endereços de volta aceitos (https, ou http em localhost/127.0.0.1) |

É o app (Claude, outro assistente), não a pessoa. Registro sem uso por 30 dias é apagado pela própria função de registro.

#### `m2_oauth_codigos` — código de autorização de uso único
| Coluna | Tipo | Significado |
|---|---|---|
| `codigo_hash` | text, pk | SHA-256 do código; o código em si só vai no redirect |
| `oauth_cliente_id` | uuid, fk on delete cascade | App que pediu |
| `cliente_id` | uuid, fk on delete cascade | Conta que permitiu |
| `redirect_uri` | text | Endereço de volta do pedido (a troca exige o mesmo) |
| `code_challenge` | text | Desafio PKCE S256 (43 caracteres base64url) |
| `expira_em` | timestamptz | Criação + 10 min (`OAUTH_CODIGO_SEGUNDOS`) |
| `usado_em` | timestamptz, nulo | Quando foi trocado por token |
| `token_id` | uuid, fk on delete set null, nulo | Token que o código gerou; revogado se o código voltar (RFC 9700) |

#### `m2_tokens_mcp` — token de acesso `fpq_mcp_…`
| Coluna | Tipo | Significado |
|---|---|---|
| `cliente_id` | uuid, fk on delete cascade | Dono do token |
| `oauth_cliente_id` | uuid, fk on delete set null, nulo | App que recebeu o token |
| `prefixo` | text | `fpq_mcp_` + 8 caracteres, para reconhecer o token |
| `hash_token` | text, unique | SHA-256 do token; o token em si nunca é guardado |
| `revogado_em` | timestamptz, nulo | Preenchido no reuso de código. Não há tela que revogue token um a um: o admin bloqueia a conta |
| `ultimo_uso_em` | timestamptz, nulo | Última chamada aceita |
| `ui_cliente` | text, nulo | 8.26: `sim` se o assistente anunciou formulários (MCP Apps) no `initialize`, `nao` se anunciou sem; nulo enquanto não disse. Com `sim`, aparecem `abrir_formulario_relatorio` e `salvar_relatorio`; `registrar_relatorio` aparece sempre (reserva quando o formulário não é desenhado) |

O token não expira e não há refresh token (6.5, passo 5).

#### `m2_uso_mcp` — contagem de chamadas por token e por minuto (regra 11.22)
| Coluna | Tipo | Significado |
|---|---|---|
| `token_id` | uuid, fk on delete cascade, parte da pk | Token |
| `janela` | timestamptz, parte da pk | Início do minuto (`date_trunc('minute')`) |
| `chamadas` | integer, default 0 | Chamadas aceitas naquele minuto |

Linhas com mais de 2 dias são apagadas pela própria função de uso.

#### `m2_censo_setores` — setor censitário do Censo 2022 em São Paulo (épico 8.22; regra 11.26)
Carga à mão pelo comando `censo` (seção 5.18). Uma linha por setor dos Agregados do município 3550308 (28.594 setores).

| Coluna | Tipo | Significado |
|---|---|---|
| `cd_setor` | char(15), pk, check `^[0-9]{15}$` | Código do setor no IBGE |
| `latitude`, `longitude` | numeric(9,6), nulo | Centro do setor: média dos endereços do CNEFE. Nulos juntos (check `m2_censo_setores_centro_completo`) quando o CNEFE não tem coordenada do setor (1.392 setores); esses entram no total da cidade, mas em nenhum raio |
| `moradores` | integer, nulo | V0001 (`basico`) |
| `domicilios` | integer, nulo | V0002 |
| `domicilios_ocupados` | integer, nulo | V0007 |
| `apartamentos` | integer, nulo | V00049 (`domicilio1`): domicílios ocupados do tipo apartamento |
| `moradores_ate_14` | integer, nulo | V01031 + V01032 + V01033 (`demografia`) |
| `moradores_60_mais` | integer, nulo | V01040 + V01041 |

Nulo = sigilo do IBGE ("X") ou variável ausente; uma soma com qualquer parte nula fica nula. Índice em `(latitude, longitude)`.

#### `m2_cargas_vizinhanca` — carga ativa de escolas e comércio (épico 8.23; regra 11.27)
Uma linha por fonte. As linhas de `m2_escolas` e `m2_comercios` levam o id da carga; só as da carga ativa são consultadas. Trigger `m2_cargas_vizinhanca_atualizado_em`.

| Coluna | Tipo | Significado |
|---|---|---|
| `fonte` | `m2_fonte_vizinhanca`, pk | `escolas` ou `comercios` |
| `carga` | uuid | Carga ativa |
| `referencia` | text | Citada na resposta: "Censo Escolar 2024 (INEP)", "CNPJ da Receita Federal, dez/2026" |
| `linhas` | integer, check ≥ 0 | Linhas da carga ativa |
| `registros` | integer, nulo, check ≥ 0 | Registros da fonte por trás da carga (8.24: ocorrências na janela perto dos prédios da base, somando crimes e celulares; o mesmo boletim pode contar nos dois); o quadro de fontes do site mostra este número |
| `criado_em`, `atualizado_em` | timestamptz | |

#### `m2_predios_conferidos` — nome, autoria e anos da obra conferidos (épico 8.35; regra 11.32)
Um registro por prédio (pk `predio_id`, fk para `m2_predios`, cascade), escrito por migration de dados (`20261226120100_m2_predios_conferidos_dados`, pela chave do IPTU). Vale no lugar do nome dos anúncios e do ano do IPTU na ficha, na história, na avaliação e no relatório; os comparáveis seguem com o ano do IPTU. Leitura admin; o MCP lê com a service role.

| Coluna | Tipo | Significado |
|---|---|---|
| `predio_id` | uuid | Prédio |
| `nome` | text | Nome conferido ("Edifício Bretagne") |
| `autoria` | text | Autoria do projeto, em texto livre; a resposta diz "projeto de", nunca "arquiteto" |
| `ano_inicio`, `ano_fim` | integer | Anos da obra; `ano_fim` nulo é obra de um ano só (check: fim ≥ início) |
| `fonte` | text | De onde veio ("Prédios de São Paulo (livros)") |
| `criado_em`, `atualizado_em` | timestamptz | |

#### `m2_tombamentos_predio` — tombamento por prédio (épico 8.35; regra 11.33)
Carga pelo comando `tombamento` (seção 5.26). Uma linha por registro da camada de bens tombados do GeoSampa que casou com o prédio. Pk `(carga, predio_id, identificador)`, índice em `predio_id`, fk para `m2_predios` (cascade). Troca de carga por `m2_cargas_vizinhanca` (fonte `tombamento`). Leitura admin.

| Coluna | Tipo | Significado |
|---|---|---|
| `carga` | uuid | Carga a que a linha pertence |
| `predio_id` | uuid | Prédio |
| `identificador` | integer | `cd_identificador` da camada |
| `situacao` | text | `TOMBADO`, `APT` ou `APT / ESTUDO` (processo aberto) |
| `conpresp_resolucao`, `conpresp_ano` | text, integer | Tombamento municipal (nulo: não consta) |
| `condephaat_resolucao`, `condephaat_ano` | text, integer | Tombamento estadual |
| `iphan_resolucao`, `iphan_ano` | text, integer | Tombamento federal |
| `link` | text | Resolução ou publicação no Diário Oficial |
| `criado_em` | timestamptz | |

#### `m2_ocorrencias_predio` — ocorrências registradas perto do prédio (épico 8.24; regra 11.28)
Carga pelo comando `ocorrencias` (seção 5.20). Uma linha por prédio com coordenadas em cada carga; só contagens, nenhum boletim nem endereço. Pk `(carga, predio_id)`, índice em `predio_id`, `predio_id` com fk para `m2_predios` (cascade).

| Coluna | Tipo | Significado |
|---|---|---|
| `carga` | uuid | Carga a que a linha pertence |
| `predio_id` | uuid | Prédio |
| `roubos`, `furtos`, `roubos_veiculo`, `furtos_veiculo`, `roubos_celular`, `furtos_celular` | integer, check ≥ 0 | Boletins a até `OCORRENCIAS_RAIO_M` (500 m) na janela da carga |
| `criado_em` | timestamptz | |

#### `m2_escolas` — escolas de educação básica em atividade (épico 8.23; regra 11.27)
Carga pelo comando `vizinhanca` (seção 5.19). Escolas de São Paulo do Censo Escolar, ensino regular, localizadas pelo CNEFE 2022.

| Coluna | Tipo | Significado |
|---|---|---|
| `id` | uuid, pk | |
| `carga` | uuid | Carga; único `(carga, co_entidade)` |
| `co_entidade` | integer | Código INEP |
| `nome` | text | Como o INEP publica (o MCP só ajusta maiúsculas) |
| `rede` | `m2_rede_escola` | |
| `infantil`, `fundamental`, `medio` | boolean | `IN_INF`, `IN_FUND`, `IN_MED` |
| `latitude`, `longitude` | numeric(9,6) | Do CNEFE, pela ordem da 11.26 |
| `metodo` | `m2_censo_metodo` | Como foi localizada |
| `criado_em` | timestamptz | |

Índice `m2_escolas_coordenadas` em `(carga, latitude, longitude)`.

#### `m2_comercios` — comércio ativo na Receita, por grupo (épico 8.23; regra 11.27)
Grupo, posição e, desde o 8.25, o nome fantasia (`nome`, nulo para firma de uma pessoa só: natureza 2135, que inclui o MEI, e 2305, EIRELI; nulo também sem nome fantasia ou sem a natureza achada): sem CNPJ, razão social ou contato (princípio 4). Colunas `id`, `carga`, `grupo` (`m2_grupo_comercio`), `nome`, `latitude`, `longitude`, `metodo` e `criado_em`; índice `m2_comercios_coordenadas` em `(carga, latitude, longitude)`.

#### `m2_vitrines_interessados` — quem pediu a Vitrine IA (épico 8.30; regra 11.31; migration `20261221100000`)
Sem uso desde 22/12/2026: a Vitrine IA foi estacionada e o formulário saiu do ar. A tabela ficou, vazia.
Uma linha por envio do formulário de `/vitrine-ia`: `perfil` (`corretor` | `imobiliaria`), `nome` (2 a 120), `empresa_ou_creci` e `cidade` (até 120), `quantidade_imoveis` (`ate_30` | `31_a_100` | `101_a_500` | `mais_de_500`), `origem_catalogo` (`sistema` | `planilha` | `portal` | `nenhum`), `email` (até 200, com @ e domínio), `whatsapp` (até 40), `mensagem` (até 600), `ip_hash` (HMAC do IP, para o limite por dia) e `criado_em`. Índices por (`ip_hash`, `criado_em`) e por `criado_em`. RLS ligado sem política; só o servidor (service role) grava e lê.

---

## 2. Relacionamentos

| Relação | Cardinalidade em linguagem de negócio | FK |
|---|---|---|
| Bairro → prédios | Um bairro tem vários prédios; cada prédio está em um bairro | `m2_predios.bairro_id` |
| Prédio → plantas | Um prédio tem várias plantas; cada planta é de um prédio | `m2_plantas.predio_id` |
| Prédio → unidades | Um prédio tem várias unidades (apartamentos, vagas, outros); cada unidade é de um prédio | `m2_unidades.predio_id` |
| Planta → unidades | Cada apartamento pertence a uma planta; vagas e outros usos não têm planta; uma planta agrupa vários apartamentos | `m2_unidades.planta_id` (nulo) |
| Bairro → guias | Um bairro tem várias guias do ITBI; cada guia tem um bairro | `m2_transacoes.bairro_id` |
| Unidade/prédio → guias | Uma unidade pode ter várias guias ao longo do tempo; uma guia aponta para no máximo uma unidade e um prédio (nenhum, se o SQL não está no IPTU) | `m2_transacoes.unidade_id`, `predio_id` |
| Execução → guias, anúncios, editais | Uma execução grava várias guias, anúncios ou editais; cada um registra a execução que o gravou | `execucao_id` |
| Guia → venda | Cada venda consolidada nasce de exatamente uma guia de apartamento; uma guia de apartamento gera no máximo uma venda. Uma venda agrega de 0 a 3 guias de vaga (array, sem FK); cada guia de vaga entra em no máximo uma venda | `transacao_apartamento_id` (unique); `transacoes_vagas_ids` |
| Prédio/unidade/planta → vendas | Um prédio, uma unidade e uma planta têm várias vendas; cada venda é de um prédio e uma unidade e, quase sempre, de uma planta | `predio_id`, `unidade_id`, `planta_id` (nulo) |
| Prédio/planta → anúncios | Um prédio tem vários anúncios; um anúncio aponta para no máximo um prédio e no máximo uma planta | `m2_anuncios.predio_id`, `planta_id` |
| Prédio/unidade → editais | Um prédio tem vários editais; um edital aponta para no máximo um prédio e no máximo uma unidade (a planta vem da unidade) | `m2_editais_leilao.predio_id`, `unidade_id` |
| Planta → calibrações | Uma planta tem um histórico de várias calibrações; cada calibração é de uma planta | `m2_calibracoes.planta_id` |
| Bairro → fatores de referência | Um bairro tem vários grupos de fator (por década e vaga); os grupos com `bairro_id` nulo valem para os 18 bairros | `m2_fatores_referencia.bairro_id` (nulo) |
| Bairro → cobertura | Um bairro tem uma foto de cobertura por calibração | `m2_cobertura_bairros.bairro_id` |
| Usuário → perfil → chaves | Cada usuário do Auth tem no máximo um perfil (apagado junto com o usuário); um admin cria várias chaves | `m2_perfis.id` → `auth.users`; `m2_chaves_api.criada_por` |
| Conta de cliente → tokens | Uma conta Google tem vários tokens (um por conexão autorizada); cada token é de uma conta. Apagar a conta apaga os tokens | `m2_tokens_mcp.cliente_id` |
| App OAuth → tokens | Um app registrado recebe vários tokens; o token guarda o app que o recebeu (vira nulo se o app for apagado) | `m2_tokens_mcp.oauth_cliente_id` |
| App e conta → códigos | Cada código é de um app e de uma conta; um app e uma conta têm vários códigos ao longo do tempo | `m2_oauth_codigos.oauth_cliente_id`, `cliente_id` |
| Código → token | Cada código gera no máximo um token; cada token nasce de um código | `m2_oauth_codigos.token_id` |
| Token → uso | Um token tem uma linha de contagem por minuto em que foi usado | `m2_uso_mcp.token_id` |

Contas de cliente (`m2_clientes`) e admins (`m2_perfis`) não se relacionam: são identidades separadas.

Ligações que **não** são FK: `transacoes_vagas_ids` (array) e `m2_calibracoes.anuncios_ids`/`editais_ids` (arrays de auditoria).

---

## 3. Regras no banco

### 3.1 Extensões e Storage
- `pg_trgm` e `unaccent` no schema `extensions` (migration `20261121120000`).
- Bucket privado `m2_brutos` (migration `20261121130000`), sem políticas em `storage.objects` para `anon`/`authenticated`: só a service role lê e grava. Guarda os brutos do IPTU e do ITBI no ambiente local; nas Actions os brutos vão para o R2 (seção 6).

### 3.2 Triggers

| Trigger | Tabela | Quando | O que faz |
|---|---|---|---|
| `m2_bairros_atualizado_em`, `m2_perfis_atualizado_em`, `m2_execucoes_ingestao_atualizado_em`, `m2_predios_atualizado_em`, `m2_plantas_atualizado_em`, `m2_unidades_atualizado_em`, `m2_transacoes_atualizado_em`, `m2_vendas_consolidadas_atualizado_em`, `m2_anuncios_atualizado_em`, `m2_editais_leilao_atualizado_em`, `m2_fatores_referencia_atualizado_em`, `m2_chaves_api_atualizado_em`, `m2_clientes_atualizado_em` (8.10) | a tabela do nome | `before update`, por linha | Executa `m2_atualizar_atualizado_em()`, que grava `now()` em `atualizado_em` |

### 3.3 Funções

Todas com `search_path = ''` e nomes qualificados. "Quem executa": `authenticated` = sessão do painel (com RLS); `service_role` = pipeline e servidor do MCP. Nenhuma é executável por `anon`.

**Escrita do admin (SECURITY DEFINER; exigem `m2_eh_admin()`, senão erro 42501). São o único caminho de escrita do admin nessas tabelas.**

| Função | Tabelas | O que faz | Erros |
|---|---|---|---|
| `m2_confirmar_area_planta(planta_id, area_privativa, vagas_inclusas, observacao)` | `m2_plantas`, `m2_calibracoes`, lê `m2_perfis` | Revisão manual (11.9, 11.11): grava área, vagas, `fator = round(área / area_iptu_referencia, 3)`, selo `confirmada`, fonte `revisao_manual`, `faixa_erro_pct` nula, limpa `revisao_pendente`/`motivo_revisao`; insere em `m2_calibracoes` com a observação e `autor` = e-mail do admin. Devolve a planta | 22023 observação vazia ou área ≤ 0; P0002 planta inexistente |
| `m2_casar_anuncio(anuncio_id, predio_id, planta_id)` | `m2_anuncios` | Vínculo manual (11.8, 11.11): prédio nulo → `descartado`; com planta (que precisa ser do prédio) → `casado_planta`; só prédio → `casado_predio`. Grava `casado_manual = true` e zera `confianca_casamento` | 22023 planta sem prédio ou de outro prédio; P0002 |
| `m2_casar_edital(edital_id, predio_id, unidade_id)` | `m2_editais_leilao` | Igual para editais (11.20): `descartado`, `casado_unidade` (a unidade precisa ser do prédio) ou `casado_predio`; `casado_manual = true` | 22023; P0002 |
| `m2_marcar_outlier(venda_id, fora_da_curva)` | `m2_vendas_consolidadas` | Grava `fora_da_curva` e `marcado_manual = true` (11.16, 11.11) | 22023 valor nulo; P0002 |
| `m2_marcar_planta_especial(planta_id, especial)` | `m2_plantas` | Grava `especial`; se a planta estava na fila por `planta_especial`, a revisão é resolvida (11.12) | 22023; P0002 |

**Apoio ao acesso e à busca**

| Função | Quem executa | O que faz |
|---|---|---|
| `m2_eh_admin()` | authenticated, service_role (SECURITY DEFINER, stable) | Verdadeiro se `auth.uid()` tem linha em `m2_perfis` com papel `admin` e `ativo`. Usada por todas as políticas de leitura e pelas funções de escrita |
| `m2_normalizar_endereco(texto)` | authenticated, service_role (immutable) | Regra 11.5: sem acento, maiúsculas, pontuação vira espaço, espaços simples, abreviações R/AV/AL/PCA/DR/PROF/CEL/MIN/CAP/SEN/VER expandidas como palavra inteira. Espelhada em TS em `shared/endereco.ts` |
| `m2_buscar_predio_por_endereco(texto, limiar_similaridade = 0.4, limite = 5, minimo_guias_endereco = 2)` | authenticated, service_role (INVOKER, stable) | Regra 11.5: normaliza; com vírgula, o número é o 1º grupo de dígitos depois dela; sem vírgula, o último grupo de dígitos. Com número: prédio com `numero` igual **ou** número em `numeros_imovel`, e similaridade trigram do logradouro ≥ limiar. Com número, também o prédio cujas vendas do ITBI foram declaradas nesse logradouro e número em pelo menos `minimo_guias_endereco` guias (esquinas; correção de 19/12/2026, índice `m2_transacoes_numero_predio_idx`). Sem número: só o limiar, pelo endereço do IPTU. Devolve até `limite` prédios (id, endereço do IPTU, bairro, slug, ano, total de unidades, similaridade, `endereco_vendas` quando achado pelo endereço das vendas), primeiro os achados pelo IPTU, do mais similar |

**Leituras do painel e do MCP (SECURITY INVOKER: o RLS vale; sem admin, vêm vazias)**

| Função | Quem executa | O que faz |
|---|---|---|
| `m2_listar_predios(bairro, selo, so_revisao, busca, janela_meses, limite, deslocamento)` | authenticated, service_role | Tela Prédios: prédio, bairro, ano, unidades, nº de plantas, **pior selo** (ordem da 11.13), vendas na janela, se alguma planta tem revisão pendente e o total do filtro. Busca: texto normalizado (11.5) sem dígitos, por "contém" no logradouro, mais o número em `numero`/`numeros_imovel`. Filtro de selo é pelo pior selo. Ordem: vendas na janela desc., logradouro, número. Limite 1–100 (padrão 50) |
| `m2_cobertura_atual()` | authenticated, service_role | A última foto de `m2_cobertura_bairros` de cada bairro, com o nome |
| `m2_ultimas_execucoes()` | authenticated, service_role | A execução mais recente de cada rotina, qualquer status |
| `m2_fila_revisao(bairro, motivo, janela_meses, limite, deslocamento)` | authenticated, service_role | Fila de revisão: plantas com `revisao_pendente` (motivo da planta) e vendas `fora_da_curva` não `marcado_manual` (motivo `venda_fora_da_curva`). Para as plantas, devolve as áreas dos anúncios `casado_planta` e dos editais `casado_unidade` das unidades da planta, **em ordem crescente de área** (migration `20261122230000`). Numera os itens por motivo, ordenados pelas vendas do prédio na janela; `limite` (1–100, padrão 20) e `deslocamento` valem **por motivo**; cada linha traz o total do motivo |
| `m2_mediana_bairro(bairro_slug, janela_meses, quartos)` | só service_role | Regra 11.17 para o MCP `m2_bairro`: vendas do bairro na janela, não fora da curva, com `m2_privativo` e selo ≥ `estimada` (e, se `quartos` vier, só plantas com esses quartos). Devolve nome do bairro, mediana, p25, p75 (`percentile_cont`, arredondados), n, distribuição por selo (jsonb) e quantas têm vagas inclusas. Nenhuma linha se o slug não existe |

**Funções do pipeline (só `service_role`; recebem listas no corpo do RPC para não estourar a URL)**

| Função | Tabelas | O que faz |
|---|---|---|
| `m2_unidades_por_sql(sqls)` | `m2_unidades`, `m2_predios` | Para cada SQL que existe no IPTU: unidade, prédio e bairro do prédio (11.2 passo 2) |
| `m2_itbi_substituir_ano(ano, execucao_id, hashes)` | `m2_transacoes`, `m2_vendas_consolidadas`, `m2_execucoes_ingestao` | Regra 11.1, ao fim de uma carga que gravou: apaga as guias do ano (`mes_referencia`) de outras execuções cujo hash não veio no arquivo novo, e antes as vendas consolidadas delas; marca `substituida` as execuções `concluida` anteriores de `ingestao-itbi` daquele ano. Devolve quantas guias apagou |
| `m2_ligar_transacoes_unidades()` | `m2_transacoes`, `m2_unidades` | Seção 9.2: preenche `unidade_id`/`predio_id` das guias sem unidade cujo SQL agora existe |
| `m2_vendas_remover_obsoletas(manter)` | `m2_vendas_consolidadas` | Apaga as vendas cuja guia de apartamento não está em `manter`, **exceto** `marcado_manual` (11.11) |
| `m2_atualizar_prioridades(ids, prioridades)` | `m2_predios` | Grava `prioridade_coleta` (11.13) só onde mudou |
| `m2_aplicar_calibracao_plantas(plantas, historico)` | `m2_plantas`, `m2_calibracoes` | Grava o estado calibrado só das plantas cujo estado difere do pedido e **nunca** de planta `confirmada` + `revisao_manual` (11.11); insere histórico (autor `pipeline`) só das plantas que de fato atualizou (idempotente, migration `20261122160100`) |
| `m2_atualizar_fator_predio(ids, fatores)` | `m2_predios` | Grava `fator_predio` só onde mudou |
| `m2_substituir_fatores_referencia(linhas)` | `m2_fatores_referencia` | Apaga tudo e insere os grupos novos, numa transação |

**Censo 2022 (épico 8.22; regra 11.26; SECURITY INVOKER; só service_role)**

| Função | Quem executa | Tabelas | O que faz |
|---|---|---|---|
| `m2_ligar_predios_censo(linhas jsonb)` | só service_role | `m2_predios` | Grava `censo_setor`, `censo_metodo`, `latitude` e `longitude` de cada prédio da lista; nulos desfazem a ligação. Devolve quantas linhas mudou. A rotina chama em lotes de 500 |
| `m2_entorno_predio(predio_id, raio_m)` | só service_role | `m2_predios`, `m2_censo_setores` | Duas linhas: `entorno` (setores com centro a até `raio_m` do prédio, por haversine depois de uma caixa) e `cidade` (todos os setores). Cada soma de razão traz o próprio denominador, só com os setores que têm os dois números (`moradores_com_domicilio`, `ocupados_com_tipo`, `moradores_com_idade`). Sem coordenada no prédio, nenhuma linha |

**Escolas e comércio (épico 8.23; regra 11.27; SECURITY INVOKER; só service_role)**

| Função | Quem executa | Tabelas | O que faz |
|---|---|---|---|
| `m2_ativar_carga_vizinhanca(fonte, carga, referencia, registros)` | só service_role | `m2_cargas_vizinhanca`, lê `m2_escolas`, `m2_comercios`, `m2_ocorrencias_predio` (8.24) ou `m2_tombamentos_predio` (8.35) | Conta as linhas da carga; com zero, lança exceção (carga vazia nunca vira a ativa). Senão grava a carga ativa e a referência e devolve as linhas |
| `m2_apagar_cargas_inativas(fonte, limite)` | só service_role | `m2_escolas`, `m2_comercios`, `m2_ocorrencias_predio` (8.24) ou `m2_tombamentos_predio` (8.35) | Apaga até `limite` linhas que não são da carga ativa e devolve quantas; sem carga ativa, não apaga nada. A rotina chama em laço, de 5.000 em 5.000 |
| `m2_vizinhanca_predio(predio_id, raio_escolas_m, raio_comercio_m, escolas_listadas, comercios_listados = 0)` | só service_role | `m2_predios`, `m2_cargas_vizinhanca`, `m2_escolas`, `m2_comercios` | jsonb com `escolas_referencia`, `escolas_total`, `escolas_publicas`, `escolas_particulares`, `escolas` (as `escolas_listadas` mais próximas, com nome, rede, etapas e `distancia_m`), `comercio_referencia`, `comercio` (grupo → quantidade) e `comercio_proximos` (8.25: grupo → os `comercios_listados` mais próximos com nome, com `distancia_m`). Só a carga ativa; caixa de latitude e longitude pelo índice, depois haversine. Prédio sem coordenadas: nulo |
| `m2_salva_corretor(cliente_id, nome, creci, creci_uf, telefone, quer_premium)` (8.26) | só service_role | `m2_clientes` | nada. `quer_premium_em` guarda a primeira vez que marcou; desmarcar zera |
| `m2_cota_relatorio(cliente_id, limite_basico, limite_pro)` (8.26; regra 11.29) | só service_role | `m2_clientes`, `m2_relatorios` | `usados` no mês de São Paulo (com os apagados) e `limite` pela categoria; Admin: nulo |
| `m2_cria_relatorio(cliente_id, codigo, predio_id, planta_id, unidade, publico, preco_pedido, preparado_para, corretor, dados, limite_basico, limite_pro)` (8.26) | só service_role | `m2_clientes` (`for update`), `m2_relatorios` | `permitido`, `usados`, `limite`; grava só dentro da cota. Conta inexistente: erro `conta_inexistente` |
| `m2_cota_calculo(cliente_id, limite_basico, limite_pro)` (8.38; regra 11.34) | só service_role | `m2_clientes`, `m2_calculos` | `usados` no mês de São Paulo e `limite` pela categoria efetiva; Admin: nulo |
| `m2_registra_calculo(cliente_id, limite_basico, limite_pro)` (8.38) | só service_role | `m2_clientes` (`for update`), `m2_calculos` | `permitido`, `usados`, `limite`; grava só dentro da cota. Conta inexistente: erro `conta_inexistente` |
| `m2_buscar_rua(texto, bairro_slug, limiar, limite)` (8.38) | só service_role | `m2_predios`, `m2_bairros` | `logradouro`, `bairro`, `bairro_slug`, `predios`, `similaridade`; com nome igual, só os iguais |
| `m2_relatorio_por_codigo(codigo)` (8.26) | só service_role | `m2_relatorios` | o relatório não apagado (código, público, unidade, preço pedido, preparado para, corretor, dados, versão, criado em) |
| `m2_relatorios_do_cliente(cliente_id, limite)` / `m2_apaga_relatorio(cliente_id, codigo)` (8.26) | só service_role | `m2_relatorios` | a lista da conta (com o endereço de `dados`) / verdadeiro se apagou um relatório da própria conta |
| `m2_ocorrencias_predio(predio_id)` (8.24; regra 11.28) | só service_role | `m2_cargas_vizinhanca`, `m2_ocorrencias_predio`, `m2_predios`, `m2_bairros` | jsonb com `referencia`, `boletins` (o `registros` da carga: ocorrências da janela), as seis contagens do prédio, `bairro`, `predios_bairro` e `mediana_bairro` (mediana de cada grupo entre os prédios do mesmo bairro na carga). Só a carga ativa; sem carga ou com o prédio fora dela: nulo. Medido: 7 ms |

**OAuth do MCP e contas de cliente (épico 8.10; SECURITY DEFINER; limites passados pelo servidor a partir de `regras.ts`)**

| Função | Quem executa | Tabelas | O que faz |
|---|---|---|---|
| `m2_registra_cliente_oauth(nome, redirect_uris, limite_hora, dias_sem_uso)` | só service_role | `m2_oauth_clientes`, lê `m2_oauth_codigos` e `m2_tokens_mcp` | 6.5, passo 3. Com trava consultiva, apaga apps com mais de `dias_sem_uso` (30) dias que nunca geraram código nem token; se na última hora já houve `limite_hora` (200) registros, devolve nulo; senão grava e devolve o id |
| `m2_entra_cliente(sub, email, limite_novos_dia)` | só service_role | `m2_clientes` | Regra 11.21. Conta existente: bloqueada → `bloqueada`; senão atualiza o e-mail se mudou → `existente`. Conta nova: com trava consultiva, se já há `limite_novos_dia` (50) contas criadas nas últimas 24 h → `pausado` (id nulo); senão cria → `nova`. Devolve `(cliente_id, situacao)` |
| `m2_cria_codigo_oauth(codigo_hash, oauth_cliente_id, cliente_id, redirect_uri, code_challenge, validade_s)` | só service_role | `m2_oauth_codigos`, lê `m2_oauth_clientes` e `m2_clientes` | 6.5, passo 4. Confere app existente (`invalid_client`), `redirect_uri` exatamente um dos registrados e desafio S256 de 43 caracteres (`invalid_request`), conta não bloqueada (`access_denied`); apaga códigos vencidos há mais de 1 dia; grava o código com validade de `validade_s` (600) s |
| `m2_troca_codigo_oauth(codigo_hash, oauth_cliente_id, redirect_uri, challenge_do_verifier, token_hash, token_prefixo)` | só service_role | `m2_oauth_codigos`, `m2_tokens_mcp`, lê `m2_clientes` | 6.5, passo 5. Trava a linha do código (`for update`). Código já usado: revoga o token que ele gerou e devolve nulo. Vencido, de outro app, outro `redirect_uri`, PKCE diferente ou conta bloqueada: nulo. Senão cria o token, marca o código como usado e devolve o id da conta. Nunca lança exceção (para a revogação do reuso ficar gravada) |
| `m2_usa_token_mcp(hash, por_minuto_basico, por_dia_basico, por_minuto_pro, por_dia_pro)` | só service_role | `m2_tokens_mcp`, `m2_clientes`, `m2_uso_mcp` | 6.3 e regra 11.22, numa ida ao banco (migration `20261201100000`, épico 8.18). Token inexistente, revogado ou de conta bloqueada: nenhuma linha. Com trava consultiva **por conta**, escolhe o teto pela `categoria` da conta (Básico ou Pro; Admin não tem teto) e soma as chamadas de todos os tokens da conta no minuto corrente e nas últimas 24 h; no limite devolve `permitido = false` e `espera_s` (até a janela mais antiga sair das 24 h, ou até o próximo minuto), sem contar a chamada. Senão (e sempre para o Admin) conta a chamada, grava `ultimo_uso_em` e apaga janelas do token com mais de 2 dias. Devolve `(token_id, permitido, espera_s)` |
| `m2_define_categoria_cliente(cliente_id, categoria)` | authenticated (confere `m2_eh_admin()`), service_role | `m2_clientes` | Épico 8.18: o admin troca a conta entre `basico` e `pro`. Erros: `acesso_negado`, `categoria_invalida` (inclusive `admin`) e `conta_admin` (a conta Admin não muda pelo painel; Admin só por `seed/primeiro_admin.sql`) |
| `m2_clientes_mcp(limite, deslocamento)` | authenticated, service_role | `m2_clientes`, `m2_tokens_mcp`, `m2_uso_mcp` | Tela Chaves de API, "Contas conectadas". Só com `m2_eh_admin()` (senão vazia). Uma página das contas, das mais recentes, com e-mail, criação, bloqueio, último uso (máximo dos tokens), chamadas nas últimas 24 h, tokens não revogados, o `total` de contas e a `categoria` (8.18, migration `20261201100000`). Substituiu a versão sem paginação (migration `20261123110000`) |
| `m2_bloqueia_cliente(cliente_id, bloquear)` | authenticated, service_role | `m2_clientes` | Seção 5. Sem admin, lança `acesso_negado` (SQLSTATE P0001, diferente do 42501 das outras funções de escrita). Bloquear grava `bloqueado_em` (mantém a data se já estava bloqueada); desbloquear limpa. Id inexistente não dá erro |

Exclusões físicas que existem: guias e vendas em `m2_itbi_substituir_ano`; escolas e comércio de cargas inativas em `m2_apagar_cargas_inativas`; vendas obsoletas em `m2_vendas_remover_obsoletas`; o conteúdo de `m2_fatores_referencia` na substituição; no OAuth, apps sem uso há 30 dias (`m2_registra_cliente_oauth`), códigos vencidos há mais de 1 dia (`m2_cria_codigo_oauth`) e contagens com mais de 2 dias (`m2_usa_token_mcp`). Nada é apagado pelo painel nem pelo MCP.

### 3.4 Políticas (RLS ligado em todas as 26 tabelas)

| Política | Tabela | Comando / papel | Regra |
|---|---|---|---|
| `m2_<tabela>_leitura_admin` (19 políticas: `m2_bairros`, `m2_execucoes_ingestao`, `m2_predios`, `m2_plantas`, `m2_unidades`, `m2_transacoes`, `m2_vendas_consolidadas`, `m2_anuncios`, `m2_editais_leilao`, `m2_calibracoes`, `m2_fatores_referencia`, `m2_cobertura_bairros`, `m2_censo_setores`, `m2_cargas_vizinhanca`, `m2_escolas`, `m2_comercios`, `m2_ocorrencias_predio`, `m2_predios_conferidos`, `m2_tombamentos_predio`) | a do nome | SELECT, authenticated | `(select m2_eh_admin())` |
| `m2_perfis_leitura_propria` | `m2_perfis` | SELECT, authenticated | `id = (select auth.uid())`: cada um lê só a própria linha |
| `m2_chaves_api_leitura_admin` | `m2_chaves_api` | SELECT, authenticated | admin |
| `m2_chaves_api_insercao_admin` | `m2_chaves_api` | INSERT, authenticated | admin e `criada_por = auth.uid()` |
| `m2_chaves_api_atualizacao_admin` | `m2_chaves_api` | UPDATE, authenticated | admin (using e with check) |

Não há política de insert/update/delete nas outras tabelas: o admin escreve só pelas funções SECURITY DEFINER; o pipeline usa a service role (ignora RLS). `anon` não tem política (recebe 0 linhas). As cinco tabelas do OAuth (`m2_clientes`, `m2_oauth_clientes`, `m2_oauth_codigos`, `m2_tokens_mcp`, `m2_uso_mcp`) têm RLS ligado e **nenhuma** política: nem o admin as lê direto; ele vê as contas por `m2_clientes_mcp()`.

### 3.5 Grants (defesa em profundidade)
- `anon` e `authenticated`: só `SELECT` nas tabelas `m2_*` do modelo original (o RLS decide as linhas).
- `authenticated` em `m2_chaves_api`: `INSERT (nome, prefixo, hash_chave, criada_por)` e `UPDATE (ativa)`.
- Tabelas do OAuth: `revoke all` de `anon` e `authenticated`.
- Funções do OAuth: `execute` só para `service_role`, menos `m2_clientes_mcp`, `m2_bloqueia_cliente` e `m2_define_categoria_cliente` (8.18), que também o `authenticated` executa (e que conferem `m2_eh_admin()` por dentro).
- `m2_atualizar_atualizado_em()` não é executável por ninguém além do dono (é função de trigger).

### 3.6 Índices
Os da seção 7.3 com prefixo (`m2_transacoes_sql_idx`, `m2_transacoes_predio_data_idx`, `m2_transacoes_bairro_data_idx`, `m2_unidades_predio_idx`, `m2_unidades_planta_idx`, `m2_plantas_predio_idx`, `m2_vendas_consolidadas_predio_data_idx`, `m2_vendas_consolidadas_planta_idx`, `m2_anuncios_predio_idx`, `m2_editais_leilao_predio_idx`, `m2_editais_leilao_matricula_idx`, `m2_predios_bairro_idx`, `m2_predios_logradouro_numero_idx`, GIN trigram `m2_predios_logradouro_trgm_idx`), mais índices em FKs (execução, unidade, planta, criada_por, bairro/data da cobertura) e `m2_vendas_consolidadas_data_idx` (8.9). No 8.10: `m2_clientes_criado_em_idx` e `m2_oauth_clientes_criado_em_idx` (limites por janela de tempo), `m2_oauth_codigos_expira_idx`, `m2_uso_mcp_janela_idx` e índices nas FKs de códigos e tokens.

---

## 4. Mapas

### 4.1 Tela → tabelas e funções
As telas do admin leem com a **sessão do admin** (chave anon + JWT; RLS); nenhuma delas usa a service role. As telas do cliente MCP (`/oauth/*`) rodam no servidor com a service role, porque as tabelas do OAuth não têm política.

| Tela (rota) | Lê | Escreve / funções |
|---|---|---|
| Login (`/login`), Esqueci a senha (`/esqueci-senha`), Redefinir senha (`/redefinir-senha`), `/auth/confirmar`, `/auth/sair` | Supabase Auth | Supabase Auth (`signInWithPassword`, `resetPasswordForEmail`, `verifyOtp`/`exchangeCodeForSession`, `updateUser`, `signOut`) |
| Layout do painel (todas as telas) | `m2_perfis` (própria linha) | — |
| Visão geral (`/`) | `m2_cobertura_atual()` (`m2_cobertura_bairros`, `m2_bairros`), `m2_ultimas_execucoes()` (`m2_execucoes_ingestao`) | — |
| Prédios (`/predios`) | `m2_bairros`; `m2_listar_predios()` (`m2_predios`, `m2_bairros`, `m2_plantas`, `m2_vendas_consolidadas`) | — |
| Ficha do prédio (`/predios/[id]`) | `m2_predios` + `m2_bairros`; `m2_plantas` + `m2_calibracoes`; `m2_vendas_consolidadas` + `m2_unidades` + `m2_plantas`; `m2_anuncios`; `m2_editais_leilao` + `m2_unidades`; `m2_unidades` (apartamentos) | `m2_confirmar_area_planta`, `m2_marcar_planta_especial`, `m2_marcar_outlier`, `m2_casar_anuncio`, `m2_casar_edital` |
| Fila de revisão (`/revisao`) | `m2_bairros`; `m2_fila_revisao()` (`m2_plantas`, `m2_anuncios`, `m2_editais_leilao`, `m2_unidades`, `m2_vendas_consolidadas`, `m2_predios`, `m2_bairros`) | — (abre a ficha) |
| Evidências sem vínculo (`/evidencias`) | `m2_anuncios` ou `m2_editais_leilao`; no "Vincular": `m2_buscar_predio_por_endereco()`, `m2_plantas`, `m2_unidades` | `m2_casar_anuncio`, `m2_casar_edital` |
| Execuções (`/execucoes`) | `m2_execucoes_ingestao` (50); saúde: `m2_execucoes_ingestao` (200) e `m2_cobertura_bairros` (40) | `POST /api/execucoes/disparar` → GitHub `workflow_dispatch` |
| Chaves de API (`/chaves`) | `m2_chaves_api` (sem o hash, até 200); "Contas conectadas": `m2_clientes_mcp(50, deslocamento)` (`m2_clientes`, `m2_tokens_mcp`, `m2_uso_mcp`) | `POST /api/chaves` (insert), `POST /api/chaves/[id]/revogar` (update `ativa`), `POST /api/clientes/[id]/bloquear` (`m2_bloqueia_cliente`) |
| [Cliente MCP] Entrar (`/oauth/entrar`) | — | Link para `GET /api/auth/google` (que grava `m2_clientes` via `m2_entra_cliente` no retorno) |
| [Cliente MCP] Autorizar conexão (`/oauth/autorizar`) | `m2_oauth_clientes` (pelo `client_id`), `m2_clientes` (conta da sessão) | Formulário para `POST /oauth/autorizar/decidir` (`m2_cria_codigo_oauth` → `m2_oauth_codigos`) |
| [Público] Privacidade (`/privacidade`) e Termos (`/termos`) | — (texto fixo) | — |

### 4.2 Rotas de servidor (painel e OAuth)

| Rota | Valida | Tabelas / serviço | Respostas |
|---|---|---|---|
| `POST /api/execucoes/disparar {rotina}` | admin (`requireAdmin`); rotina em `ROTINAS` | GitHub API com `GITHUB_TOKEN_DISPATCH`/`GITHUB_REPO` (só servidor, `src/server/github.ts`) | 204; 400 "Rotina inválida."; 401/403/500; 502 com a mensagem do GitHub |
| `POST /api/chaves {nome}` | admin; nome 3–60 | insert em `m2_chaves_api` (sessão, RLS) | 201 `{chave, prefixo}` com `no-store`; 400; 401/403; 500 |
| `POST /api/chaves/[id]/revogar` | admin; id uuid | update `ativa = false` (sessão, RLS) | 204; 404 (id malformado ou inexistente); 401/403; 500 |
| `POST /api/clientes/[id]/bloquear {bloquear}` | admin; id uuid; `bloquear` booleano | `m2_bloqueia_cliente` com a sessão | 204; 400 "Envie {bloquear: true\|false}."; 404 "Conta não encontrada." (id malformado); 401/403; 500 "Não foi possível alterar a conta." |
| `/api/mcp` e `/mcp` (rewrite) | token OAuth ou chave Bearer | ver 4.3 | ver 5.8 |

Rotas do OAuth do MCP (fora do proxy do painel; todas com `cache-control: no-store` e CORS aberto nas respostas JSON):

| Rota | Valida | Tabelas / serviço | Respostas |
|---|---|---|---|
| `GET /.well-known/oauth-protected-resource` e `…/mcp` | — | — | `{resource: <site>/mcp, authorization_servers: [<site>], bearer_methods_supported: ["header"]}` |
| `GET /.well-known/oauth-authorization-server` | — | — | Emissor, endpoints de autorização, token e registro; só `code`, `authorization_code`, `S256` e cliente público (`none`) |
| `GET /.well-known/openai-apps-challenge` | — | — | Código de verificação de domínio do diretório de plugins da OpenAI, em texto puro. É público e não dá acesso a nada; fora do contrato do MCP |
| `POST /oauth/registrar` (JSON) | `redirect_uris` 1–5, cada uma aceitável (https, ou http em localhost/127.0.0.1, até 500 caracteres, sem fragmento nem credenciais); `client_name` 1–100 opcional | `m2_registra_cliente_oauth` | 201 com `client_id`; 400 `invalid_client_metadata` ou `invalid_redirect_uri`; 429 `temporarily_unavailable`; 500 `server_error` |
| `GET /api/auth/google?volta=` | `volta` saneada (só `/oauth/autorizar?…`, senão `/oauth/entrar`) | Google (URL de consentimento) | 302 para o Google com cookie `m2_login_google` (state, verifier PKCE e volta; 10 min; caminho `/api/auth/google`); sem as variáveis do Google, 302 para `/oauth/entrar?erro=falha` |
| `GET /api/auth/google/callback` | `state` igual ao do cookie | Google (troca do código, chaves públicas), `m2_entra_cliente` | 302 para a volta com o cookie `m2_cliente` (sessão de 30 dias); erros → `/oauth/entrar?erro=falha\|pausado\|bloqueada` |
| `POST /oauth/autorizar/decidir` (form) | `Origin` igual a `NEXT_PUBLIC_SITE_URL`; sessão de cliente; os mesmos parâmetros da tela | `m2_oauth_clientes`, `m2_cria_codigo_oauth` | 303 para o `redirect_uri` com `code` e `state` (Permitir) ou `error=access_denied` (Cancelar); 403 `invalid_origin`/`login_required`; 400 com o código do erro; 500 `server_error` |
| `POST /oauth/token` (form ou JSON) | `grant_type = authorization_code`; `code`, `client_id`, `redirect_uri` e `code_verifier` de 43–128 caracteres | `m2_oauth_clientes`, `m2_troca_codigo_oauth` | 200 `{access_token, token_type: "Bearer"}`; 400 `unsupported_grant_type`, `invalid_request` ou `invalid_grant`; 401 `invalid_client`; 500 `server_error` |

### 4.3 Ferramenta MCP → tabelas
O MCP usa a **service role** (só em `src/server/`). Toda chamada lê também a credencial: com token `fpq_mcp_…`, `m2_usa_token_mcp` (`m2_tokens_mcp`, `m2_clientes`, grava `m2_uso_mcp` e `ultimo_uso_em`); com chave do painel, `m2_chaves_api` (confere a chave e grava `ultimo_uso_em`). E lê `m2_execucoes_ingestao` (última calibração concluída → `atualizado_em`; saúde) e `m2_cobertura_bairros` (saúde).

| Ferramenta | Tabelas / funções |
|---|---|
| `buscar_predio` | `m2_buscar_predio_por_endereco()` (`m2_predios`, `m2_bairros`, `m2_transacoes`) |
| `ficha_predio` | `m2_predios` + `m2_bairros`, `m2_plantas`; entorno por `m2_entorno_predio()` (`m2_predios`, `m2_censo_setores`); vizinhança por `m2_vizinhanca_predio()` (`m2_cargas_vizinhanca`, `m2_escolas`, `m2_comercios`); ocorrências por `m2_ocorrencias_predio()` (`m2_cargas_vizinhanca`, `m2_ocorrencias_predio`); conferido em `m2_predios_conferidos` e tombamento em `m2_tombamentos_predio` pela carga ativa de `m2_cargas_vizinhanca` (8.35) |
| `vendas_predio` | `m2_vendas_consolidadas` + `m2_unidades` |
| `m2_bairro` | `m2_mediana_bairro()` (`m2_vendas_consolidadas`, `m2_predios`, `m2_bairros`, `m2_plantas`), `m2_bairros`, `m2_cobertura_bairros`; tombados por `m2_cargas_vizinhanca`, `m2_tombamentos_predio` + `m2_predios`, `m2_predios_conferidos`, `m2_anuncios` e `m2_vendas_consolidadas` (8.36) |
| `comparaveis` | `m2_predios`, `m2_plantas`, `m2_vendas_consolidadas` + `m2_predios` + `m2_unidades` |
| `estimar_venda`, `abrir_calculadora_venda`, `calculadora_buscar_local`, `calcular_venda` (8.38) | `m2_clientes`, `m2_calculos`; busca por `m2_buscar_rua` e `m2_buscar_predio_por_endereco`; sem prédio, lê `m2_predios` e as vendas da rua ou do bairro e `m2_ipca`; com prédio, as leituras de `avaliar_apartamento`; grava por `m2_registra_calculo` |
| `abrir_formulario_relatorio`, `salvar_relatorio`, `registrar_relatorio`, `meus_relatorios`, `apagar_relatorio` (8.26) | `m2_tokens_mcp` (`cliente_id`, `ui_cliente`), `m2_clientes`, `m2_plantas`; a foto usa as leituras de `avaliar_apartamento` e `vendas_predio`; grava por `m2_salva_corretor` e `m2_cria_relatorio`; lê e apaga por `m2_relatorios_do_cliente` e `m2_apaga_relatorio` |

### 4.4 Rotina → tabelas

| Rotina | Lê | Grava |
|---|---|---|
| `ingestao-iptu` | `m2_bairros`, `m2_plantas`, `m2_execucoes_ingestao`; arquivo local, URL ou armazém de brutos | `m2_predios`, `m2_plantas`, `m2_unidades`, `m2_execucoes_ingestao`; bruto `iptu/<ano>.zip\|csv` |
| `ingestao-itbi` | página da Fazenda, `m2_execucoes_ingestao`, `m2_bairros`, `m2_unidades_por_sql()` | `m2_transacoes`, `m2_itbi_substituir_ano()` (`m2_transacoes`, `m2_vendas_consolidadas`, `m2_execucoes_ingestao`); bruto `itbi/<ano>.xlsx` |
| `coleta-anuncios` | `m2_vendas_consolidadas`, `m2_plantas`, `m2_predios`, `m2_bairros`, `m2_fatores_referencia`, `m2_anuncios`, `m2_buscar_predio_por_endereco()`; Firecrawl | `m2_predios` (`prioridade_coleta` via `m2_atualizar_prioridades`, `ultima_coleta_em`), `m2_anuncios` |
| `coleta-leiloes` | `m2_transacoes`, `m2_plantas`, `m2_predios`, `m2_unidades`, `m2_editais_leilao`, `m2_buscar_predio_por_endereco()`; Firecrawl; Claude API | `m2_editais_leilao`, `m2_predios.ultima_coleta_leilao_em` |
| `calibracao` | `m2_transacoes`, `m2_unidades`, `m2_plantas`, `m2_predios`, `m2_fatores_referencia`, `m2_anuncios`, `m2_editais_leilao`, `m2_vendas_consolidadas`, `m2_bairros` | `m2_transacoes` (ligação), `m2_anuncios` (recasamento), `m2_plantas` + `m2_calibracoes`, `m2_predios.fator_predio`, `m2_fatores_referencia`, `m2_vendas_consolidadas`, `m2_cobertura_bairros` |
| `vigia` | `m2_execucoes_ingestao`, `m2_cobertura_bairros`, `m2_buscar_predio_por_endereco()` | nada |

Todas as rotinas (menos a `vigia`) gravam a própria linha em `m2_execucoes_ingestao`.

---

## 5. Lógica das funcionalidades

### 5.1 Acesso ao painel (seção 6.1)
- **Proxy** (`src/proxy.ts`, a antiga middleware do Next 16): em toda requisição renova a sessão do Supabase, menos estáticos, `/api/mcp`, `/mcp`, `/.well-known/*`, `/oauth/*`, `/api/auth/google*`, `/privacidade` e `/termos` (o MCP e o fluxo do cliente não usam a sessão do painel). Sem usuário: rotas `/api/*` recebem **401** `{"erro":"Sessão expirada. Entre de novo."}`; telas vão para `/login`. Rotas públicas: `/login`, `/esqueci-senha`, `/redefinir-senha`, `/auth/confirmar`, `/auth/sair`.
- **Layout do painel**: a cada requisição faz `getUser()` e lê a própria linha em `m2_perfis`. Decisão (`accessDecision`): sem sessão → `/login`; falha ao ler o perfil → estado de erro, **sem desconectar**; sem perfil admin ativo → `/auth/sair?erro=sem-perfil`, que encerra a sessão e mostra no login "Acesso não autorizado. Fale com o administrador do Fechou por Quanto."; admin → menu lateral (grupos Base, Qualidade, Operação; rodapé com e-mail, "Sair" e selo dev/prod).
- **Rotas e server actions** de escrita chamam `requireAdmin()`: 401 sem sessão, 403 sem perfil, 500 se a leitura do perfil falhar.
- **Estados comuns**: cada tela tem `loading.tsx` (esqueleto) e `error.tsx` ("Não foi possível carregar esta tela.", o código do erro e "Tentar de novo"); há também `app/error.tsx` na raiz.

### 5.2 Login e senha
- **Entrar**: exige e-mail e senha ("Informe e-mail e senha."); erro do Auth → "E-mail ou senha inválidos." (o e-mail continua no campo); sucesso → Visão geral. Não existe autocadastro no painel (`enable_signup = false` no Auth). O cadastro aberto do 8.10 é só de contas de cliente MCP, fora do Supabase Auth (seção 5.9).
- **Esqueci a senha**: exige e-mail; chama `resetPasswordForEmail` com retorno em `/auth/confirmar?proximo=/redefinir-senha`; responde sempre "Se o e-mail estiver cadastrado, você vai receber um link para criar uma senha nova."
- **`/auth/confirmar`**: troca `token_hash` (ou `code` PKCE) por sessão e segue para `proximo` (só caminho interno); link inválido → `/esqueci-senha`.
- **Redefinir**: senha com pelo menos 8 caracteres e confirmação igual; erro → "Não foi possível trocar a senha. Peça um link novo."; sucesso → Visão geral.

### 5.3 Visão geral
Faixa com as 5 rotinas (ITBI, IPTU, Coleta de anúncios, Coleta de leilões, Calibração): data/hora da última execução (fim ou início) e o status, em vermelho se `falhou`; "nunca executada" se não houver. Abaixo, um card por bairro com a última foto de cobertura: % de cobertura em destaque, vendas em 24 meses e barra empilhada por selo com legenda. Sem nenhuma foto: "Nenhuma calibração concluída ainda."

### 5.4 Prédios
Formulário GET (funciona sem JavaScript) com bairro, selo (pior selo), "só com revisão pendente" e busca (até 200 caracteres); filtros e página ficam na URL. Valores inválidos viram "sem filtro". Chama `m2_listar_predios` com janela de 24 meses (`COBERTURA_JANELA_MESES`) e 50 por página. A linha abre a ficha. Vazio: "Nenhum prédio com esses filtros." A busca é por "contém" sobre o texto normalizado (não por similaridade).

### 5.5 Ficha do prédio
- id que não é uuid ou prédio inexistente → "Prédio não encontrado."
- Cabeçalho: endereço (e "também nº …" dos outros `numeros_imovel`), bairro, ano, pavimentos, padrão, unidades, "Vagas com cadastro próprio: sim/não", fator do prédio.
- `?aba=` abre a aba (plantas, vendas, anuncios, editais, historico).
- **Plantas**: área IPTU, área privativa (com ±faixa quando estimada), fator, selo (Confirmada mostra "revisão" ou "edital"), vagas inclusas, quartos, unidades, observações (especial, motivo da revisão). Ações:
  - **Confirmar área**: painel lateral com área privativa, vagas inclusas e observação, e as evidências da planta (anúncios casados à planta e editais casados a unidades dela, com área e link). O botão só habilita com área > 0 e observação (`canConfirm`). A action valida de novo ("Escreva a observação.", "Informe a área privativa.") e chama `m2_confirmar_area_planta`.
  - **Marcar/Desmarcar especial**: `m2_marcar_planta_especial`.
- **Vendas**: período 12/24/36 meses, 5 anos ou todas (padrão 24). Lista data, unidade, total, apartamento, vagas (valor e quantidade), área privativa, selo, m² privativo, m² IPTU e fora da curva, com o botão **Marcar/Desmarcar** (`m2_marcar_outlier`). Resumo: mediana do m² privativo das vendas com m² e não fora da curva, "n de N vendas", e a distribuição por selo dessas vendas (princípio 1). Vazio: "Nenhuma venda registrada neste prédio no período."
- **Anúncios**: domínio com link externo, áreas, atributos, status. Ações: **trocar a planta** (lista das plantas, ou "Só o prédio") e **Descartar** (com confirmação), via `m2_casar_anuncio`. Vazio: "Nenhum anúncio casado com este prédio."
- **Editais**: link da página e do PDF, complemento, matrícula, áreas, vagas, valor, data, status. Ações: **trocar a unidade** (apartamentos do prédio, ou "Só o prédio") e **Descartar**, via `m2_casar_edital`. Vazio: "Nenhum edital de leilão casado com este prédio."
- **Histórico**: as linhas de `m2_calibracoes` de todas as plantas, da mais recente. Vazio: "Nenhuma calibração registrada neste prédio."
- Erros das ações aparecem ao lado do botão: 42501 → "Acesso negado."; 22023 → a mensagem da função; P0002 → "Registro não encontrado."; outro → "Não foi possível salvar. Tente de novo." Depois de cada ação, a ficha, `/revisao`, `/evidencias` e `/predios` são revalidadas.

### 5.6 Qualidade
- **Fila de revisão**: filtros bairro e motivo. Grupos por motivo, cada um com a contagem total e até 20 itens (o filtro de motivo pagina o grupo), ordenados pelas vendas do prédio em 24 meses. Cada item traz o resumo das evidências montado no painel (ex.: "planta de 132 m²: anúncios com 94 e 107 m²; fator … × prédio …"; para venda: "venda de <data> (<unidade>): R$ …, R$ …/m²") e "Abrir ficha" na aba certa (plantas, ou vendas com período "todas"). Vazio: "Nada para revisar agora."
- **Evidências sem vínculo**: abas Anúncios (`ambiguo`, `sem_predio`) e Editais (`sem_predio`, `casado_predio`), até 200 linhas, filtros por domínio e status. **Vincular** abre um painel: busca o prédio por endereço (`m2_buscar_predio_por_endereco`, mínimo 3 caracteres), escolhe a planta ou a unidade (ou "Só o prédio") e chama `m2_casar_anuncio`/`m2_casar_edital`. **Descartar** chama a mesma função com prédio nulo. Vazio: "Nenhuma evidência sem vínculo com esses filtros."

### 5.7 Operação
- **Execuções**: selo de saúde por rotina (`loadHealth` → `avaliarSaude`, o mesmo da `vigia`: ok, atrasada, falhou, travada, volume anômalo, nunca executada, com o motivo) e botão **Executar agora**, que chama `POST /api/execucoes/disparar` e mostra "Pedido enviado ao GitHub. A execução aparece aqui quando começar." ou o erro. Lista as últimas 50 execuções (filtros rotina e status) com início, rotina, referência, status, lidas, gravadas, descartadas, duração e erro. Vazio: "Nenhuma execução com esses filtros." O disparo roda no GitHub Actions, contra o banco configurado lá (BANCO DE TESTE).
- **Chaves de API**: criar (nome 3–60; a chave de 32 bytes em base64url aparece uma vez com "Copie a chave agora. Ela não será mostrada de novo."), lista com nome, prefixo, criada em, último uso e situação, e **Revogar** (com confirmação). O banco guarda só o hash SHA-256. Vazio: "Nenhuma chave criada ainda."
  - **Contas conectadas** (8.10), na mesma tela: e-mail, criada em, último uso, chamadas em 24 h, conexões (tokens não revogados), situação (Ativa ou Bloqueada) e **Bloquear/Desbloquear**. Bloquear pede confirmação ("Bloquear esta conta? Os assistentes conectados por ela deixam de acessar o MCP."); desbloquear não. 50 contas por página (`?pagina=`), com "Anterior", "Próxima" e o total. Vazio: "Nenhuma conta conectada ainda." Erro da ação aparece ao lado do botão.

### 5.8 Servidor MCP (seções 6.3 e 13.2)
- Endereços: `/api/mcp` e `/mcp` (rewrite). Biblioteca `mcp-handler` 2.x, stateless; nome do servidor "Fechou por Quanto"; cada ferramenta com título legível (`TITULOS` em `ferramentas.ts`) e as dicas `readOnlyHint: true`, `destructiveHint: false` e `openWorldHint: false`, aplicadas num lugar só no registro (`handler.ts`). O teste de `tools/list` falha se faltar título, dica ou descrição de campo, ou se aparecer `anyOf`/`oneOf`/`nullable` (exigências do diretório de conectores do Claude). Instruções, descrições e mensagens descrevem o estado, sem dar ordens ao modelo (`diretorio.test.ts`).
- **Autenticação** (`src/server/mcp/auth.ts`): `Authorization: Bearer <credencial>`, com dois tipos:
  - começa com `fpq_mcp_` → token OAuth. Em `tools/call`, `m2_usa_token_mcp` confere o token, aplica a regra 11.22 (por conta e pela categoria: Básico 30 por minuto e 60 em 24 h; Pro 30 e 600; Admin sem limite), conta a chamada e grava `ultimo_uso_em`. Nas mensagens de protocolo (`initialize`, `notifications/*`, `tools/list`, `ping`), `checkToken` só confere o token (existe, não revogado, conta não bloqueada), sem contar nem aplicar o limite. No limite: **429** `{"erro":"Limite de uso atingido. Tente de novo em N segundos."}` ("N minutos" a partir de 120 s) com `Retry-After`;
  - qualquer outro valor → chave do painel: o SHA-256 precisa existir em `m2_chaves_api` com `ativa = true`; sem limite; `ultimo_uso_em` gravado com `after()` (depois da resposta).
  - Sem credencial, credencial desconhecida, token revogado ou conta bloqueada: **401** `{"erro":"Chave de API inválida ou revogada."}` com `WWW-Authenticate: Bearer realm="fechouporquanto", resource_metadata="<site>/.well-known/oauth-protected-resource"`. É esse cabeçalho que faz o cliente MCP abrir o OAuth sozinho. O 401 e o 429 levam os cabeçalhos CORS (`expose-headers: www-authenticate`).
- **Toda resposta** traz `fonte` ("ITBI Prefeitura de SP + IPTU GeoSampa + calibração Fechou por Quanto"), `atualizado_em` (fim da última `calibracao` concluída), `dados_desatualizados` e `motivo_desatualizacao` (O5: `loadHealth`, guardado 5 minutos por instância). Os valores de selo saem com os rótulos da seção 15 em `selo`, `selo_area` e nas chaves de `distribuicao_selos`.
- **Ferramentas**:

| Ferramenta | Entrada | Lógica | Mensagens |
|---|---|---|---|
| `buscar_predio` | `endereco` 3–200 | `m2_buscar_predio_por_endereco` com os padrões (0,4 e 5). Devolve `predio_id, endereco, bairro, ano_construcao, total_unidades, similaridade` | Vazio: "Este endereço não está na base do Fechou por Quanto, que hoje cobre …" |
| `ficha_predio` | `predio_id` uuid | Prédio (endereço, `numeros_imovel`, bairro, ano, pavimentos, padrão, total de unidades, `vagas_cadastro_proprio`, `fator_predio`) e plantas (`area_iptu, area_privativa, fator, selo, fonte_area, faixa_erro_pct, vagas_inclusas, quartos, qtd_unidades, especial`) | "Prédio não encontrado." |
| `vendas_predio` | `predio_id`, `meses` 1–120 (36) | Vendas consolidadas da janela, da mais recente (`data, unidade, valor_total, valor_apartamento, valor_vagas, area_privativa, selo_area, m2_privativo, m2_iptu, vagas_inclusas_area, fora_da_curva`), e `mediana` pela 11.17 calculada no app (`medianSummary`: sem fora da curva, com m², selo ≥ estimada; percentil linear; n, `distribuicao_selos`, `com_vagas_inclusas`) | Sem vendas: "Nenhuma venda registrada neste prédio no período. A ferramenta comparaveis mostra vendas parecidas no bairro." |
| `m2_bairro` | `bairro` (enum dos 10 slugs), `meses` 1–60 (24), `quartos` opcional | `m2_mediana_bairro` (11.17 no banco) + `pct_cobertura` da última foto do bairro. Devolve `bairro, mediana_m2_privativo, p25, p75, n_vendas, distribuicao_selos, com_vagas_inclusas, pct_cobertura, meses, quartos` | Slug sem linha: mensagem "fora da cobertura" |
| `comparaveis` | `predio_id`, `area_privativa` opcional, `meses` 1–120 (24), `limite` 1–30 (10) | Área de referência: a informada, ou a área privativa da planta com mais unidades que tenha área. Lê as vendas do mesmo bairro na janela com área ±20%; filtra década de construção ±1 (sem ano do prédio, não filtra), **exclui o próprio prédio**, ordena mesma rua primeiro e depois as mais recentes. Devolve `area_referencia`, `origem_area_referencia` (`informada`/`planta_mais_comum`), as vendas (com `predio_id`, `endereco`, `ano_construcao`) e a mediana | "Prédio não encontrado."; sem área: "O prédio ainda não tem área privativa em nenhuma planta. A ferramenta comparaveis aceita uma área privativa de referência (area_privativa)." |

- Falhas de leitura do banco lançam erro (não viram nulo em silêncio). Leituras de vendas são paginadas em 1.000.

### 5.9 OAuth do MCP e contas de cliente (seções 6.3 e 6.5; regras 11.21 e 11.22; épico 8.10)
Código em `src/server/oauth/` (servidor de autorização, pedido, contas e mensagens) e `src/server/auth/` (Google e cookies). Todos os endereços vêm de `NEXT_PUBLIC_SITE_URL`, nunca do Host da requisição. Limiares em `regras.ts` (seção "Épico 8.10").

Fluxo de quem cola `https://fechouporquanto.com.br/mcp` num assistente:
1. **Descoberta.** O assistente chama o MCP sem credencial e recebe o 401 com `resource_metadata`. Lê os metadados do recurso (RFC 9728) e do servidor de autorização (RFC 8414).
2. **Registro** (RFC 7591). `POST /oauth/registrar` cria o app em `m2_oauth_clientes`. Freio: 200 registros por hora; apps sem uso há 30 dias são apagados no registro seguinte.
3. **Autorização.** O assistente abre `/oauth/autorizar` com `response_type=code`, `client_id`, `redirect_uri`, `code_challenge` (S256) e `state`. A tela confere: app existe e o `redirect_uri` é exatamente um dos registrados; `response_type = code`; método S256 e desafio de 43 caracteres. Pedido inválido mostra "Pedido de conexão inválido" / "Volte ao seu assistente e comece a conexão de novo." e **nunca redireciona** (não vira redirecionador aberto).
4. **Login com Google**, se não há sessão de cliente. `/oauth/entrar` mostra "Conectar ao Fechou por Quanto" e o botão "Entrar com Google". `GET /api/auth/google` gera `state` e PKCE e vai ao Google com escopos `openid email` e `prompt=select_account`. No retorno, o callback confere o `state`, troca o código (até 5 s), valida o `id_token` com `jose` (assinatura pelas chaves públicas do Google, `aud` = `GOOGLE_CLIENT_ID`, `iss`, validade e `email_verified = true`) e chama `m2_entra_cliente`:
   - conta nova acima de 50 nas últimas 24 h → "Os cadastros novos estão pausados por hoje. Tente de novo amanhã." (11.21);
   - conta bloqueada → "Esta conta está bloqueada. Fale com o administrador do Fechou por Quanto.";
   - qualquer outra falha → "Não foi possível entrar com o Google. Tente de novo.";
   - sucesso → cookie `m2_cliente` (JWT HS256 com `SESSION_SECRET` de pelo menos 32 caracteres, HttpOnly, SameSite=Lax, Secure em produção, 30 dias) e volta para a autorização. O log não registra e-mail nem token.
5. **Consentimento.** Título "<app> quer acessar o Fechou por Quanto", o que poderá e o que não poderá fazer (textos da seção 15), o host de volta (o nome do app pode mentir; o endereço não), "Conectando como <e-mail>" com "Usar outra conta", e os botões Cancelar e Permitir.
6. **Decisão.** `POST /oauth/autorizar/decidir` exige `Origin` do próprio site e a sessão de cliente, e confere o pedido de novo. Cancelar volta com `error=access_denied`. Permitir grava o código (10 min, só o hash) e volta com `code` e `state` (303).
7. **Token.** `POST /oauth/token` troca o código por `fpq_mcp_` + 32 bytes em base64url, de forma atômica. Só o hash e o prefixo ficam no banco. Sem `expires_in` e sem refresh token. Código reapresentado revoga o token que ele gerou e responde `invalid_grant`.
8. **Uso.** Cada `tools/call` ao MCP passa por `m2_usa_token_mcp` (seção 5.8); as mensagens de protocolo só conferem o token (`checkToken`) e não contam. A recusa por limite não conta como chamada.

Bloqueio: o admin bloqueia a conta na tela Chaves de API. A partir daí a conta não entra, não autoriza, não troca código e seus tokens recebem 401 na hora. As páginas `/privacidade` e `/termos` dizem que remover o conector no assistente não cancela o acesso: o cancelamento é pedido por e-mail e o admin bloqueia a conta.

Testes: Vitest em `src/server/oauth/oauth.test.ts` (redirect_uri, S256, pedido de autorização, metadados, rota de token, `id_token` com chaves locais, cookie adulterado) e `src/server/mcp/handler.test.ts` (sem credencial, token ativo, token revogado ou de conta bloqueada, limite, chave do painel); pgTAP `130_oauth`; `scripts/test-oauth.mjs` contra um deploy (descoberta, registro, autorização sem sessão, token inválido). O login com Google não é automatizável.

### 5.10 Execução comum das rotinas (seção 12; O1)
- CLI: `npm run ingestao -- <rotina> [args]`. Aceita os nomes da 4.4 e os curtos `itbi`, `iptu`, `anuncios`, `leiloes`; e `vigia`. Nome inválido → "Rotina inválida: … Use uma de: …" e código 1.
- `runRoutine`: antes de abrir, marca `falhou` com "tempo esgotado" toda execução `em_andamento` iniciada há mais de 6 h; abre a linha `em_andamento`; ao terminar grava `concluida` com contagens, referência, URL, hash e caminho do bruto; em erro grava `falhou` com a mensagem e relança, e o processo sai com código 1 (o GitHub Actions manda e-mail).
- `withRetry`: repete só erros passageiros (timeout, deadlock, conexão, 502/503/504) com esperas de 1, 5 e 15 s, e só em operações idempotentes. Leituras grandes são paginadas em 1.000 (max_rows do PostgREST).
- Significado das contagens:

| Rotina | `linhas_lidas` | `linhas_gravadas` | `linhas_descartadas` |
|---|---|---|---|
| ingestao-iptu | linhas do CSV | unidades gravadas | lidas − unidades (inclui as fora dos CEPs) |
| ingestao-itbi | linhas das abas mensais (0 em "sem mudança") | guias novas inseridas | lidas − guias com bairro |
| calibracao | guias de compra e venda ligadas a unidade | vendas consolidadas | guias que não viraram venda nem vaga agregada |
| coleta-anuncios / coleta-leiloes | páginas raspadas | anúncios / editais gravados | fora da allowlist, sem área/"outro", ou mantidos por `casado_manual` |

### 5.11 `ingestao-iptu` (épico 8.2)
1. **Arquivo**, nesta ordem: `--arquivo` local (caminho padrão, carga anual manual); `IPTU_ARQUIVO_URL` (resposta HTML ou erro → falha com a orientação de baixar no navegador e rodar `--arquivo`, sem cair para o armazém); senão `iptu/<ano>.zip` ou `.csv` no armazém de brutos. Nada encontrado → falha "Arquivo do IPTU <ano> não encontrado…".
2. **Bruto**: guardado em `iptu/<ano>.<ext>`; a versão anterior vira `iptu/<ano>.anterior.<ext>`; mesmo hash não regrava.
3. **Leitura** em stream (`csv-parse`, `;`, UTF-8, ZIP lido sem extrair). Só as 14 colunas da allowlist (`iptu/colunas.ts`); coluna obrigatória faltando → falha listando as ausentes. Linhas fora dos prefixos de CEP dos bairros ativos são descartadas antes de acumular; SQL sem 11 dígitos ou área ilegível são inválidas.
4. **Montagem** (funções puras):
   - 11.3: uso começando com "APARTAMENTO EM CONDOMINIO" → apartamento; contendo "GARAGEM" → vaga; resto → outro.
   - 11.4: agrupa por setor, quadra e número de condomínio (vazio ou só zeros → descartado); grupo com menos de 4 apartamentos → descartado.
   - **Bairro do prédio** (lógica da 11.2 adaptada): campo bairro casando com os padrões de um bairro cujo prefixo casa com o CEP, pela maioria das unidades (empate → indefinido); senão voto por CEP de 8 dígitos entre prédios resolvidos pelo campo (≥ 60% e ≥ 2 votos, com prefixo); senão voto por setor+quadra. Indecidível → descartado.
   - 11.6: `vagas_cadastro_proprio` se há unidade vaga.
   - 11.7: ordena os apartamentos por área e abre planta nova quando a área se afasta mais de 3% da mediana da planta corrente; `area_iptu_referencia` = mediana. Andar: número do complemento com até 4 dígitos; tira 1 dígito se o número tem até 2 dígitos e 2 se tem 3 ou mais ("APTO 72" → 7, "AP 24" → 2, "APTO 1201" → 12).
   - Atributos do prédio: logradouro normalizado (11.5) e número mais frequentes; todos os números em `numeros_imovel`; CEP, ano e padrão mais frequentes; maior número de pavimentos.
   - Os descartes saem no log por motivo.
5. **Gravação** idempotente em lotes de 500 com retry: upsert de `m2_predios` por `chave_predio`; cada planta nova casa com a planta existente do prédio mais próxima a até 3% (atribuição gulosa), preservando área, selo e confirmação; planta `confirmada` + `revisao_manual` recebe as unidades mas não é regravada (11.11); grupos sem par viram plantas novas; plantas antigas sem par não são apagadas; upsert de `m2_unidades` por `sql`.

### 5.12 `ingestao-itbi` (épico 8.3)
1. **Planilhas**: com `--arquivo`, o arquivo local; sem ele, lê `ITBI_PAGINA_URL`, extrai todos os links `.xlsx` e baixa cada um (User-Agent de navegador). Página fora do ar, sem links ou download HTML/≠ 200 → falha. O **ano** vem das abas `MMM-AAAA` (o nome do arquivo não diz o ano); abas de anos diferentes → falha. Só anos ≥ 2021; um argumento de ano restringe a ele.
2. **Uma execução por ano**. Falha num ano registra `falhou` nele, segue para os outros e no fim relança o primeiro erro.
3. **Sem mudança**: hash igual ao da última execução `concluida` do ano → conclui com 0 lidas/0 gravadas, sem regravar o bruto e sem substituir a anterior.
4. **Leitura** pelo leitor próprio `shared/xlsx.ts` (não o streaming do exceljs). Só abas mensais; colunas pelo **nome** normalizado do cabeçalho com sinônimos (19 campos usados; as demais ignoradas, inclusive repetidas); aba sem cabeçalho usa o de outra aba mensal compatível. SQL e CEP preenchidos com zeros; data serial do Excel convertida; matrícula só dígitos; proporção % → fração.
5. **Regras por guia**: `hash_linha` (11.1, todos os valores originais da linha, em ordem, unidos por `|`); `eh_compra_venda` (natureza "1."); 11.14 (fração ≥ 1 ou nula e complemento casando a regex).
6. **Bairro (11.2)**: (1) campo casando com os padrões de exatamente um bairro → `campo`; (2) SQL no IPTU → bairro do prédio → `iptu`; (3) voto por CEP de 8 dígitos entre as guias do ano resolvidas em 1–2 (≥ 60%, ≥ 2) → `cep`; (4) voto por setor+quadra → `quadra`. O CEP da guia precisa começar com um prefixo do bairro escolhido; senão a guia é descartada. Descartes por motivo e resumo por origem vão para o log.
7. **Gravação**: insert em lotes de 1.000 com `on conflict (hash_linha) do nothing` (guias idênticas na mesma planilha entram uma vez); `unidade_id`/`predio_id` pelo SQL (`m2_unidades_por_sql` em lotes de 1.000). Ao fim, `m2_itbi_substituir_ano` (11.1). Se algo falhou antes, a substituição não roda.
8. **Saída para o Actions**: grava `calibrar=true|false` no `GITHUB_OUTPUT` (verdadeiro se algum ano leu linhas), e o workflow só calibra se mudou (9.2).

### 5.13 `calibracao` (épicos 8.4 e 8.6)
Ordem:
1. **Ligação tardia** (`m2_ligar_transacoes_unidades`, 9.2).
2. **Recasamento dos anúncios** `casado_predio`/`ambiguo` não manuais com a função da 11.8, usando o `fator_predio` ou o fator de referência **gravados pela execução anterior**; grava só o que mudou.
3. **Selos das plantas** (`selos.ts`, puro; regras 11.9 a 11.12). Planta `confirmada` + `revisao_manual` fica intocada (e o SQL também barra).
   - Evidências de anúncio: anúncios `casado_planta` com área; página de condomínio com faixa num prédio de 2 plantas dá o mínimo à menor e o máximo à maior.
   - Anúncios: 1 evidência → `indicativa`; ≥ 2 a até 3% da mediana de todas → `calibrada` com a mediana das concordantes; senão ≥ 2 a até 8% → `indicativa`; senão "divergente" (sem área, revisão `anuncios_divergentes`). Fonte `anuncio` se alguma evidência é anúncio, senão `pagina_condominio`.
   - Editais `casado_unidade` com área: um, ou vários que concordam a 3% → `confirmada`, fonte `edital_leilao`, área = mediana (vale mesmo contra os anúncios); edital a mais de 5% da área dos anúncios → revisão `edital_divergente`, mantendo a área do edital; vários que discordam → não confirma e revisão `edital_divergente`.
   - `quartos` = mediana dos anúncios; `vagas_inclusas` = 0 se o prédio tem vaga própria, senão vagas do edital vinculadas à área, senão mediana dos anúncios, senão nulo.
   - Especial (11.12): a planta de maior área IPTU com ≤ 2 unidades e ≥ 1,4 × a seguinte vira `especial`; o pipeline só marca, nunca desmarca; a revisão `planta_especial` abre quando a planta passa a especial e fica até o admin resolver.
   - **Fatores de referência (11.10)** sobre plantas `calibrada`/`confirmada` não especiais: grupos (bairro, década, vaga própria), (década, vaga própria) e (vaga própria); só ≥ 8 plantas; p25/p75 lineares.
   - **Estimadas**: sem evidência → área = área IPTU × fator do grupo mais específico disponível, selo `estimada`, fonte `fator_referencia`, `faixa_erro_pct = (p75 − p25)/mediana × 100 / 2`; sem grupo → `sem_dado` com área nula.
   - **`fator_predio`** = mediana dos fatores ≥ indicativa; com ≥ 2 dessas plantas, fator a mais de 10% → `fator_incoerente`.
   - Um motivo por planta: `edital_divergente` > `fator_incoerente` > `anuncios_divergentes` > `planta_especial`.
   - Gravação em lotes de 500 por `m2_aplicar_calibracao_plantas` (+ histórico quando área, fator, selo ou fonte mudam), `m2_atualizar_fator_predio`, `m2_substituir_fatores_referencia`.
4. **Vendas consolidadas** (8.4), já com as áreas novas: guias de compra e venda com unidade, fora as da 11.14; por prédio e data, cada apartamento recebe guias de vaga do mesmo prédio e dia (11.15), até 3, distribuídas pela menor diferença de matrícula (sem matrícula vai para o fim; vaga sem apartamento e unidade "outro" ficam fora); campos de valor, área, selo, `m2_privativo` e `m2_iptu` como na seção 1.
   - **Fora da curva (11.16)**: venda marcada pelo admin mantém o valor dele; `valor_apartamento < 0,5 × valor_venal_referencia` → fora; com m², a referência é a mediana do prédio se ele tem ≥ 3 vendas com m² na janela de 36 meses que termina na data da venda, senão a do bairro no mesmo selo; **a própria venda não entra**; fora se < 0,6 × ou > 1,6 × a referência.
   - Upsert por `transacao_apartamento_id` (sem enviar `marcado_manual`) e `m2_vendas_remover_obsoletas`.
5. **Cobertura**: uma linha por bairro em `m2_cobertura_bairros` com as vendas dos últimos 24 meses por selo e `pct_cobertura` (sem indicativa). Inserção sem retry (não é idempotente).

### 5.14 `coleta-anuncios` (épico 8.5)
1. **Prioridade (11.13)**: recalcula `prioridade_coleta` de todos os prédios = vendas consolidadas dos últimos 24 meses × peso do pior selo (sem_dado 4, estimada 3, indicativa 2, calibrada/confirmada 0); escolhe até 150 com prioridade > 0 e `ultima_coleta_em` nula ou com mais de 90 dias. `--predio <chave>` força um prédio.
2. **Busca** Firecrawl v2: `"<logradouro sem o tipo>, <número>" <bairro> São Paulo` com `site:` dos 3 domínios, até 5 resultados.
3. Só URLs cujo host é um domínio da allowlist ou subdomínio; outras nunca são raspadas.
4. **Scrape** com o schema da 13.3 e o markdown da página; allowlist positiva de campos; "null" vira nulo; `outro` ou sem área → não grava. `checkTotalArea`: se a área extraída é igual a uma "área total" do texto e diferente de toda área útil/privativa, troca pela útil; se só há área total, descarta.
5. **Casamento (11.8)**: prédio por `m2_buscar_predio_por_endereco("<logradouro>, <número>", 0,6, 1)` (confiança = similaridade) ou pelo nome do condomínio igual ao de outra página já casada no mesmo número; planta: prédio de planta única → direto; faixa com 2 plantas → menor planta; área ÷ fator (prédio ou referência) com plantas a até 12%: uma → `casado_planta`, várias → `ambiguo`, nenhuma ou sem fator → `casado_predio`; sem prédio → `sem_predio`.
6. **Gravação**: upsert por `url`, exceto anúncio com `casado_manual` (não é tocado; se a leitura disso falhar, erro em vez de gravar às cegas).
7. Ao fim do prédio, `ultima_coleta_em = agora`.
- **Limites e erros**: teto de créditos (`FIRECRAWL_MAX_CREDITOS_EXECUCAO`, padrão 100 no código): antes de cada chamada, se o custo previsto (busca 2, scrape 5) passa do teto, a rodada para e **conclui**, com "créditos usados: N de T (parou no teto)" no log. 429/5xx: 3 tentativas com 10, 30 e 90 s; depois o prédio é pulado **sem** atualizar `ultima_coleta_em`.

### 5.14.1 `coleta-fila` e calibração sob demanda (épico 8.20; regra 11.24)
- **Entrada na fila (MCP).** `ficha_predio`, `vendas_predio` e `comparaveis` (prédio de referência) chamam `calibrationFor` (`src/server/mcp/calibracao.ts`): lê as plantas do prédio; se alguma planta não especial é `estimada` ou `sem_dado` e a requisição veio com token OAuth (o `mcpHandler` abre `contextoMcp`, um `AsyncLocalStorage` com o id do token), chama `m2_enfileira_calibracao(prédio, token, FILA_MAX_PREDIOS_CONTA_DIA, COLETA_RECOLETA_DIAS)`. A função, com trava consultiva por prédio e por conta, devolve `na_fila` (entrou ou já estava), `coletado` (coleta há menos de 90 dias), `sem_conta` ou `limite` (10 prédios novos da conta em 24 h). A resposta ganha `calibracao: { situacao, mensagem }` (mensagens da seção 15). Chave do painel não enfileira.
- **Rotina (`src/anuncios/fila.ts`, `.github/workflows/coleta-fila.yml`, de hora em hora no minuto 23).** Soma `creditos_firecrawl` das execuções `coleta-fila` das últimas 24 h; orçamento = mínimo entre `FILA_MAX_CREDITOS_DIA` (150) menos o gasto e o teto por execução (`ANUNCIO_MAX_CREDITOS_EXECUCAO`). Sem orçamento ou com a fila vazia, termina sem abrir execução. Senão pega até `FILA_MAX_PREDIOS_EXECUCAO` (30) prédios `na_fila`, do mais antigo, marca `coletando` e roda `runAdsCollection` com `predioIds` e `rotina: "coleta-fila"` (o fluxo da 5.14 sem a prioridade). Depois, quem teve `ultima_coleta_em` gravada vira `coletado` (com `execucao_id`); o resto volta para `na_fila`. Em erro, todos voltam e o erro sobe. O workflow roda a `calibracao` só se a fila gravou algum anúncio (`calibrar` no `GITHUB_OUTPUT`).
- **Créditos.** `runAdsCollection` devolve `creditosFirecrawl`, gravado em `m2_execucoes_ingestao.creditos_firecrawl` (todas as coletas de anúncios).
- **Saúde (O2).** `coleta-anuncios` (agora manual) e `coleta-fila` têm `SAUDE_ATRASO_MAXIMO_DIAS = null`: só falha e execução travada contam. A `calibracao` é cobrada a cada 35 dias. `loadHealth` lê as últimas `VIGIA_EXECUCOES_LIDAS_POR_ROTINA` (50) execuções de cada rotina, uma consulta por rotina: antes era uma janela única de 200, que a fila de hora em hora encheria em ~4 dias.
- **Prédio preso.** No início de cada execução, quem está em `coletando` há mais de `FILA_COLETANDO_EXPIRA_MIN` (60 min, pelo `atualizado_em`) volta para `na_fila` (execução que morreu por timeout ou cancelamento).
- **Créditos de execução que falha.** `runRoutine` expõe `exec.creditosFirecrawl`; a coleta o preenche, e `fail` grava os créditos mesmo quando a rodada falha, para o teto do dia não subcontar.
- **Concorrência.** `coleta-fila.yml` tem grupo próprio: no grupo da coleta manual, o agendamento horário cancelaria uma rodada manual pendente. As duas podem coincidir; o upsert por `url` dos anúncios tolera isso.

### 5.15 `coleta-leiloes` (épico 8.5.1)
1. **Alvos (11.19)**: (a) prédios com guia de natureza "4." ou "17." nos últimos 36 meses, da mais recente; (b) os 100 de maior prioridade sem planta `confirmada`; o filtro de `ultima_coleta_leilao_em` (nula ou > 180 dias) vem **antes** do corte dos 100; teto `LEILAO_MAX_ALVOS_EXECUCAO` (100).
2. **Busca**: `"<logradouro sem o tipo>, <número>" leilão São Paulo` com `site:` da allowlist (`LEILAO_DOMINIOS` ou a lista A10), até 3 resultados; só domínios da lista são raspados.
3. **Página do lote** com o schema 13.3 estendido; não sendo lote de leilão → descartada.
4. **PDF** (só se a página não trouxe área privativa e o link é da allowlist): baixado para memória (tem de começar com `%PDF` e ter até 23 MB), lido pela Claude API (`claude-sonnet-5`, schema da 13.4), filtrado pela allowlist e descartado. Teto `CLAUDE_MAX_DOCUMENTOS_EXECUCAO` (150). O documento prevalece e a página completa; área total menor que a privativa vira nula. PDF que não baixa, ou erro permanente (4xx exceto 408/409/429) da Claude API → ignora o PDF; erro transitório → pula o alvo.
5. Sem nenhuma área → não grava.
6. **Casamento (11.20)**: prédio pelo endereço (critério da 11.8); unidade por (1) matrícula de guia do ITBI de uma única unidade do prédio, (2) chave do complemento ("AP <n>" + " BL <b>") igual à de exatamente uma unidade, (3) senão `casado_predio`; sem prédio → `sem_predio`.
7. Upsert por `url`, exceto `casado_manual`; `ultima_coleta_leilao_em` atualizado ao fim do alvo; alvo pulado por erro de API não atualiza. Nada é escrito em disco nem no Storage.

### 5.16 `vigia` (O3) e saúde (O2)
`avaliarSaude` por rotina, nesta ordem: **travada** (em andamento > 6 h) → **falhou** (a última terminada falhou) → **nunca_executada** → **atrasada** (sem concluída há mais de 35 dias no ITBI, 400 no IPTU, 8 nas coletas e na calibração) → **volume_anomalo** (a última concluída com mudança gravou menos de 50% da mediana das 3 anteriores da mesma referência; "sem mudança" do ITBI não conta) → ok. Também alerta queda de cobertura de mais de 5 pontos entre as duas fotos mais recentes de um bairro. A `vigia` imprime o relatório, faz a sonda `m2_buscar_predio_por_endereco('Rua Joaquim Antunes, 577')` e sai com 1 se houver qualquer problema. Não grava execução.

### 5.17 Automações (`.github/workflows/`)
Todos com Node 22, `npm ci`, `concurrency` por rotina, `permissions: contents: read` e segredos/variáveis do repositório.

| Workflow | Quando | Passos |
|---|---|---|
| `ingestao-itbi.yml` | dia 8, 09:10 UTC (06:10 BRT), e manual | `ingestao -- itbi` sem ano: todas as planilhas da página, a partir de 2021 (brutos no R2); `calibracao` só se `calibrar == 'true'` |
| `ingestao-iptu.yml` | **só manual**, input `ano` opcional (vazio = ano corrente, passado por `env`) | `ingestao -- iptu <ano>` lendo `iptu/<ano>.zip` do R2; depois `calibracao` |
| `coleta-anuncios.yml` | segunda 08:40 UTC (05:40 BRT), e manual | `anuncios` com `FIRECRAWL_MAX_CREDITOS_EXECUCAO` (variável = 50); depois `calibracao` |
| `coleta-leiloes.yml` | quarta 08:40 UTC, e manual | `leiloes`; depois `calibracao` |
| `calibracao.yml` | manual ("Executar agora") | `calibracao` |
| `vigia.yml` | todo dia 10:00 UTC (07:00 BRT), e manual | `ingestao -- vigia` |
| `ingestao-censo.yml` | **só manual** | Baixa do FTP do IBGE os 3 zips dos Agregados por setor (`basico`, `domicilio1`, `demografia`) e o CNEFE de São Paulo (~186 MB); `ingestao -- censo <pasta>`. Rodar de novo quando entrarem prédios novos |
| `ingestao-vizinhanca.yml` | dia 20, 06:47 UTC (03:47 BRT), e manual | Baixa o Censo Escolar mais recente do INEP (com o intermediário da GlobalSign tirado do AIA, porque o servidor não o envia; a verificação TLS fica ligada), os 10 `Estabelecimentos*.zip` e, desde o 8.25, os 10 `Empresas*.zip` (~1,3 GB) do mês mais recente completo da Receita (WebDAV público do SERPRO, ~6,8 GB, 4 downloads ao mesmo tempo porque o servidor limita cada conexão a ~0,7 MB/s, com `curl -C -` e novas tentativas; a listagem dos meses também tenta 6 vezes, ~7 min, e, se o servidor seguir fora do ar, falha com "Servidor da Receita fora do ar") e o CNEFE; `ingestao -- vizinhanca <pasta> <AAAA-MM>`. `NODE_OPTIONS=--max-old-space-size=6144`; limite de 300 min (a primeira carga, com o download em série, levou 2h24) |
| `ingestao-ocorrencias.yml` | dia 28, 07:13 UTC (04:13 BRT), e manual | Baixa `SPDadosCriminais_<ano>.xlsx` e `CelularesSubtraidos_<ano>.xlsx` do ano corrente e do anterior no portal da SSP-SP (em janeiro, sem o arquivo do ano novo, o anterior e o de antes dele); `ingestao -- ocorrencias <pasta>`. A SSP atualiza o ano corrente por volta do dia 26. Se o portal não conectar em 30 s (ele recusa o GitHub desde 26/12/2026), cada planilha vem pela função `m2-ssp-espelho` do Supabase (`supabase/functions/`), que a copia em partes para `m2_brutos/ssp/` (8.34). `NODE_OPTIONS=--max-old-space-size=6144`; limite de 90 min |
| `ingestao-tombamento.yml` | dia 20, 08:41 UTC (05:41 BRT), e manual | Baixa do WFS do GeoSampa a camada `geoportal:patrimonio_cultural_bem_tombado` em GeoJSON, só com as propriedades que a carga usa, e roda `ingestao -- tombamento <arquivo>` (8.35). Limite de 20 min |
| `ci.yml` | push no `main` e PR | typecheck, test, build; job à parte com `supabase start` e `supabase test db` |


### 5.18 `censo` (épico 8.22; regra 11.26)
`npm run ingestao -- censo <pasta>` lê da pasta os 3 arquivos dos Agregados (`.csv` ou `.zip`; prefere o `.csv`) e o CNEFE do município. Falta algum, erra dizendo qual.
1. Lê todos os prédios (`fetchAllPages`) e monta o índice só com os CEPs e logradouros deles.
2. Uma passada no CNEFE (5,7 milhões de endereços; `COD_SETOR` com sufixo "P", fica com os 15 primeiros caracteres): guarda os endereços que interessam e soma o centro de cada setor.
3. Liga cada prédio, nesta ordem: mesmo CEP e número (`endereco`); mesmo CEP e número a até `CENSO_NUMERO_VIZINHO_MAX` (`numero_vizinho`); mesmo logradouro e número (`logradouro`); só o CEP (`cep`). O setor é o mais votado (empate vai para o menor código); a coordenada é a média dos endereços achados. Método cujos endereços não têm coordenada passa para o próximo.
4. Lê os Agregados (`;`, latin1; "X" vira nulo) e grava `m2_censo_setores` (todos os setores, com ou sem centro) e `m2_ligar_predios_censo`, em lotes de 500 com `withRetry`.

Não grava `m2_execucoes_ingestao` (como o IPCA): imprime o resumo no console (setores, setores sem centro, endereços lidos, prédios por método). É idempotente.

No MCP, `ficha_predio` e `avaliar_apartamento` chamam `m2_entorno_predio` com `CENSO_RAIO_ENTORNO_M` (500 m). Abaixo de `CENSO_MIN_MORADORES_ENTORNO` (1.000) moradores, ou se a leitura falhar, o campo `entorno` vem nulo e o texto da história não muda. Com dado, a resposta traz `entorno` (moradores, domicílios, % de apartamentos, moradores por domicílio, % até 14 anos, % de 60 anos ou mais, cada um com o valor da cidade) e a frase entra no fim de `historia.texto`.

### 5.19 `vizinhanca` (épicos 8.23 e 8.25; regra 11.27)
`npm run ingestao -- vizinhanca <pasta> <AAAA-MM>` lê da pasta o Censo Escolar (`microdados_censo_escolar_<ano>.zip`, o ano mais alto, ou o `microdados_ed_basica_<ano>.csv`), os 10 `Estabelecimentos0..9.zip` e os 10 `Empresas0..9.zip` (8.25) da Receita do mês informado e o CNEFE. Faltando um dos 10 de cada, erra antes de mexer no banco (um Estabelecimentos a menos apagaria comércio de verdade; uma Empresas a menos deixaria parte do comércio sem a natureza jurídica).
1. Censo Escolar (`;`, latin1, pelo nome da coluna): só `CO_MUNICIPIO = 3550308`, `TP_SITUACAO_FUNCIONAMENTO = 1` e `IN_REGULAR = 1` (7.052 escolas em 2024). O tipo do logradouro, quando o INEP o põe em `DS_COMPLEMENTO`, volta para o logradouro.
2. Estabelecimentos (sem cabeçalho, pela posição do layout da Receita, `POSICOES_RECEITA`): pré-filtro barato pelo código `"7107"` antes de quebrar a linha; depois situação `02`, CNAE principal num dos grupos e complemento sem apartamento (`VIZINHANCA_COMPLEMENTO_APARTAMENTO`). Linha que não quebra em 30 colunas conta como ilegível. Do estabelecimento saem também o nome fantasia (`tradeName`: espaços arrumados; nulo se vazio, sem letra ou com 11+ dígitos seguidos) e o CNPJ básico, que fica só em memória.
2a. Empresas (8.25; sem cabeçalho): só as linhas cujo CNPJ básico está no comércio lido; a natureza jurídica é lida contando do fim (a razão social, que pode ter aspas, nunca sai da linha). `commerceName` grava o nome só se a empresa foi achada e a natureza não está em `RECEITA_NATUREZAS_SEM_NOME` (2135 e 2305).
3. Uma passada no CNEFE com o índice só dos CEPs e logradouros das escolas e empresas; cada uma é localizada com a ordem da 11.26 (`linkBuilding`). A não localizada fica fora.
4. Para cada fonte: apaga restos de cargas que falharam, insere a carga nova (id novo) em lotes de 500 com `withRetry`, ativa com `m2_ativar_carga_vizinhanca` e apaga a anterior.

Não grava `m2_execucoes_ingestao` (como o Censo): imprime o resumo (lidas, gravadas, por método, por rede e por grupo). Medição local de 18/12/2026, com 1 dos 10 arquivos da Receita: escolas 4.948 por endereço, 1.180 por número vizinho, 107 por logradouro, 759 por CEP e 58 não localizadas (99,2%); comércio 10.348 empresas, 98,2% localizadas; pico de 0,83 GB de memória e 2 minutos. Produção, 18/12/2026, com os 10 arquivos: 6.994 escolas e 143.208 empresas gravadas (101.075 por endereço, 22.344 por número vizinho, 9.271 por logradouro, 10.518 por CEP, 2.687 não localizadas, 98,2%), em 4 minutos de carga.

No MCP, `ficha_predio` e `avaliar_apartamento` chamam `m2_vizinhanca_predio` com `VIZINHANCA_RAIO_ESCOLAS_M` (1.000), `VIZINHANCA_RAIO_COMERCIO_M` (300 desde o 8.25; era 500), `VIZINHANCA_ESCOLAS_LISTADAS` (5) e `VIZINHANCA_COMERCIOS_LISTADOS` (3, 8.25). Desde 21/12/2026 há uma segunda chamada, ao mesmo tempo, com `VIZINHANCA_RAIO_MERCADOS_M` (500) no lugar do raio do comércio e sem escolas: dela saem só a contagem e os mais próximos dos mercados (`comercio.raio_mercados_m` = 500). `RAIOS_PROPRIOS` em `dados.ts` lista os grupos com raio próprio (hoje só os mercados; o hospital teve 1 km no 8.31 e saiu no mesmo dia, porque o CNAE também é de firma de médico). Os doze grupos novos do 8.31 (papelarias a agências bancárias) entram no campo com contagem e `mais_proximos`; no texto, só a contagem ("Também a até 300 m: ..."), para o parágrafo não crescer demais. O campo `vizinhanca` traz as escolas (total, públicas, particulares e as mais próximas com nome, rede por extenso, etapas e distância) e o comércio por grupo, com `mais_proximos` (8.25: nome fantasia em iniciais maiúsculas por `tradeNameForReading` e distância; o texto cita o mais próximo de cada grupo), com as fontes e o aviso de que empresa ativa não quer dizer loja aberta; a frase entra no fim de `historia.texto`, depois do entorno. Sem coordenadas, sem carga ou com a leitura fora do ar, o campo não vem.

### 5.20 `ocorrencias` (épico 8.24; regra 11.28)
`npm run ingestao -- ocorrencias <pasta>` lê da pasta `SPDadosCriminais_<ano>.xlsx` e `CelularesSubtraidos_<ano>.xlsx` (com `shared/xlsx.ts`, pelo nome do cabeçalho; aba sem as colunas é pulada, e nenhuma aba reconhecida é erro de layout).
1. Usa o ano mais alto dos crimes e exige os celulares do mesmo ano; o último mês é o maior `MES_ESTATISTICA` lido, e a janela são os `OCORRENCIAS_JANELA_MESES` (12) que terminam nele. Se a janela começa no ano anterior, exige e lê os dois arquivos desse ano.
2. Grupos pelos limiares de `regras.ts` (`OCORRENCIAS_NATUREZAS` e `OCORRENCIAS_RUBRICAS_CELULAR`). Fica fora a linha sem posição (nula ou zero, como as de divulgação vedada), fora da caixa dos prédios ou repetida (delegacia, ano e número do boletim no mesmo grupo, entre arquivos).
3. Conta por prédio a até `OCORRENCIAS_RAIO_M` (500 m) numa grade com células do tamanho do raio (9 células por prédio, haversine); todo prédio com coordenadas ganha linha, com zeros.
4. Apaga restos de cargas que falharam, insere em lotes de 500 com `withRetry`, ativa com `m2_ativar_carga_vizinhanca` (fonte `ocorrencias`, `registros` = ocorrências na janela) e apaga a carga anterior.

Medido com os 8.115 prédios e as planilhas de 2025 e 2026 (18/12/2026, banco local): 2 min 10 s, janela nov/2025 a out/2026, 224.086 ocorrências na janela; mediana por prédio de 145 roubos, 555 furtos, 1 roubo e 29 furtos de veículo, 95 roubos e 295 furtos de celular.

No MCP, `ficha_predio` e `avaliar_apartamento` chamam `m2_ocorrencias_predio`. O campo `ocorrencias` traz as seis contagens, a mediana do bairro (com 2+ prédios), a fonte e o aviso "São ocorrências registradas em boletim, não todas as que aconteceram"; a frase entra no fim de `historia.texto`, depois da vizinhança, só com números, período e fonte (nenhum adjetivo). Sem carga, com o prédio fora dela ou com a leitura fora do ar, o campo não vem. O `sobre` lista a fonte e o quadro de fontes do site mostra as ocorrências da carga ativa (`registros`).

### 5.21 Relatório do imóvel (épico 8.26; regra 11.29)
**Formulário no chat (MCP Apps), portado do Reuna.** `apps/web/ui/formulario` é um HTML único (vite + `vite-plugin-singlefile`, montado por `npm run build:ui`, que roda antes de `dev`, `build`, `typecheck` e `test`) embutido em `src/server/mcp/ui/generated.ts` (fora do git; teto `FORMULARIO_HTML_MAX_BYTES`). O recurso é `ui://fechouporquanto/formulario-<hash>.html`, com o hash do conteúdo. O contrato está em `src/lib/formularios.ts`: o servidor descreve campos, valores e `fixos` (o prédio, enviado sempre); o formulário desenha, valida o obrigatório, chama `salvar_<acao>` e trava depois do sucesso (sem segundo relatório no segundo clique). Segue o tema do assistente.

**Modo por token.** O `mcpHandler` lê `cliente_id` e `ui_cliente` do token OAuth (`tokenAccount`) e põe no contexto. `suporteAUi` lê a capacidade no `initialize` de 2025 (`params.capabilities`) ou em qualquer request da revisão 2026-07-28 (`params._meta`); quando muda, grava em `ui_cliente` antes de responder. Sem informação, o modo é "sem formulário". Como o `mcp-handler` cria o servidor a cada request dentro do contexto, `registrarFerramentasDoRelatorio` registra só o que vale para a conta e o modo; sem conta (chave do painel), nada.

**Prévia sem formulário.** `registrar_relatorio` sem `confirmar` devolve a prévia e um token `<exp>.<hmac>` (`PREVIA_SEGUNDOS` = 600) sobre o id do token OAuth, a ação e os dados já normalizados pelo zod (JSON canônico). Com `confirmar` e o token, confere em tempo constante e gera. O segredo é `MCP_PREVIEW_SECRET` (32+ caracteres) ou, sem ele, um HMAC da chave de serviço do Supabase.

**Capítulos.** `CAPITULOS_RELATORIO` (vendas, prédio, moradores, escolas e comércio, ocorrências): booleanos `incluir_*`, todos verdadeiros por padrão; no formulário, um `marcar` por capítulo. `fotoDosDados` tira da história os parágrafos que viraram capítulo e não grava o capítulo desmarcado (`vendas_predio` fica nulo sem as vendas).

**Gerar.** `validarRelatorio` normaliza (campo em branco vira ausente: nome, CRECI, UF e telefone são opcionais, CRECI exige nome e a UF só fica com CRECI, padrão SP; nome sem espaços repetidos, CRECI em maiúsculas, UF, telefone só com dígitos e sem o 55, preço em reais de "R$ 1.500.000,00") e devolve erro por campo sem repetir o valor. `gerarRelatorio`: com prévia confirmada, o código sai do token (`codigoDaPrevia`, HMAC) e, se o relatório já existe, devolve ele sem gravar; senão `fotoDosDados` chama `runTool` de `avaliar_apartamento` (com a área da planta escolhida, se não há unidade) e de `vendas_predio` (36 meses), tira `resumo_whatsapp`, `calibracao` e `vendas_base`, lista até `RELATORIO_VENDAS_LISTADAS` vendas sem as fora da curva e só as de tamanho parecido (área privativa dentro de `RELATORIO_VENDAS_TOLERANCIA_AREA` da avaliada; grava `area_de`, `area_ate` e `outros_tamanhos`), a planta avaliada primeiro e põe os rótulos dos selos; sem `avaliacao`, erro e nada gravado. Depois, o código (`novoCodigo` no formulário), `m2_cria_relatorio` e, só se a cota aceitou, `m2_salva_corretor` (falha aqui vai para o log: o relatório já tem os dados de quem assina; sem a pergunta do Premium, lê `quer_premium_em` para não apagar a lista de espera). Na página, `cartaoQuemAssina` decide o cartão: nenhum sem nome nem telefone, "Preparado por" sem CRECI, "Seu corretor" com CRECI, e o cartão de contato do fim só com CRECI e telefone com os limites de `regras.ts`. Devolve o link e o texto para WhatsApp.

**Página.** `/r/[codigo]` lê por `lerRelatorio` (`src/server/relatorios.ts`, só código de 22 caracteres válidos), formata com `paginaRelatorio` (`src/features/relatorio/modelo.ts`, puro; a história perde os parágrafos que têm seção própria) e desenha com `Relatorio` (QR em SVG pela lib `qrcode`, CSS de A4). "Baixar PDF" abre `/r/[codigo]/pdf`, montado no servidor por `pdfDoRelatorio` (`src/features/relatorio/pdf.tsx`, `@react-pdf/renderer`, fonte Geist de `src/features/relatorio/fontes`, incluída nas rotas pelo `outputFileTracingIncludes` do `next.config.ts`), porque o navegador embutido dos assistentes não imprime. A seção de vendas abre com um gráfico: `graficoDoRelatorio` (`src/features/relatorio/grafico.ts`, puro) devolve a geometria (viewBox 500 × 170: pontos das vendas pelo m² declarado e a data, faixa e preço provável de hoje divididos pela área avaliada, preço pedido tracejado, eixos com passos redondos) e a página e o PDF desenham o mesmo SVG. **Layout de apresentação (19/12/2026).** A página e o PDF seguem a mesma ordem: corretor no topo e no fim (botão de WhatsApp), resumo com números grandes e `destaques` (até 5), vendas, o prédio em parágrafos (`paragrafosDaHistoria`), em volta e, por último, "Fontes e método". `lugaresPerto` monta os grupos (escolas, supermercados, farmácias, academias, restaurantes e bares, outros e, no 8.31, saúde e serviços, cada grupo com o resumo por raio) com até `RELATORIO_LUGARES_POR_GRUPO` itens; `quadroOcorrencias` compara roubos e furtos com a mediana do bairro (selo menos/parecido/mais, faixa `RELATORIO_OCORRENCIAS_FAIXA_MEDIANA`) e o PDF desenha as barras com `View`. No PDF, os grupos vão em linhas de três cartões que não se partem entre páginas. Relatórios antigos sem os objetos estruturados caem no texto. `noindex`; apagado ou inexistente: 404. Fica fora do proxy da sessão do painel, como `/relatorio-exemplo`, que mostra o exemplo real da Alameda Jauaperi, 185 (`exemplo.ts`) e é o destino da seção "Para corretores · Premium em breve" do site.

### 5.22 Assinatura Premium pelo Asaas (épico 8.27; regra 11.30)
**Integração.** `src/server/assinatura/asaas.ts` (só servidor): `configAsaas` lê `ASAAS_API_KEY` e `ASAAS_AMBIENTE` (`sandbox` por padrão; `producao` usa `api.asaas.com`); sem chave, o Premium fica indisponível e o resto segue. `criarCheckout` faz `POST /v3/checkouts` com `billingTypes: [CREDIT_CARD]`, `chargeTypes: [RECURRENT]`, `subscription.cycle: MONTHLY` com a primeira cobrança agora (horário de São Paulo), o item de `PREMIUM_PRECO_MENSAL`, `minutesToExpire` = `PREMIUM_CHECKOUT_MINUTOS`, `externalReference` = id da linha em `m2_assinaturas` e voltas para `/premium?checkout=pago|cancelado|expirado`. O link é o `link` da resposta ou, sem ele, `<site do Asaas>/checkoutSession/show?id=<id>`. `cancelarNoAsaas` faz `DELETE /v3/subscriptions/{id}`.

**Webhook.** `POST /api/asaas/webhook` (fora do proxy do painel) confere `asaas-access-token` contra `ASAAS_WEBHOOK_TOKEN` (16+ caracteres, tempo constante; senão 401). `lerEvento` tira só id, tipo, ids do checkout, da assinatura e do cliente no Asaas, a referência e o vencimento (de `checkout`, `subscription` ou `payment`). `m2_aplica_evento_asaas` grava o evento pelo id (repetido não faz nada), acha a assinatura pelo id da assinatura, pelo checkout, pela referência ou pelo cliente do Asaas, liga os ids que faltam e aplica a regra 11.30. Corpo que não é evento recebe 200 (não trava a fila do Asaas); falha do banco recebe 500 (o Asaas reenvia). O log traz id, tipo, resultado e os nomes dos blocos do corpo, para conferir no sandbox.

**Categoria efetiva.** `m2_clientes.categoria` continua a do admin. `m2_categoria_efetiva` devolve Pro para o Básico com `pro_ate` no futuro; `m2_usa_token_mcp` (limite da 11.22) e `m2_cota_relatorio` (11.29) usam ela. A carência e o fim do mês pago vencem sozinhos, sem rotina. `pro_ate` guarda o começo do dia seguinte ao último coberto (São Paulo).

**MCP e site.** `src/server/mcp/premium-ferramentas.ts`: `assinar_premium`, `minha_assinatura` e `cancelar_assinatura` (prévia com o token HMAC do 8.26), só com conta. `src/server/assinatura/premium.ts` tem as regras (assinar, situação, cancelar e aplicar evento); cancelar grava um evento local `local:cancelamento:<id>`, e o `SUBSCRIPTION_DELETED` do webhook que chega depois não muda nada. A página `/premium` (grupo `(site)`) entra com a conta do Google (`/api/auth/google?volta=/premium`; `safeReturnPath` aceita `/premium`) e usa server actions para assinar e cancelar (com confirmação). Na home, a seção para corretores leva a `/premium`. Termos e privacidade citam o Asaas.

**Trava do teste.** `premiumAberto()` é verdadeiro só com `ASAAS_API_KEY` e `ASAAS_AMBIENTE=producao`. Fora disso, o site (rótulo e botão da seção de corretores), a página `/premium`, a cota esgotada do relatório e o `sobre` seguem "Premium em breve". `configAsaasPara(email)` devolve a configuração com o Premium aberto ou, no sandbox, para os e-mails de `ASAAS_EMAILS_TESTE` (vírgula, sem diferença de maiúsculas); é ela que decide se as ferramentas do Premium aparecem no MCP (o contexto traz o e-mail da conta do token) e se as ações da página assinam ou cancelam.

**Sem venda no ChatGPT (regra 11.30, 22/12/2026).** `tokenAccount` (`handler.ts`) lê também `m2_oauth_clientes.redirect_uris`; `ehChatGpt` (`contexto.ts`) compara o host com `chatgpt.com`, `openai.com` e subdomínios e liga `semVenda` no contexto (também ligado se a conta não puder ser lida). Com ele, `registrarFerramentasDoPremium` não registra nada, `aboutPayload` e `cotaEsgotada` não citam o Premium, e `quer_premium` sai do formulário e do schema de `registrar_relatorio` e `salvar_relatorio`. Os limites continuam os da conta. Testes em `sem-venda.test.ts`; a foto do contrato dos outros assistentes não muda.

**Pagamentos para as notas.** `src/server/assinatura/pagamentos.ts`: `pagamentosDoMes` lê `GET /payments?paymentDate[ge]&paymentDate[le]` (100 por página, até 50 páginas), fica só com as cobranças cujo `subscription` está em `m2_assinaturas.asaas_assinatura_id` (lidas em lotes de 500, abaixo do max_rows) e busca `GET /customers/{id}` uma vez por pagador. Situação: `CONFIRMED`, `RECEIVED` e `RECEIVED_IN_CASH` somam; estorno e contestação aparecem e não somam. `csvDosPagamentos` faz o CSV (";", vírgula decimal, BOM). Tela `/painel/pagamentos` (admin, menu Operação), com mês por `?mes=AAAA-MM`.

**Contrato do MCP.** `src/server/mcp/contrato.test.ts` fotografa instruções, `tools/list` e `resources/list` em três situações (conta com formulário, conta sem formulário, chave sem conta), com o Premium aberto e a URL de produção fixos, em `src/server/mcp/__contrato__/mcp.json`. Mudou a foto, mudou o que o assistente guarda: o PR diz "Muda o contrato do MCP" (CLAUDE.md). Teste de 02/01/2027: o Claude e o Muse buscam a lista nova sozinhos; o ChatGPT guarda a lista e só a troca com o botão "Refresh tools" da página do app, no computador (testado: depois dele a calculadora abriu e calculou no ChatGPT do iPhone), ou com uma versão nova do plugin revisada.

**Configuração.** Na Vercel: `ASAAS_API_KEY`, `ASAAS_WEBHOOK_TOKEN`, `ASAAS_AMBIENTE` e, no teste, `ASAAS_EMAILS_TESTE`. No Asaas: webhook para `https://fechouporquanto.com.br/api/asaas/webhook` com o mesmo token e os eventos de checkout, assinatura e cobrança.

### 5.23 Vitrine IA (épico 8.30; regra 11.31): estacionada
A oferta (página `/vitrine-ia`, formulário de interesse com Turnstile e limite por IP, link no rodapé e no sitemap) entrou no ar em 21/12/2026 e saiu em 22/12/2026, quando o usuário estacionou a ideia: sem cadastro self-service, o setup manual e o suporte do dia a dia tendem a custar mais do que a receita. O código foi removido (fica no histórico do git, PR #65); a tabela `m2_vitrines_interessados` continua, vazia. Plano e decisões em `plans/8.30-vitrine-ia.md`.

### 5.24 Resumo de uso (24/12/2026)

`m2_uso_resumo` (uma linha) e `m2_uso_bairros` (prédios por bairro) contam o uso sem as contas de `m2_contas_internas`, que entram por SQL no banco (o e-mail do time não vai para o repositório). Consulta: `select * from m2_uso_resumo;` e `select * from m2_uso_bairros order by predios desc;`. Limites das fontes, que ficam nos nomes das colunas: `m2_uso_mcp` guarda só 2 dias por token, então o total histórico de consultas do MCP vem do Visão de Produto (evento `fechou_por_quanto_pergunta`); `m2_testes_site` guarda 30 dias (regra 11.23); o MCP não registra o prédio de cada consulta, então os prédios do MCP são só os da fila de calibração (área estimada).

### 5.25 Formatos de endereço na busca (24/12/2026; regra 11.5)

`m2_buscar_predio_por_endereco` (migration `20261224110000_m2_busca_formatos`) tira o CEP e o complemento (apartamento, bloco, conjunto, sala, unidade e o que vem depois), usa o primeiro número do texto como número do prédio e, sem número, procura também pelo nome do condomínio dos anúncios casados (711 dos 8.256 prédios têm nome em dezembro de 2026). Sem resultado, `notFoundMessage` (MCP) e o teste do site escolhem entre "falta o número" (texto sem dígito) e "fora da cobertura". O "Teste aqui" mostra embaixo do campo um exemplo fixo de como digitar (`TESTE.dica`). Testes: `supabase/tests/300_busca_formatos.test.sql`, `mcp.test.ts` e `teste.test.ts`.

### 5.26 Prédios conferidos e tombamento (épico 8.35; regras 11.32 e 11.33)

**Nome, autoria e ano.** `ficha_predio`, `avaliar_apartamento` e o relatório leem `m2_predios_conferidos`. Com registro, o nome, a autoria e os anos dele valem: `nome` conferido, `ano_construcao` = ano de fim da obra (ou o único), `ano_iptu` = o do IPTU e `conferido` = `{nome, autoria, anos, fonte}`; a história diz "É um projeto de <autoria>, construído de <início> a <fim>, há N anos (fonte: …)" e nunca "arquiteto"; o relatório mostra "Projeto de …" e "Construído de … a …", com o ano do IPTU entre parênteses quando é outro. Sem registro, o nome sai de `buildingName` (`dados.ts`): o nome de condomínio que aparece em pelo menos `NOME_PREDIO_MIN_ANUNCIOS` (2) anúncios, sem empate; senão, nenhum. Os comparáveis continuam pela década do ano do IPTU. A `sobre` devolve `predios_conferidos` (predio_id, nome, endereço, bairro, autoria, anos) para perguntas por autor, com as vendas pela `vendas_predio`. Leitura que falha não derruba a resposta: o conferido e o tombamento são acréscimos.

**Tombamento.** `npm run ingestao -- tombamento <arquivo.json>` (`tombamento/rotina.ts`) lê o GeoJSON da camada:
1. Só feições com situação `TOMBADO`, `APT` ou `APT / ESTUDO`; camada vazia, em outro formato ou cortada (`numberMatched` maior que as feições lidas) para a carga antes de mexer no banco.
2. Casa cada registro com os prédios pela chave setor, quadra e os dois primeiros dígitos do `numero_condominio` (a base tem "07-8"; a camada, "07"). Condomínio "00" e registro sem condomínio nunca casam; nenhum prédio casado é erro.
3. Insere em lotes de 500 com `withRetry`, ativa com `m2_ativar_carga_vizinhanca` (fonte `tombamento`, `registros` = feições lidas, referência "GeoSampa, camada de bens tombados da Prefeitura de São Paulo (dados de dd/mm/aaaa)", pelo `dt_carga`) e apaga a carga anterior.

Na primeira leitura (camada de 14/12/2026, 6.410 registros), 135 prédios da base casaram, 123 tombados, em 8 bairros. No MCP, `tombamento.ts` monta o campo `tombamento` (situação "tombado" ou "em processo de tombamento", órgãos com esfera, resolução e ano, link e fonte) e a frase no fim da história do prédio, antes do entorno. Sem linha na carga ativa, nada: a resposta nunca diz que o prédio não é tombado.

**Tombados por bairro (8.36).** A `m2_bairro` chama `neighborhoodHeritage` (`dados.ts`): lê as linhas da carga ativa do bairro (filtro pelo slug no `m2_predios!inner` → `m2_bairros!inner`, paginado) e, em lotes de `LOTE_IN_IDS`, os nomes conferidos, os anúncios (nome por `buildingName`) e as vendas da janela (`meses` da consulta). `heritageByBuilding` (`tombamento.ts`) junta um item por prédio, com `nome`, `endereco`, `situacao`, `orgaos`, `link`, `vendas` e `ultima_venda`, tombados antes, depois mais vendas, depois o endereço, e o aviso de que a camada pode não ter todos os bens. Sem carga, sem registro no bairro ou com a leitura fora do ar, o campo `tombados` não vem.

## 6. Divergências em relação ao spec, decisões e interpretações

Junta tudo o que os planos registraram como decisão do usuário, divergência ou interpretação declarada, épico a épico.

### Geral e 8.0
| Item | Spec | Como ficou | Por quê |
|---|---|---|---|
| Prefixo `m2_` | Objetos sem prefixo (6.4, 7, 11) | Tabelas, enums, funções, triggers, políticas, índices e bucket com `m2_`; colunas e valores de enum como no spec | Decisão do usuário (21/11/2026): o banco remoto é compartilhado com outros apps |
| Nome do produto | "M² Real" até a v1.1 | "Fechou por Quanto" em todo texto visível; identificadores técnicos (`m2-real`, `@m2-real/*`, `m2_`, projetos, variáveis) e as 3 primeiras migrations ficaram com o nome antigo | Spec v1.2 (plano `renomear-produto`): não mexer em banco, deploys e variáveis |
| TypeScript | — | Fixado em `~6.0.3` | O `next build` usa a API JS do compilador, que mudou no TS 7 |
| CLI | Nomes da 4.4 | Aceita também `itbi`, `iptu`, `anuncios`, `leiloes` e o comando `vigia` | Exemplo da 18.5 (`npm run ingestao -- itbi 2025`); `vigia` é acréscimo (O3) |
| Auth | Sem autocadastro (6.1) | `[auth] enable_signup = false`; `[auth.email] enable_signup = true` (o `false` no 8.0 desligava o login por e-mail; corrigido no 8.7) | Bug do 8.0 |
| Supabase local | — | `supabase start -x vector,logflare,realtime,edge-runtime` | Várias stacks na máquina estouravam o health check |
| Workflows e documentação | 8.0 | `.github/workflows` entraram no 8.8; este documento, no encerramento | Sem repositório remoto até o 8.8 |

### 8.1 Banco
| Item | Como ficou | Por quê |
|---|---|---|
| `m2_marcar_planta_especial` | Função extra, SECURITY DEFINER | A matriz da seção 5 e a ficha permitem marcar especial, mas a 6.4 só libera update em plantas por funções, e nenhuma da 7.4 fazia isso |
| `m2_normalizar_endereco` | Função auxiliar fora da 7.4 | A busca da 11.5 precisa dela |
| `m2_buscar_predio_por_endereco` | Parâmetros opcionais `limiar_similaridade` (0,4) e `limite` (5); sem número também exige o limiar; usa `similarity()` e não o operador `%` (o índice trigram não entra no plano) | Limiares em `regras.ts`; evitar devolver 5 prédios quaisquer para "Avenida Paulista"; volume pequeno |
| Índices extras | Em FKs não listadas na 7.3 | Advisor "unindexed foreign keys" |
| Grants | `anon`/`authenticated` só com select nas `m2_*`; `anon` mantém select e recebe 0 linhas pelo RLS | Defesa em profundidade; o critério pede "0 linhas", não "permission denied" |
| `@m2-real/db` | Dois pontos de entrada: tipos (`@m2-real/db`) e cliente de serviço (`@m2-real/db/server`) | Não importar a service role no navegador por engano |
| Políticas de `m2_chaves_api` | Separadas por comando (leitura, inserção, atualização) | Advisor "multiple permissive policies" |

### 8.2 IPTU
| Item | Spec | Como ficou | Por quê |
|---|---|---|---|
| Download e agenda do IPTU | Download automático; cron em 15/02 (4.4) | Carga **manual e anual**: o usuário baixa o ZIP e roda `--arquivo` (ou envia ao armazém); o workflow é só manual, sem cron. `IPTU_ARQUIVO_URL` que falha não cai para o armazém | GeoSampa com desafio anti-robô (não se contorna); evitar falhar todo 15/02 sem arquivo; não esconder a falha |
| Bruto | `iptu/<ano>.csv` | `iptu/<ano>.zip` (o leitor aceita os dois) | CSV de 938 MB × ZIP de 70 MB |
| P3 (um prédio por condomínio) | Pergunta aberta | Condomínio com vários números continua **um** prédio; todos os números em `m2_predios.numeros_imovel` (migration `20261121140000`) e a busca acha por qualquer um | Decisão do usuário |
| Bairro do prédio | A 11.2 só define o bairro das guias | Lógica da 11.2 aplicada ao IPTU: campo (maioria) → voto por CEP → voto por setor+quadra, com o prefixo sempre exigido | Decisão do usuário: o campo bairro do IPTU vem vazio na maioria e os prefixos cobrem bairros vizinhos |
| Andar inferido | "sem os 2 últimos dígitos" | Segue os exemplos do spec (tira 1 dígito em números de até 2 dígitos) e ignora números com mais de 4 dígitos | Os exemplos da 11.7 contradizem o texto; números longos são matrícula/código |
| Plantas entre cargas | — | Casadas por área a até 3%, preservando calibração; confirmada manual não é regravada; plantas sem par não são apagadas | Regra 11.11 e 7.5 |
| Descartes | Motivo registrado | O motivo vai para o **log** da execução, não para tabela; `linhas_descartadas` = lidas − unidades | Não há coluna para isso |
| Formato | Detecção de delimitador/encoding | Fixos `;` e UTF-8, conferidos no arquivo real; mudança falha no cabeçalho | Simplicidade |
| Observabilidade O1–O5 e `vigia` | Não existem no spec | Registro de execução com expiração de 6 h e exit ≠ 0 (O1), `avaliarSaude` (O2), workflow diário `vigia` (O3), selo de saúde na tela Execuções (O4), `dados_desatualizados`/`motivo_desatualizacao` no MCP (O5). A `vigia` não grava execução | Pedido do usuário (21/11/2026): nenhuma carga pode falhar em silêncio |

### 8.3 ITBI
| Item | Como ficou | Por quê |
|---|---|---|
| Ano | Vem das abas, não do nome do arquivo | "GUIAS DE ITBI PAGAS (28012026)" contém 2025 |
| Colunas | Só os 19 campos usados, por nome normalizado com sinônimos; o hash usa todos os valores da linha | Todas as planilhas têm 28 colunas, com cabeçalhos deslocados ("ACC" repetido em 2021/2022/NOV–DEZ-2023) e o erro "pardão" em FEV-2026 |
| Leitor | `shared/xlsx.ts` (yauzl + saxes) no lugar do streaming do exceljs; abas sem cabeçalho usam o de outra aba | 2024 tem `workbook.xml` no fim do zip; JAN e OUT-2024 sem cabeçalho |
| Funções novas | `m2_unidades_por_sql`, `m2_itbi_substituir_ano`, `m2_ligar_transacoes_unidades` (só service role) | Substituição da 11.1 e ligação da 9.2 sem estourar a URL |
| `uso_iptu_guia` | Guarda a descrição, não o código | A 11.3 compara texto |
| `proporcao_transmitida` | Fração, não percentual | 100 não cabe em `numeric(6,4)` |
| "Sem mudança" × seção 12 | Não passa a anterior para `substituida`; pode haver várias `concluida` do mesmo ano. Só uma carga que grava substitui | Rastreabilidade (princípio 5): as guias apontam para quem as carregou |
| Guias de execuções que falharam | Continuam apontando para a execução `falhou` | Seção 12: "as gravações ficam" |
| Vagas de guias apagadas | `m2_itbi_substituir_ano` apaga a venda da guia removida mas não limpa `transacoes_vagas_ids` de outras vendas | Array sem FK; a próxima calibração recalcula tudo |
| `linhas_gravadas` com retry | Pode sair subcontada | O lote já gravado volta como existente no `on conflict` |
| Critério 13.289/11.355 | Lido como guias de **apartamento**; o banco guarda todas as guias dos 18 bairros | Nenhuma outra leitura reproduzia o número |
| Robustez | `withRetry` e lotes de 1.000 SQLs | Timeout de 8 s do PostgREST; max_rows corta em silêncio |

### 8.4 Consolidação
| Item | Como ficou | Por quê |
|---|---|---|
| Enum `calibracao` | Valor novo em `m2_fonte_dado`, só para `m2_execucoes_ingestao.fonte` da rotina `calibracao` | Decisão do usuário: a 7.2 não tinha fonte para essa rotina |
| `m2_vendas_remover_obsoletas` | Função nova (só service role) | Recalcular preservando `marcado_manual` sem limite de URL |
| Janela da 11.16 | 36 meses **terminando na data da venda** | Não misturar preços de épocas distantes |
| Guia sem unidade | Não gera venda | `unidade_id` é obrigatório na 7.2 |
| `linhas_descartadas` | Não conta vagas agregadas | Ajuste depois do verifier |

### 8.5 Anúncios
| Item | Spec | Como ficou | Por quê |
|---|---|---|---|
| Teto do Firecrawl | 600 créditos (17) | **100** no código e no `.env.local` (local); **50** na variável do Actions | Plano grátis (1.000/mês) dividido com otcb e Prelo; ~4 prédios por rodada. O teto não limita consultas do painel/MCP |
| API | — | Firecrawl v2 (`/v2/search`, `/v2/scrape`) | Versão atual |
| Créditos usados | — | No log da execução | Sem coluna em `m2_execucoes_ingestao` |
| Allowlist de domínios | "variável de configuração" | Constante `ANUNCIO_DOMINIOS` em `regras.ts` | Sem variável de ambiente nova fora da 18.4 |
| Nome do condomínio (11.8) | "mesmo endereço" | Mesmo `numero_extraido` de outra página já casada | Interpretação declarada |
| Área total × útil (13.3) | Verificado com página salva | `checkTotalArea` determinístico sobre o markdown; a página de exemplo é **montada** (`fixtures/anuncio-area-total-e-util.md`) | A página real conferida só tinha uma área; não gastar créditos |
| Teto | — | Confere o custo **previsto** antes da chamada; o real pode passar alguns créditos | Ressalva aceita |
| Função nova | — | `m2_atualizar_prioridades` | Upsert parcial exigiria colunas NOT NULL |

### 8.5.1 Leilões
| Item | Como ficou | Por quê |
|---|---|---|
| Modelo | `claude-sonnet-5` | "Modelo Sonnet" da geração atual |
| Fixture do Canário 906 | PDF **gerado em memória** (`shared/pdfTexto.ts`) com o trecho público da página do lote; teste offline com a resposta já filtrada; teste vivo opcional (`RUN_LIVE=1`) | O laudo em PDF não é mais publicado |
| Edital sem prédio | Fica `sem_predio`, não "descartado" | Sem prédio não dá para saber se é de fora dos 18 bairros; assim aparece em "Evidências sem vínculo" |
| Ordem dos filtros da 11.19 | 180 dias antes do corte dos 100 de (b) | A rodada seguinte pega os próximos da fila em vez de ficar vazia |
| Chave da unidade (11.20) | "AP <n>[letra]" + " BL <b>"; sem bloco e número repetido em blocos → `casado_predio`; matrícula de várias unidades passa ao passo 2 | Interpretação declarada |
| PDF + página | O documento prevalece; PDFs lidos em ordem até achar área | — |
| Erros | PDF que não baixa ou erro permanente da Claude API → ignora o PDF; erro transitório → pula o alvo | Não gastar créditos repetindo o mesmo alvo |
| Coerência de áreas | Total menor que a privativa vira nula; o prompt pede só o lote do apartamento | Bug da 1ª rodada real (vaga misturada ao apartamento) |

### 8.6 Calibração
| Item | Como ficou | Por quê |
|---|---|---|
| Mediana da 11.16 | **Sem a própria venda** | Decisão do usuário (22/11/2026) |
| P4 | `indicativa` não entra na cobertura | Decisão do usuário; igual à 7.2 |
| P2 | Sem desconto do valor das vagas; o MCP devolve `vagas_inclusas_area` | Decisão do usuário; regra 11.18 |
| Recasamento | Usa os fatores da execução anterior (sem iterar na mesma execução) | Interpretação declarada |
| Confirmada por edital | Recalculada a cada execução; só a `confirmada` + `revisao_manual` fica travada | Permitir que o admin desfaça um casamento errado de edital |
| Edital × anúncios | Compara com a área `calibrada` **e** `indicativa`; 2+ editais discordantes não confirmam | Interpretação declarada |
| Anúncios divergentes | < 2 concordantes a 8% → sem evidência (estimada) e revisão `anuncios_divergentes` | Interpretação declarada |
| Especial | O pipeline só marca, nunca desmarca; a revisão fica até o admin resolver | Não perder a decisão do admin |
| Um motivo por planta | Prioridade `edital_divergente` > `fator_incoerente` > `anuncios_divergentes` > `planta_especial`; `anuncio_ambiguo` não é gravado em planta | O ambíguo não aponta planta |
| Funções novas | `m2_aplicar_calibracao_plantas` (idempotente na 2ª migration), `m2_atualizar_fator_predio`, `m2_substituir_fatores_referencia`; SECURITY INVOKER (não DEFINER, como dizia o plano) | O cálculo fica no código (7.5); só a service role executa |
| Histórico quando a área é apagada | `fonte` = fonte anterior da planta | `fonte` é obrigatória |
| Cobertura | Gravada sem retry | Inserção não é idempotente |

### 8.7 Painel
| Item | Como ficou | Por quê |
|---|---|---|
| Funções do painel fora da 7.4 | `m2_listar_predios`, `m2_cobertura_atual`, `m2_ultimas_execucoes` (INVOKER, RLS vale) | Leitura paginada e agregada com o RLS |
| Design | Seção 16 e `prompt-design-m2-real.md` (sem telas do Claude Design); shadcn/ui gerado pelo CLI (base-nova), fonte Inter | Decisão do usuário |
| Busca de prédios | "Contém" sobre o texto normalizado + número; não por similaridade | A similaridade da 11.5 fica no MCP |
| Sem cliente Supabase no navegador | Toda leitura é no servidor; a chave anon nem vai ao bundle | Segurança |
| `/auth/sair` | Route handler para desconectar o usuário sem perfil | Server Component não apaga cookies |
| Mediana da ficha | Com a distribuição por selo ao lado | Princípio 1 e 11.17 |
| Porta local | 3010 | 3000 ocupada |
| Menu | Grupos Base, Qualidade e Operação (Qualidade e Operação entraram no 8.8) | Decisão do usuário: mostrar só o que está pronto |

### 8.8 Revisão e operação
| Item | Como ficou | Por quê |
|---|---|---|
| `m2_fila_revisao` fora da 7.4 | Função de leitura, INVOKER | A 7.4 só lista as de escrita |
| BANCO DE TESTE compartilhado | O banco na nuvem é o projeto Supabase **BANCO DE TESTE** (plano grátis, 500 MB), dividido com outros apps (inclusive o Assina); dados copiados do local por REST, sem `m2_perfis`/`m2_chaves_api` nem brutos; migrations aplicadas pelo MCP do Supabase, conferidas por hash e baixadas pelo `pg_net` | Decisão do usuário |
| Brutos no R2 | `shared/brutos.ts` com dois armazéns: Storage do Supabase (padrão, local) e Cloudflare R2 (`BRUTOS_ARMAZEM=r2`, bucket `m2-brutos`, nos workflows do ITBI e do IPTU); retenção de 2 versões igual | O Storage do plano grátis recusa arquivos acima de 50 MB; decisão do usuário (mesmo R2 do Assina) |
| Variáveis além da 18.4 | `BRUTOS_ARMAZEM`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | Decisão do R2 |
| Teto nas Actions | `FIRECRAWL_MAX_CREDITOS_EXECUCAO = 50` | Decisão do usuário (~430 créditos/mês) |
| IPTU no "Executar agora" | Input `ano` opcional (vazio = ano corrente) | O painel manda só `{ref: "main"}` (13.1); com input obrigatório o GitHub respondia 422 |
| 9.2 no workflow do ITBI | `calibrar=true\|false` no `GITHUB_OUTPUT` e `if:` no passo da calibração | A calibração rodava com planilha sem mudança |
| Segurança dos workflows | `permissions: contents: read`; nenhum input direto em `run` | Ajuste do verifier |
| `/api/*` sem sessão | 401 em JSON, não redirecionamento | O cliente mostrava "Erro 200" |
| Volume anômalo | Comparação só dentro da mesma referência | Bug achado pela `vigia` (ano parcial do ITBI × anos inteiros) |
| Repositório | GitHub `asiqueira1973/m2-real`, público, licença MIT | Decisão do usuário |
| Turbopack | Módulos de saúde importados sem extensão | O Turbopack não mapeia `./x.js` para `./x.ts` |

### 8.9 MCP, Vercel e domínio
| Item | Como ficou | Por quê |
|---|---|---|
| `/mcp` | `fechouporquanto.com.br/mcp` reescrito para `/api/mcp`; os dois funcionam; o proxy exclui os dois | Decisão do usuário |
| Proteção de deploy da Vercel | Só os previews exigem login na Vercel; a produção (`m2-real.vercel.app`, provisório até o DNS) fica aberta, protegida pelo login de admin e pela chave de API; token de bypass só para o `scripts/test-client.mjs` | Autorizado pelo usuário |
| `m2_mediana_bairro` | Mediana do bairro calculada no banco (função fora da 7.4) | Calcular no app levava até 6 s (p95); a seção 17 pede 1,5 s |
| Rótulos dos selos | O MCP devolve "Calibrada", "Sem dado" etc. em `selo`, `selo_area` e nas chaves de `distribuicao_selos` | Seção 15 (correção depois do verifier) |
| Credencial de serviço | Handler em `src/server/mcp/handler.ts`; a rota só reexporta | Regra do CLAUDE.md |
| `ultimo_uso_em` | Gravado com `after()` | O `void` podia ser cortado na Vercel |
| Ordem das áreas na fila | Pela área (migration `20261122230000`) | O empate em `coletado_em` deixava o pgTAP 110 intermitente |
| `m2_bairro.quartos` | Quartos da planta (vindos dos anúncios); venda de planta sem quartos sai quando o filtro é usado | Interpretação declarada |
| `comparaveis.meses` | 1–120, como `vendas_predio` | A 13.2 não fixa o máximo |
| Campos extras | `dados_desatualizados`, `motivo_desatualizacao` (O5), `com_vagas_inclusas`, `mensagem`, `origem_area_referencia` | Só acrescentam campos |
| Build na Vercel | `installCommand = cd ../.. && npm ci`; TypeScript e `@types/node` declarados no `apps/web` | A Vercel instalava só o workspace |
| Testes | `ficha_predio`, `m2_bairro` e `comparaveis` testados pelo `test-client` (local e preview), não pelo Vitest | Cobertura menor que a do plano, declarada |
| Admin na nuvem e DNS | Perfil criado para a conta já existente no Auth do BANCO DE TESTE; registros A e CNAME passados ao usuário (zona em transição no registro.br) | — |


### 8.10 OAuth do MCP e cadastro aberto
| Item | Como ficou | Por quê |
|---|---|---|
| Contas de cliente | Tabela própria (`m2_clientes`, só `sub` e e-mail do Google), fora do Supabase Auth; `m2_perfis`, `m2_eh_admin()` e o layout do painel ficaram intactos | Sem autocadastro nem SMTP no projeto compartilhado; o painel continua só para admin |
| Numeração das regras | As regras novas são **11.21** (contas novas) e **11.22** (uso do MCP). A migration `20261123100000` cita os números provisórios 11.18 e 11.19, que já existiam (vagas e leilões); não foi editada, e a `20261123110000` registra a correção | Migration aplicada não se edita (CLAUDE.md) |
| Funções | `m2_cria_cliente` do plano virou `m2_entra_cliente(sub, email, limite)`, que devolve `(cliente_id, situacao)`; `m2_registra_uso_mcp(token_id, …)` virou `m2_usa_token_mcp(hash, …)`, que também valida o token e grava `ultimo_uso_em` numa ida só ao banco | Uma consulta por chamada ao MCP |
| Colunas | `m2_clientes` com `atualizado_em` e trigger; `m2_uso_mcp` com `criado_em` (no banco local entrou por `alter table` antes do envio ao remoto); o `010_estrutura` passou a conferir a convenção em todas as tabelas `m2_` | Convenção da seção 7 |
| Paginação | `m2_clientes_mcp(limite, deslocamento)` com `total`; a tela mostra 50 contas por página | Corte silencioso de 1.000 linhas do PostgREST |
| Freio no registro de app | `m2_registra_cliente_oauth`: no máximo 200 registros por hora; apps sem uso há 30 dias são apagados | Qualquer um pode chamar `POST /oauth/registrar` |
| Páginas públicas | `/privacidade` e `/termos`; dizem que remover o conector não cancela o acesso (o cancelamento é por e-mail e o admin bloqueia a conta) | Exigidas pela tela de consentimento do Google |
| CORS | 401 e 429 do MCP levam os cabeçalhos CORS (`expose-headers: www-authenticate`) | Clientes de navegador precisam ler o `WWW-Authenticate` |
| Tokens | Sem `expires_in` e sem refresh token; valem até o reuso do código ou o bloqueio da conta. Não há revogação de token individual pelo painel | Plano 8.10 (desenho do Assina): a pessoa corta o acesso pedindo o bloqueio da conta |
| Mensagem do 401 | Token inválido recebe a mesma mensagem da chave: "Chave de API inválida ou revogada." | A seção 15 tem uma só mensagem para credencial ausente ou inválida |
| Variáveis além da 18.4 | `NEXT_PUBLIC_SITE_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SESSION_SECRET` (Vercel e `.env.local`) | Login com Google e cookie assinado |

### 8.22 Entorno pelo Censo 2022
| Ponto | O que foi feito | Por quê |
|---|---|---|
| Registro de execução | A carga do Censo não grava `m2_execucoes_ingestao` | Carga à mão e rara, como o IPCA; o resumo sai no console e no log do workflow |
| Setores sem centro | 1.392 setores sem coordenada no CNEFE ficam na tabela com latitude e longitude nulas | Sem eles o total da cidade dava 11,12 milhões; com eles, 11.451.999, igual ao IBGE |
| % de apartamentos da cidade | 36% (o plano estimava 33%) | O denominador agora só conta os setores sem sigilo nos dois números |
| Vagos e renda | Fora | Decisão do usuário (vagos) e renda sem dado por setor no Censo 2022 |

### 8.23 Escolas e comércio por perto
| Ponto | O que foi feito | Por quê |
|---|---|---|
| Troca de carga | Tabelas com `carga` e uma linha ativa por fonte em `m2_cargas_vizinhanca`, no lugar de apagar e regravar | O comércio é recarregado todo mês; quem consulta durante a carga não pode ver tabela vazia ou dobrada |
| Chave das escolas | `id` uuid e único `(carga, co_entidade)`, não `co_entidade` como pk (o plano dizia pk) | Duas cargas convivem até a anterior ser apagada |
| Ano e mês | Não ficam em cada linha: a referência fica na carga ativa | Toda linha da carga tem o mesmo ano ou mês |
| Nome da escola | Gravado como o INEP publica; o MCP só passa para iniciais maiúsculas, com siglas (EMEI, EE, EFM...) como estão | Não inventar prefixo: o INEP não põe "EE" nas estaduais |
| Workflow | Agendado todo mês (o plano dizia só manual) | Decisão do usuário (17/12/2026): comércio atualizado todo mês |

### 8.24 Ocorrências por perto
| Ponto | O que foi feito | Por quê |
|---|---|---|
| Reuso da troca de carga | Nova fonte `ocorrencias` em `m2_cargas_vizinhanca`, com `m2_ativar_carga_vizinhanca` e `m2_apagar_cargas_inativas` estendidas | Mesmo mecanismo do 8.23: quem consulta nunca vê carga pela metade |
| Enum na mesma migration | As funções comparam `fonte::text` | O valor novo do enum não pode ser usado na transação que o cria |
| Contagem pré-calculada | Uma linha por prédio, não uma tabela de boletins | 7 ms por consulta e nenhum boletim guardado; a mediana do bairro sai das mesmas linhas |
| Celular à parte | Frase separada no texto | A planilha de celulares é outra; o mesmo boletim pode estar nos roubos e furtos |

### 8.38 Calculadora de venda
| Ponto | O que foi feito | Por quê |
|---|---|---|
| Andar | Não muda o preço; a tela pede o número do apartamento, que acha a planta | Medição em 43,7 mil vendas: do quarto mais baixo ao mais alto do prédio, a diferença é de cerca de 1,5% |
| Cores | Claro e escuro seguem o assistente; as cores são as do post do Instagram | Decisão do usuário (02/01/2027); o MCP Apps deixa a tela ter cores próprias |
| Endereço antigo do formulário | `ui.ts` responde também em `formulario-c0a18af1e258.html` | Quem conectou antes guardou esse endereço; sem ele, o formulário do relatório poderia quebrar enquanto o assistente não recarregasse a lista |
| `avaliar_apartamento` | Continua só com o limite da 11.22 | Já existia; a cota da 11.34 limita a calculadora |
| Versão em texto | `estimar_venda` (`estimarVenda`) acha o lugar e calcula numa chamada só; aparece em todo assistente com conta, com e sem tela | O Muse não mostra telas (teste do usuário, 02/01/2027) |

### 8.35 Prédios conferidos e tombamento
| Ponto | O que foi feito | Por quê |
|---|---|---|
| Números das regras | 11.32 (nome, autoria e ano) e 11.33 (tombamento) | O plano dizia 11.31 e 11.32, mas a 11.31 já é a Vitrine IA |
| Esther | Entra no seed pela chave 006-006-01 | A camada de tombamento dá a esse condomínio o endereço da lista do usuário (Praça da República, 64, 76 e 80) |
| Louvre | Fora do seed | Não está na base (fora dos bairros cobertos) |
| Nome por um anúncio só | Deixa de valer | Um anúncio só pôs "Califórnia Gardens" no Bretagne; a amostra do teste da avaliação ganhou um segundo anúncio que concorda (mudança de regra declarada) |
| Fontes da `sobre` | De 8 para 10 | Entram a camada de bens tombados e os livros dos prédios conferidos |

### 8.26 Relatório do imóvel
| Ponto | O que foi feito | Por quê |
|---|---|---|
| CRECI | Mostrado como informado ("CRECI informado pelo corretor"), sem conferência | A busca do CRECI-SP tem reCAPTCHA e não há API pública; decisão do usuário (19/12/2026): "vamos acreditar". Validação em lote fica no backlog (28.5), por caminho permitido |
| Visual do formulário | Tema do assistente, não o do site (o plano dizia off-white, Geist e Inter). Desde o 8.38, com as cores da marca (`ui/shared/marca.css`) | O formulário mora dentro da conversa; a identidade vai no relatório |
| Segredo da prévia | `MCP_PREVIEW_SECRET` opcional, derivado da chave de serviço sem ele | Não exigir variável nova na Vercel |
| Cota | Apagar não devolve; conta o mês de São Paulo | Senão apagar e gerar de novo furaria a cota |
| Preço do plano | Não aparece no site | Fica para o 8.27, com a assinatura pelo Asaas |

### Divergências conhecidas e pendências
Pontos em que o código não segue o spec, ou em que o spec, os planos ou o código ficaram desatualizados, e que **não** estão resolvidos. Cada item diz o comportamento real.

1. **Retenção de anúncios (seção 20) não existe.** O spec manda o pipeline apagar anúncios com mais de 3 anos. Nenhuma rotina apaga linhas de `m2_anuncios`. O plano mestre listava a tarefa no 8.6, mas o plano `8.6-calibracao.md` não a inclui. Hoje os anúncios ficam para sempre.
2. **`substituida` só no ITBI.** A seção 12 diz que uma execução `concluida` passa a `substituida` quando outra do mesmo ano/fonte conclui depois. Só `m2_itbi_substituir_ano` faz isso (e só numa carga que grava, não no "sem mudança"). Cargas repetidas do IPTU do mesmo exercício ficam todas `concluida`.
3. **`ingestao-itbi` processa todos os anos.** A seção 4.4 diz "baixa a planilha do ano corrente". A rotina lê a página da Fazenda, baixa **todas** as planilhas `.xlsx` e processa cada ano a partir de 2021; os anos sem mudança concluem com 0 linhas. Com um ano no argumento (`itbi 2025`), ainda baixa todas e só processa aquele. O comentário do `ingestao-itbi.yml` dizia "ano corrente" e foi corrigido no mesmo commit deste documento; o texto da 4.4 continua divergente.
4. **Casos de borda do `comparaveis` que a 13.2 não descreve:**
   - exclui as vendas do próprio prédio;
   - se o prédio não tem ano de construção, não aplica o filtro de década; se tem, as vendas de prédios sem ano ficam de fora;
   - sem `area_privativa` informada, usa a planta com mais unidades **entre as que têm área** (não a planta mais comum em absoluto);
   - "mesma rua" é igualdade exata do logradouro normalizado;
   - a lista inclui vendas `fora_da_curva` (só a mediana as exclui, pela 11.17);
   - cada venda traz também `predio_id`, `endereco` e `ano_construcao`, além dos campos de `vendas_predio`.
5. **Interpretação da 11.7 (andar inferido) sem registro no plano.** O texto da regra diz "sem os 2 últimos dígitos", mas os exemplos tiram 1 dígito de números com até 2 dígitos ("AP 24" → 2). O código segue os exemplos, e o comentário de `inferFloor` (`iptu/montagem.ts`) diz que a interpretação está em `plans/8.2-iptu.md`. O plano só registra o corte de números com mais de 4 dígitos.
6. **Selo de saúde (O4) só na tela Execuções.** O plano `8.2-iptu.md` previa o selo "na Visão geral e na tela Execuções". A Visão geral mostra só a data e o status da última execução de cada rotina (em vermelho se `falhou`), sem `avaliarSaude`.
7. **`buscar_predio` usa os padrões da função SQL.** O MCP chama `m2_buscar_predio_por_endereco` só com o texto, e valem os padrões da função (similaridade 0,4 e 5 resultados). Os valores são iguais aos de `BUSCA_SIMILARIDADE_MINIMA` e `BUSCA_LIMITE_RESULTADOS` em `regras.ts`, mas ficam duplicados no SQL: mudar a constante não muda o MCP.
8. **Assinaturas dos planos sem `janela_meses`.** O plano 8.7 descreve `m2_listar_predios(bairro_id, selo, so_revisao, busca, limite, deslocamento)` e o 8.8, `m2_fila_revisao(bairro, motivo, limite, deslocamento)`. As funções reais têm também `janela_meses` (o painel passa 24, `COBERTURA_JANELA_MESES`).
9. **Spec ainda fala em Storage para os brutos.** A seção 17 ("os brutos ficam no Storage"), o diagrama da 4.1, a 18.4 (`IPTU_ARQUIVO_URL`: "vazio = ler do Storage") e a 20 (retenção) citam o Storage do Supabase. Em produção (GitHub Actions) os brutos ficam no Cloudflare R2, bucket `m2-brutos` (`BRUTOS_ARMAZEM=r2`, decisão do 8.8). O Storage (`m2_brutos`) só é usado no ambiente local.
10. **Números provisórios na migration do OAuth.** `20261123100000_m2_oauth.sql` cita as regras 11.18 e 11.19 nos comentários de `m2_entra_cliente`, `m2_usa_token_mcp` e `m2_uso_mcp`. As regras certas são 11.21 e 11.22; a correção está registrada no cabeçalho da `20261123110000_m2_oauth_ajustes.sql`. O banco e o código usam os números certos.
11. **Spec sem o modelo das tabelas do 8.10.** A seção 7 não descreve as colunas de `clientes`, `oauth_clientes`, `oauth_codigos`, `tokens_mcp` e `uso_mcp` (só a 6.4 cita as tabelas), e a 6.4 não lista `registra_cliente_oauth` entre as funções de serviço. A seção 1 deste documento descreve o que existe.
