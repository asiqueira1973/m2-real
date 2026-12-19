-- =============================================================================
-- Fechou por Quanto — assinatura Premium (Pro) pelo Asaas (épico 8.27; regra 11.30).
-- Decisão do usuário (19/12/2026): Pro a R$ 50 por mês, só cartão, pelo checkout hospedado do Asaas,
-- assinado pelo site ou pelo MCP. O cartão e os dados do pagador ficam só no Asaas.
-- A categoria gravada em m2_clientes continua sendo a do admin (8.18). A assinatura soma por cima:
-- a categoria EFETIVA é Pro enquanto a assinatura cobre (pro_ate > agora). Assim a assinatura nunca
-- rebaixa a conta Admin nem o Pro dado pelo admin, e a carência e o fim do mês pago vencem sozinhos,
-- sem rotina agendada.
-- Tudo só pelo servidor (service role): RLS ligado sem política.
-- =============================================================================

create type public.m2_situacao_assinatura as enum ('aguardando', 'ativa', 'atrasada', 'cancelada');

create table public.m2_assinaturas (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.m2_clientes (id),
  situacao public.m2_situacao_assinatura not null default 'aguardando',
  valor numeric(10, 2) not null check (valor > 0),
  asaas_checkout_id text unique,
  asaas_assinatura_id text unique,
  asaas_cliente_id text,
  pago_ate date,
  pro_ate timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  cancelada_em timestamptz
);
create index m2_assinaturas_cliente_idx on public.m2_assinaturas (cliente_id, criado_em desc);
create index m2_assinaturas_cliente_asaas_idx on public.m2_assinaturas (asaas_cliente_id);

alter table public.m2_assinaturas enable row level security;
revoke all on public.m2_assinaturas from anon, authenticated;

comment on table public.m2_assinaturas is
  'Assinaturas do Pro pelo Asaas (8.27; regra 11.30). pro_ate: até quando a conta é Pro por esta assinatura (pago_ate + carência; sem carência depois de cancelada). Sem dados do cartão nem do pagador.';

-- Eventos do webhook do Asaas, um por id: o mesmo evento recebido de novo não é aplicado outra vez.
-- Só os campos usados; nada do pagador.
create table public.m2_eventos_asaas (
  id text primary key,
  tipo text not null,
  checkout_id text,
  assinatura_asaas_id text,
  cliente_asaas_id text,
  referencia text,
  vencimento date,
  assinatura_id uuid references public.m2_assinaturas (id),
  resultado text,
  recebido_em timestamptz not null default now()
);
create index m2_eventos_asaas_assinatura_idx on public.m2_eventos_asaas (assinatura_id);

alter table public.m2_eventos_asaas enable row level security;
revoke all on public.m2_eventos_asaas from anon, authenticated;

comment on table public.m2_eventos_asaas is
  'Eventos recebidos do webhook do Asaas (8.27), pelo id, para não aplicar duas vezes. resultado: aplicado, sem_assinatura ou ignorado.';

-- -----------------------------------------------------------------------------
-- m2_categoria_efetiva(p_cliente_id) (regras 11.22, 11.29 e 11.30)
-- O que faz: a categoria que vale agora: Admin e Pro dados pelo admin ficam; o Básico vira Pro
-- enquanto alguma assinatura cobre a conta (pro_ate no futuro).
-- Recebe: a conta. Devolve: basico, pro ou admin (nulo se a conta não existe).
-- -----------------------------------------------------------------------------
create function public.m2_categoria_efetiva(p_cliente_id uuid)
returns public.m2_categoria_cliente
language sql stable security invoker set search_path = '' as $$
  select case
           when c.categoria <> 'basico' then c.categoria
           when exists (select 1 from public.m2_assinaturas a where a.cliente_id = c.id and a.pro_ate > now())
             then 'pro'::public.m2_categoria_cliente
           else c.categoria
         end
    from public.m2_clientes c
   where c.id = p_cliente_id;
$$;

revoke all on function public.m2_categoria_efetiva(uuid) from public, anon, authenticated;
grant execute on function public.m2_categoria_efetiva(uuid) to service_role;

-- -----------------------------------------------------------------------------
-- m2_usa_token_mcp(...) (6.3; regra 11.22; 8.18; 8.27)
-- Igual à do 8.18, mas o limite é o da categoria EFETIVA (Pro por assinatura conta como Pro).
-- -----------------------------------------------------------------------------
create or replace function public.m2_usa_token_mcp(
  p_hash text, p_por_minuto_basico integer, p_por_dia_basico integer, p_por_minuto_pro integer, p_por_dia_pro integer)
