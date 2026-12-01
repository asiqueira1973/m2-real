-- =============================================================================
-- Fechou por Quanto — categorias de conta do MCP (seção 5; regra 11.22; épico 8.18).
-- Básico (padrão) e Pro têm teto por dia e por minuto; Admin não tem limite. Os números vêm de
-- packages/ingestao/src/config/regras.ts (limiar só lá). Quem é Admin se define fora do repositório
-- (supabase/seed/primeiro_admin.sql), nunca pelo painel.
-- =============================================================================

create type public.m2_categoria_cliente as enum ('basico', 'pro', 'admin');

alter table public.m2_clientes
  add column categoria public.m2_categoria_cliente not null default 'basico';

-- -----------------------------------------------------------------------------
-- m2_usa_token_mcp(hash, por_minuto_basico, por_dia_basico, por_minuto_pro, por_dia_pro)
-- (6.3; regra 11.22; épico 8.18)
-- O que faz: numa ida ao banco, confere o token (existe, não revogado, conta não bloqueada), aplica
-- o limite da CATEGORIA da conta (no minuto corrente e nas últimas 24 h, somando todos os tokens
-- dela), conta a chamada no token e grava ultimo_uso_em. Conta Admin não tem limite, mas a chamada
-- continua registrada (o painel mostra o uso). A trava consultiva por conta serializa chamadas
-- simultâneas da mesma pessoa. Chamada recusada não conta. Apaga as janelas do token com mais de 2 dias.
-- Recebe: hash do token e os limites do Básico e do Pro. Devolve: nenhuma linha se o token não vale;
-- senão (token_id, permitido, espera_s), com espera_s = segundos até liberar (0 se permitido).
-- -----------------------------------------------------------------------------
drop function public.m2_usa_token_mcp(text, integer, integer);

create function public.m2_usa_token_mcp(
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
  select t.id, t.cliente_id, c.categoria into v_token, v_cliente, v_categoria
    from public.m2_tokens_mcp t join public.m2_clientes c on c.id = t.cliente_id
   where t.hash_token = p_hash and t.revogado_em is null and c.bloqueado_em is null;
  if v_token is null then
    return;
  end if;
  perform pg_advisory_xact_lock(hashtext(v_cliente::text));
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
      -- Libera quando a janela mais antiga das últimas 24 h sair da conta.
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

revoke all on function public.m2_usa_token_mcp(text, integer, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.m2_usa_token_mcp(text, integer, integer, integer, integer) to service_role;

-- -----------------------------------------------------------------------------
-- m2_define_categoria_cliente(cliente_id, categoria) (seção 5; épico 8.18)
-- O que faz: o admin do painel troca a conta entre Básico e Pro. Admin não se concede nem se tira
-- pelo painel: o valor 'admin' é recusado (categoria_invalida) e a conta Admin não muda (conta_admin).
-- Recebe: id da conta e a categoria. Devolve: nada; erro acesso_negado se quem chama não é admin.
-- -----------------------------------------------------------------------------
create function public.m2_define_categoria_cliente(p_cliente_id uuid, p_categoria public.m2_categoria_cliente)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (select public.m2_eh_admin()) then
    raise exception 'acesso_negado';
  end if;
  if p_categoria not in ('basico', 'pro') then
    raise exception 'categoria_invalida';
  end if;
  if exists (select 1 from public.m2_clientes where id = p_cliente_id and categoria = 'admin') then
    raise exception 'conta_admin';
  end if;
  update public.m2_clientes set categoria = p_categoria where id = p_cliente_id;
end;
$$;

revoke all on function public.m2_define_categoria_cliente(uuid, public.m2_categoria_cliente) from public, anon;
grant execute on function public.m2_define_categoria_cliente(uuid, public.m2_categoria_cliente) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- m2_clientes_mcp(limite, deslocamento) (seção 10, tela Chaves de API; épicos 8.10 e 8.18)
-- O que faz: uma página das contas conectadas para o admin, agora com a categoria.
-- Recebe: tamanho da página e deslocamento. Devolve: as contas (vazio para quem não é admin), com
-- último uso, chamadas nas últimas 24 h, tokens ativos, categoria e o total de contas.
-- -----------------------------------------------------------------------------
drop function public.m2_clientes_mcp(integer, integer);

create function public.m2_clientes_mcp(limite integer, deslocamento integer)
returns table (id uuid, email text, criado_em timestamptz, bloqueado_em timestamptz, ultimo_uso_em timestamptz,
               chamadas_24h integer, tokens_ativos integer, total integer, categoria public.m2_categoria_cliente)
language sql stable security definer set search_path = '' as $$
  with pagina as (
    select c.*, count(*) over ()::integer as total
      from public.m2_clientes c
     where (select public.m2_eh_admin())
     order by c.criado_em desc, c.id
     limit limite offset deslocamento
  )
  select p.id, p.email, p.criado_em, p.bloqueado_em,
         (select max(t.ultimo_uso_em) from public.m2_tokens_mcp t where t.cliente_id = p.id),
         coalesce((select sum(u.chamadas)::integer from public.m2_uso_mcp u join public.m2_tokens_mcp t on t.id = u.token_id
                    where t.cliente_id = p.id and u.janela > now() - interval '24 hours'), 0),
         (select count(*)::integer from public.m2_tokens_mcp t where t.cliente_id = p.id and t.revogado_em is null),
         p.total,
         p.categoria
    from pagina p
   order by p.criado_em desc, p.id;
$$;

revoke all on function public.m2_clientes_mcp(integer, integer) from public, anon;
grant execute on function public.m2_clientes_mcp(integer, integer) to authenticated, service_role;
