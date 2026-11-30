-- =============================================================================
-- Fechou por Quanto — limite de uso do MCP por conta (regra 11.22; épico 8.17).
-- Antes o limite era por token: cada nova conexão de assistente ganhava um limite inteiro.
-- Agora soma o uso de todos os tokens da conta, inclusive os revogados (reconectar não zera).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- m2_usa_token_mcp(hash, por_minuto, por_dia) (6.3; regra 11.22)
-- O que faz: numa ida ao banco, confere o token (existe, não revogado, conta não bloqueada), aplica
-- o limite de chamadas DA CONTA (no minuto corrente e nas últimas 24 h, somando todos os tokens
-- dela), conta a chamada no token e grava ultimo_uso_em. A trava consultiva por conta serializa
-- chamadas simultâneas da mesma pessoa. Chamada recusada não conta. Apaga as janelas do token com
-- mais de 2 dias.
-- Recebe: hash do token e os dois limites. Devolve: nenhuma linha se o token não vale; senão
-- (token_id, permitido, espera_s), com espera_s = segundos até liberar (0 se permitido).
-- -----------------------------------------------------------------------------
create or replace function public.m2_usa_token_mcp(p_hash text, p_por_minuto integer, p_por_dia integer)
returns table (token_id uuid, permitido boolean, espera_s integer)
language plpgsql security definer set search_path = '' as $$
declare
  v_token uuid;
  v_cliente uuid;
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
  -- 11.22: o uso é da conta: soma todos os tokens dela (m2_tokens_mcp_cliente_idx).
  select coalesce(sum(u.chamadas) filter (where u.janela = v_minuto), 0),
         coalesce(sum(u.chamadas), 0),
         min(u.janela)
    into v_no_minuto, v_no_dia, v_mais_antiga
    from public.m2_uso_mcp u join public.m2_tokens_mcp t on t.id = u.token_id
   where t.cliente_id = v_cliente and u.janela > now() - interval '24 hours';
  if v_no_dia >= p_por_dia then
    -- Libera quando a janela mais antiga das últimas 24 h sair da conta.
    return query select v_token, false, greatest(1, ceil(extract(epoch from (v_mais_antiga + interval '24 hours' + interval '1 minute' - now())))::integer);
    return;
  end if;
  if v_no_minuto >= p_por_minuto then
    return query select v_token, false, greatest(1, ceil(extract(epoch from (v_minuto + interval '1 minute' - now())))::integer);
    return;
  end if;
  insert into public.m2_uso_mcp as u (token_id, janela, chamadas) values (v_token, v_minuto, 1)
  on conflict on constraint m2_uso_mcp_pkey do update set chamadas = u.chamadas + 1;
  update public.m2_tokens_mcp set ultimo_uso_em = now() where id = v_token;
  delete from public.m2_uso_mcp where m2_uso_mcp.token_id = v_token and janela < now() - interval '2 days';
  return query select v_token, true, 0;
end;
$$;
