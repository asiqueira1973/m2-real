-- =============================================================================
-- Fechou por Quanto — fila de calibração sob demanda (regra 11.24; épico 8.20).
-- O prédio que alguém consulta pelo MCP e ainda tem área estimada entra na fila; a rotina coleta-fila
-- (de hora em hora) coleta os anúncios só desses prédios e roda a calibração. Substitui a coleta
-- semanal automática de anúncios (decisão do usuário, 01/12/2026). Os tetos vêm de
-- packages/ingestao/src/config/regras.ts (limiar só lá) e chegam aqui como parâmetros.
-- =============================================================================

-- Créditos do Firecrawl gastos por execução (nulo nas rotinas sem Firecrawl): o teto diário da fila sai daqui.
alter table public.m2_execucoes_ingestao add column creditos_firecrawl integer;

comment on column public.m2_execucoes_ingestao.creditos_firecrawl is
  'Créditos do Firecrawl gastos na execução (8.20; regra 11.24). Nulo nas rotinas que não usam o Firecrawl.';

-- -----------------------------------------------------------------------------
-- m2_fila_calibracao: um registro por prédio (11.24). status: na_fila → coletando → coletado; um
-- prédio coletado há mais de 90 dias (11.13) pode voltar para na_fila.
-- -----------------------------------------------------------------------------
create table public.m2_fila_calibracao (
  predio_id      uuid primary key references public.m2_predios (id) on delete cascade,
  cliente_id     uuid references public.m2_clientes (id) on delete set null,  -- conta que pôs (ou repôs) o prédio na fila
  status         text not null default 'na_fila' check (status in ('na_fila', 'coletando', 'coletado')),
  entrou_em      timestamptz not null default now(),
  coletado_em    timestamptz,
  execucao_id    uuid references public.m2_execucoes_ingestao (id) on delete set null,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now()
);

comment on table public.m2_fila_calibracao is
  'Fila de calibração sob demanda (regra 11.24; épico 8.20): prédios consultados pelo MCP com área estimada.';

create index m2_fila_calibracao_status_entrou_idx on public.m2_fila_calibracao (status, entrou_em);
create index m2_fila_calibracao_cliente_entrou_idx on public.m2_fila_calibracao (cliente_id, entrou_em);
create index m2_fila_calibracao_execucao_idx on public.m2_fila_calibracao (execucao_id);

-- Trigger m2_fila_calibracao_atualizado_em (7.2): mantém atualizado_em a cada mudança de status. É dele que a
-- rotina coleta-fila sabe há quanto tempo um prédio está em "coletando" (FILA_COLETANDO_EXPIRA_MIN, 11.24).
create trigger m2_fila_calibracao_atualizado_em before update on public.m2_fila_calibracao
  for each row execute function public.m2_atualizar_atualizado_em();

alter table public.m2_fila_calibracao enable row level security;

-- 3.5 (defesa em profundidade): a tabela guarda qual conta consultou qual prédio. Anon não chega a ela; o
-- logado só lê, e a RLS deixa só o admin ver linhas. A escrita é do service role.
revoke all on public.m2_fila_calibracao from anon, authenticated;
grant select on public.m2_fila_calibracao to authenticated;

-- 6.4: só admin ativo lê (painel); a escrita é do service role (MCP e rotina).
create policy m2_fila_calibracao_leitura_admin on public.m2_fila_calibracao
  for select to authenticated
  using ((select public.m2_eh_admin()));

-- -----------------------------------------------------------------------------
-- m2_enfileira_calibracao(prédio, token, máximo por conta em 24 h, dias de recoleta) (regra 11.24)
-- O que faz: põe o prédio na fila, de forma atômica (trava consultiva por prédio):
--   1. já está na fila (na_fila/coletando) → 'na_fila', sem duplicar;
--   2. coletado há menos de p_recoleta_dias (ultima_coleta_em do prédio ou coletado_em da fila) → 'coletado';
--   3. sem token (chave do painel) → 'sem_conta', não entra;
--   4. a conta do token já pôs p_max_conta_dia prédios nas últimas 24 h → 'limite', não entra;
--   5. senão entra (ou volta) na fila → 'na_fila'.
-- Recebe: id do prédio, id do token OAuth (ou nulo), o limite por conta e os dias de recoleta.
-- Devolve: a situação ('na_fila' | 'coletado' | 'sem_conta' | 'limite').
-- -----------------------------------------------------------------------------
create function public.m2_enfileira_calibracao(p_predio uuid, p_token uuid, p_max_conta_dia integer, p_recoleta_dias integer)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_fila public.m2_fila_calibracao%rowtype;
  v_ultima_coleta timestamptz;
  v_cliente uuid;
  v_na_conta integer;
begin
  perform pg_advisory_xact_lock(hashtext('m2_fila_calibracao:' || p_predio::text));

  select * into v_fila from public.m2_fila_calibracao f where f.predio_id = p_predio;
  if found and v_fila.status in ('na_fila', 'coletando') then
    return 'na_fila';
  end if;

  select p.ultima_coleta_em into v_ultima_coleta from public.m2_predios p where p.id = p_predio;
  if greatest(v_ultima_coleta, v_fila.coletado_em) > now() - make_interval(days => p_recoleta_dias) then
    return 'coletado';
  end if;

  if p_token is null then
    return 'sem_conta';
  end if;
  select t.cliente_id into v_cliente from public.m2_tokens_mcp t where t.id = p_token;
  if v_cliente is null then
    return 'sem_conta';
  end if;

  -- 11.24: limite por conta nas últimas 24 h (janela móvel, como a 11.22); a trava por conta serializa.
  perform pg_advisory_xact_lock(hashtext('m2_fila_calibracao_conta:' || v_cliente::text));
  select count(*) into v_na_conta from public.m2_fila_calibracao f
   where f.cliente_id = v_cliente and f.entrou_em > now() - interval '24 hours';
  if v_na_conta >= p_max_conta_dia then
    return 'limite';
  end if;

  insert into public.m2_fila_calibracao as f (predio_id, cliente_id, status, entrou_em, coletado_em, execucao_id)
  values (p_predio, v_cliente, 'na_fila', now(), null, null)
  on conflict (predio_id) do update
    set cliente_id = excluded.cliente_id, status = 'na_fila', entrou_em = now(), coletado_em = null, execucao_id = null;
  return 'na_fila';
end;
$$;

comment on function public.m2_enfileira_calibracao(uuid, uuid, integer, integer) is
  'Regra 11.24 (épico 8.20): põe o prédio consultado na fila de calibração; devolve na_fila, coletado, sem_conta ou limite.';

revoke all on function public.m2_enfileira_calibracao(uuid, uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.m2_enfileira_calibracao(uuid, uuid, integer, integer) to service_role;
