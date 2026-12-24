-- Resumo de uso para o responsável de produto (pedido do usuário, 24/12/2026; seção 20, observabilidade).
-- Cria m2_contas_internas (as contas do próprio time, que ficam fora das contagens) e duas views só de
-- leitura pelo service role: m2_uso_resumo (uma linha com as contagens) e m2_uso_bairros (prédios
-- consultados por bairro). Quem são as contas internas é dado, não código: entra por SQL no banco,
-- nunca nesta migration (o e-mail do usuário não vai para o repositório).
--
-- Limites das fontes (ficam nos nomes das colunas):
-- * m2_uso_mcp guarda só as janelas dos últimos 2 dias de cada token (m2_usa_token_mcp apaga as antigas),
--   então o total histórico de consultas do MCP NÃO sai daqui: vem do Visão de Produto
--   (evento fechou_por_quanto_pergunta). A view traz só as chamadas que ainda estão na tabela.
-- * m2_testes_site guarda só os últimos SITE_TESTE_JANELA_DIAS (30) dias (regra 11.23).
-- * O MCP não registra qual prédio cada conta consultou (seção 20); os prédios do MCP são só os que
--   entraram na fila de calibração (regra 11.24), isto é, os de área estimada.

create table public.m2_contas_internas (
  cliente_id uuid primary key references public.m2_clientes (id) on delete cascade,
  motivo text not null default 'time' check (length(motivo) between 1 and 120),
  criado_em timestamptz not null default now()
);
comment on table public.m2_contas_internas is 'Contas do próprio time, fora das contagens de m2_uso_resumo e m2_uso_bairros. Só o service role lê e grava.';
alter table public.m2_contas_internas enable row level security;
revoke all on public.m2_contas_internas from anon, authenticated;

-- m2_uso_resumo: uma linha com as contagens, sem as contas internas.
-- Recebe: nada. Devolve: contas e conexões do MCP por assistente, atividade recente pelo ultimo_uso_em,
-- testes do site da janela de 30 dias, prédios na fila e relatórios.
create view public.m2_uso_resumo with (security_invoker = true) as
with externas as (
  select c.id from public.m2_clientes c
  where not exists (select 1 from public.m2_contas_internas i where i.cliente_id = c.id)
),
tokens as (
  select t.*, coalesce(o.nome, '?') as app
  from public.m2_tokens_mcp t
  join externas e on e.id = t.cliente_id
  left join public.m2_oauth_clientes o on o.id = t.oauth_cliente_id
),
apps as (
  -- "Muse - Ivan" e afins contam como Muse: o nome vem do registro dinâmico OAuth (8.10).
  select case when app ilike 'claude%' then 'Claude' when app ilike 'chatgpt%' then 'ChatGPT'
              when app ilike 'muse%' then 'Muse' when app ilike 'cursor%' then 'Cursor' else app end as assistente,
         count(*) as conexoes
  from tokens group by 1
)
select
  now() as gerado_em,
  (select count(*) from externas) as contas,
  (select count(distinct cliente_id) from tokens) as contas_conectadas,
  (select count(*) from tokens) as conexoes,
  (select coalesce(jsonb_object_agg(assistente, conexoes), '{}'::jsonb) from apps) as conexoes_por_assistente,
  (select count(distinct cliente_id) from tokens where ultimo_uso_em >= now() - interval '7 days') as contas_ativas_7d,
  (select count(distinct cliente_id) from tokens where ultimo_uso_em >= now() - interval '30 days') as contas_ativas_30d,
  (select count(*) from externas e join public.m2_clientes c on c.id = e.id where c.criado_em >= now() - interval '7 days') as contas_novas_7d,
  (select coalesce(sum(u.chamadas), 0) from public.m2_uso_mcp u join tokens t on t.id = u.token_id) as chamadas_mcp_ainda_na_tabela,
  (select count(*) from public.m2_testes_site) as testes_site_30d,
  (select count(distinct ip_hash) from public.m2_testes_site) as visitantes_site_30d,
  (select count(distinct predio_id) from public.m2_testes_site) as predios_site_30d,
  (select count(distinct f.predio_id) from public.m2_fila_calibracao f join externas e on e.id = f.cliente_id) as predios_mcp_na_fila,
  (select count(*) from public.m2_relatorios r join externas e on e.id = r.cliente_id where r.apagado_em is null) as relatorios;
comment on view public.m2_uso_resumo is 'Resumo de uso sem as contas de m2_contas_internas. O total de consultas do MCP fica no Visão de Produto (m2_uso_mcp guarda só 2 dias por token).';

-- m2_uso_bairros: prédios consultados por bairro, no site (30 dias) e no MCP (fila de calibração).
-- Recebe: nada. Devolve: bairro, prédios do site, prédios do MCP e prédios distintos nos dois.
create view public.m2_uso_bairros with (security_invoker = true) as
with externas as (
  select c.id from public.m2_clientes c
  where not exists (select 1 from public.m2_contas_internas i where i.cliente_id = c.id)
),
consultas as (
  select s.predio_id, 'site' as origem from public.m2_testes_site s
  union all
  select f.predio_id, 'mcp' from public.m2_fila_calibracao f join externas e on e.id = f.cliente_id
)
select b.nome as bairro,
  count(distinct c.predio_id) filter (where c.origem = 'site') as predios_site_30d,
  count(distinct c.predio_id) filter (where c.origem = 'mcp') as predios_mcp_na_fila,
  count(distinct c.predio_id) as predios
from consultas c
join public.m2_predios p on p.id = c.predio_id
join public.m2_bairros b on b.id = p.bairro_id
group by b.nome;
comment on view public.m2_uso_bairros is 'Prédios consultados por bairro (site: últimos 30 dias; MCP: fila de calibração), sem as contas internas.';

revoke all on public.m2_uso_resumo, public.m2_uso_bairros from anon, authenticated;