returns table (token_id uuid, permitido boolean, espera_s integer)
language plpgsql security definer set search_path = '' as $$
declare
  v_token uuid;
  v_cliente uuid;
  v_categoria public.m2_categoria_cliente;
  v_por_minuto integer;
  v_por_dia integer;
  v_minuto timestamptz := date_trunc('minute', now());
  v_no_minuto integer;
  v_no_dia integer;
  v_mais_antiga timestamptz;
begin
  select t.id, t.cliente_id into v_token, v_cliente
    from public.m2_tokens_mcp t join public.m2_clientes c on c.id = t.cliente_id
   where t.hash_token = p_hash and t.revogado_em is null and c.bloqueado_em is null;
  if v_token is null then
    return;
  end if;
  perform pg_advisory_xact_lock(hashtext(v_cliente::text));
  -- 8.27: a assinatura em dia vale como Pro.
  v_categoria := public.m2_categoria_efetiva(v_cliente);
  -- 8.18: Admin não passa pelo limite; Básico e Pro usam o teto da categoria.
  if v_categoria <> 'admin' then
    v_por_minuto := case v_categoria when 'pro' then p_por_minuto_pro else p_por_minuto_basico end;
    v_por_dia    := case v_categoria when 'pro' then p_por_dia_pro    else p_por_dia_basico    end;
    -- 11.22: o uso é da conta: soma todos os tokens dela (m2_tokens_mcp_cliente_idx).
    select coalesce(sum(u.chamadas) filter (where u.janela = v_minuto), 0),
           coalesce(sum(u.chamadas), 0),
           min(u.janela)
      into v_no_minuto, v_no_dia, v_mais_antiga
      from public.m2_uso_mcp u join public.m2_tokens_mcp t on t.id = u.token_id
     where t.cliente_id = v_cliente and u.janela > now() - interval '24 hours';
    if v_no_dia >= v_por_dia then
      return query select v_token, false, greatest(1, ceil(extract(epoch from (v_mais_antiga + interval '24 hours' + interval '1 minute' - now())))::integer);
      return;
    end if;
    if v_no_minuto >= v_por_minuto then
      return query select v_token, false, greatest(1, ceil(extract(epoch from (v_minuto + interval '1 minute' - now())))::integer);
      return;
    end if;
  end if;
  insert into public.m2_uso_mcp as u (token_id, janela, chamadas) values (v_token, v_minuto, 1)
  on conflict on constraint m2_uso_mcp_pkey do update set chamadas = u.chamadas + 1;
  update public.m2_tokens_mcp set ultimo_uso_em = now() where id = v_token;
  delete from public.m2_uso_mcp where m2_uso_mcp.token_id = v_token and janela < now() - interval '2 days';
  return query select v_token, true, 0;
end;
$$;

