-- =============================================================================
-- Fechou por Quanto — série do IPCA (regra 11.25; épico 8.21).
-- A avaliação do apartamento corrige pela inflação as vendas da janela de 36 meses antes de calcular a
-- mediana. A série 433 do SGS (Banco Central, variação mensal do IPCA) é carregada pela rotina do ITBI,
-- uma vez por mês, e encadeada num índice (base 100 antes do primeiro mês carregado).
-- =============================================================================

create table public.m2_ipca (
  mes            date primary key check (extract(day from mes) = 1),  -- primeiro dia do mês de referência
  variacao_pct   numeric(8, 4) not null,                              -- variação mensal publicada pelo IBGE, em %
  indice         numeric(14, 6) not null check (indice > 0),          -- índice encadeado (base 100)
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now()
);

comment on table public.m2_ipca is
  'IPCA mensal (SGS 433 do Banco Central) e o índice encadeado usado para corrigir valores das vendas (regra 11.25; épico 8.21).';

-- Trigger m2_ipca_atualizado_em (7.2): mantém atualizado_em quando o mês é regravado pelo upsert.
create trigger m2_ipca_atualizado_em before update on public.m2_ipca
  for each row execute function public.m2_atualizar_atualizado_em();

alter table public.m2_ipca enable row level security;

-- 3.5 (defesa em profundidade): dado público, mas só o servidor (service role) lê e grava; o painel lê como admin.
revoke all on public.m2_ipca from anon, authenticated;
grant select on public.m2_ipca to authenticated;

-- 6.4: só admin ativo lê pelo painel; a escrita é do service role (rotina do ITBI).
create policy m2_ipca_leitura_admin on public.m2_ipca
  for select to authenticated
  using ((select public.m2_eh_admin()));