-- -----------------------------------------------------------------------------
-- m2_cota_relatorio(...) (regra 11.29; 8.27)
-- Igual à do 8.26, mas o limite é o da categoria EFETIVA.
-- -----------------------------------------------------------------------------
create or replace function public.m2_cota_relatorio(p_cliente_id uuid, p_limite_basico integer, p_limite_pro integer)
returns table (usados integer, limite integer)
language sql stable security invoker set search_path = '' as $$
  select (select count(*)::integer from public.m2_relatorios r
           where r.cliente_id = c.id
             and r.criado_em >= date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'),
         case public.m2_categoria_efetiva(c.id) when 'basico' then p_limite_basico when 'pro' then p_limite_pro else null end
    from public.m2_clientes c
   where c.id = p_cliente_id;
$$;

-- -----------------------------------------------------------------------------
-- m2_cria_assinatura(p_cliente_id, p_valor) (regra 11.30)
-- O que faz: abre uma assinatura "aguardando" para o checkout. Recusa conta Admin (conta_admin), conta
-- que já é Pro pelo admin (ja_pro) e conta com assinatura ativa ou atrasada (ja_assinante).
-- Recebe: a conta e o valor mensal (regras.ts). Devolve: o id, usado como externalReference no Asaas.
-- -----------------------------------------------------------------------------
create function public.m2_cria_assinatura(p_cliente_id uuid, p_valor numeric)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_categoria public.m2_categoria_cliente;
  v_id uuid;
begin
  select categoria into v_categoria from public.m2_clientes where id = p_cliente_id and bloqueado_em is null for update;
  if not found then
    raise exception 'conta_inexistente';
  end if;
  if v_categoria = 'admin' then
    raise exception 'conta_admin';
  end if;
  if v_categoria = 'pro' then
    raise exception 'ja_pro';
  end if;
  if exists (select 1 from public.m2_assinaturas where cliente_id = p_cliente_id and situacao in ('ativa', 'atrasada')) then
    raise exception 'ja_assinante';
  end if;
  insert into public.m2_assinaturas (cliente_id, valor) values (p_cliente_id, p_valor) returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.m2_cria_assinatura(uuid, numeric) from public, anon, authenticated;
grant execute on function public.m2_cria_assinatura(uuid, numeric) to service_role;

-- -----------------------------------------------------------------------------
-- m2_registra_checkout(p_assinatura_id, p_checkout_id) (8.27)
-- O que faz: guarda o id do checkout criado no Asaas na assinatura que aguarda.
-- Recebe: a assinatura e o id do checkout. Devolve: nada.
-- -----------------------------------------------------------------------------
create function public.m2_registra_checkout(p_assinatura_id uuid, p_checkout_id text)
returns void language sql security invoker set search_path = '' as $$
  update public.m2_assinaturas set asaas_checkout_id = p_checkout_id, atualizado_em = now()
   where id = p_assinatura_id and situacao = 'aguardando';
$$;

revoke all on function public.m2_registra_checkout(uuid, text) from public, anon, authenticated;
grant execute on function public.m2_registra_checkout(uuid, text) to service_role;

-- -----------------------------------------------------------------------------
-- m2_aplica_evento_asaas(...) (regra 11.30)
-- O que faz: grava o evento pelo id e, se é novo, atualiza a assinatura:
--   CHECKOUT_PAID e PAYMENT_CONFIRMED/RECEIVED: ativa; pago até o vencimento pago + 1 mês (sem vencimento,
--     hoje + 1 mês); Pro até o fim do dia "pago até + carência" (São Paulo). Cancelada continua cancelada,
--     sem carência.
--   PAYMENT_OVERDUE: atrasada (o Pro vence sozinho no fim da carência).
--   PAYMENT_REFUNDED e PAYMENT_CHARGEBACK_REQUESTED: o Pro acaba agora.
--   SUBSCRIPTION_DELETED e SUBSCRIPTION_INACTIVATED: cancelada; Pro até o fim do período pago, sem carência.
--   SUBSCRIPTION_CREATED/UPDATED e o resto: só ligam os ids.
-- A assinatura é achada pelo id da assinatura no Asaas, pelo checkout, pela referência (o nosso id) ou,
-- por último, pelo cliente do Asaas (a mais nova). Os ids que faltam são preenchidos.
-- Recebe: id e tipo do evento, ids do Asaas, referência, vencimento e a carência em dias (regras.ts).
-- Devolve: repetido, aplicado, ignorado ou sem_assinatura.
-- -----------------------------------------------------------------------------
create function public.m2_aplica_evento_asaas(
  p_evento_id text, p_tipo text, p_checkout_id text, p_assinatura_asaas_id text, p_cliente_asaas_id text,
  p_referencia text, p_vencimento date, p_carencia_dias integer)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  v_a public.m2_assinaturas%rowtype;
  v_pago date;
  v_resultado text := 'aplicado';
begin
  insert into public.m2_eventos_asaas (id, tipo, checkout_id, assinatura_asaas_id, cliente_asaas_id, referencia, vencimento)
  values (p_evento_id, p_tipo, p_checkout_id, p_assinatura_asaas_id, p_cliente_asaas_id, p_referencia, p_vencimento)
  on conflict (id) do nothing;
  if not found then
    return 'repetido';
  end if;

  if p_assinatura_asaas_id is not null then
    select * into v_a from public.m2_assinaturas where asaas_assinatura_id = p_assinatura_asaas_id for update;
  end if;
  if v_a.id is null and p_checkout_id is not null then
    select * into v_a from public.m2_assinaturas where asaas_checkout_id = p_checkout_id for update;
  end if;
  if v_a.id is null and p_referencia ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select * into v_a from public.m2_assinaturas where id = p_referencia::uuid for update;
  end if;
  if v_a.id is null and p_cliente_asaas_id is not null then
    select * into v_a from public.m2_assinaturas where asaas_cliente_id = p_cliente_asaas_id
     order by criado_em desc limit 1 for update;
  end if;
  if v_a.id is null then
    update public.m2_eventos_asaas set resultado = 'sem_assinatura' where id = p_evento_id;
    return 'sem_assinatura';
  end if;

  update public.m2_assinaturas
     set asaas_assinatura_id = coalesce(asaas_assinatura_id, p_assinatura_asaas_id),
         asaas_checkout_id = coalesce(asaas_checkout_id, p_checkout_id),
         asaas_cliente_id = coalesce(asaas_cliente_id, p_cliente_asaas_id),
         atualizado_em = now()
   where id = v_a.id;

  if p_tipo in ('CHECKOUT_PAID', 'PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED') then
    -- 11.30: o pagamento cobre um mês a partir do vencimento pago.
    v_pago := greatest(coalesce(v_a.pago_ate, '-infinity'::date),
                       (coalesce(p_vencimento, (now() at time zone 'America/Sao_Paulo')::date) + interval '1 month')::date);
    update public.m2_assinaturas
       set situacao = case when situacao = 'cancelada' then situacao else 'ativa' end,
           pago_ate = v_pago,
           pro_ate = ((v_pago + case when situacao = 'cancelada' then 0 else p_carencia_dias end + 1)::timestamp
                      at time zone 'America/Sao_Paulo')
     where id = v_a.id;
  elsif p_tipo = 'PAYMENT_OVERDUE' then
    update public.m2_assinaturas set situacao = 'atrasada' where id = v_a.id and situacao = 'ativa';
  elsif p_tipo in ('PAYMENT_REFUNDED', 'PAYMENT_CHARGEBACK_REQUESTED') then
    update public.m2_assinaturas set pro_ate = least(coalesce(pro_ate, now()), now()) where id = v_a.id;
  elsif p_tipo in ('SUBSCRIPTION_DELETED', 'SUBSCRIPTION_INACTIVATED') then
    -- 11.30: cancelada continua Pro até o fim do mês já pago, sem carência.
    update public.m2_assinaturas
       set situacao = 'cancelada', cancelada_em = coalesce(cancelada_em, now()),
           pro_ate = case when pago_ate is null then least(coalesce(pro_ate, now()), now())
                          else least(coalesce(pro_ate, 'infinity'), ((pago_ate + 1)::timestamp at time zone 'America/Sao_Paulo')) end
     where id = v_a.id;
  else
    v_resultado := 'ignorado';
  end if;

  update public.m2_eventos_asaas set resultado = v_resultado, assinatura_id = v_a.id where id = p_evento_id;
  return v_resultado;
end;
$$;

revoke all on function public.m2_aplica_evento_asaas(text, text, text, text, text, text, date, integer) from public, anon, authenticated;
grant execute on function public.m2_aplica_evento_asaas(text, text, text, text, text, text, date, integer) to service_role;

-- -----------------------------------------------------------------------------
-- m2_assinatura_do_cliente(p_cliente_id) (8.27; minha_assinatura e /premium)
-- O que faz: a categoria efetiva da conta e a assinatura mais recente que não ficou só aguardando
-- (ou, se não há outra, a aguardando mais nova).
-- Recebe: a conta. Devolve: uma linha (campos da assinatura nulos se nunca assinou).
-- -----------------------------------------------------------------------------
create function public.m2_assinatura_do_cliente(p_cliente_id uuid)
returns table (categoria public.m2_categoria_cliente, assinatura_id uuid, situacao public.m2_situacao_assinatura,
               valor numeric, pago_ate date, pro_ate timestamptz, asaas_assinatura_id text, criado_em timestamptz,
               cancelada_em timestamptz)
language sql stable security invoker set search_path = '' as $$
  select public.m2_categoria_efetiva(c.id), a.id, a.situacao, a.valor, a.pago_ate, a.pro_ate, a.asaas_assinatura_id,
         a.criado_em, a.cancelada_em
    from public.m2_clientes c
    left join lateral (
      select * from public.m2_assinaturas x
       where x.cliente_id = c.id
       order by (x.situacao = 'aguardando'), x.criado_em desc
       limit 1
    ) a on true
   where c.id = p_cliente_id;
$$;

revoke all on function public.m2_assinatura_do_cliente(uuid) from public, anon, authenticated;
grant execute on function public.m2_assinatura_do_cliente(uuid) to service_role;
