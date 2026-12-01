-- =============================================================================
-- Fechou por Quanto — ligação tardia em lotes (seção 9.2; 8.17.1).
-- Em 30/11/2026, a recarga do IPTU 2026 criou ~35 mil unidades e a ligação incremental (8.17)
-- pegou todas de uma vez: 4 timeouts de 8 s e a calibração falhou. A ligação passa a andar em
-- lotes de unidades, com cursor (criado_em, id); a calibração chama em laço até o lote vir incompleto.
-- A função de 8.17 (m2_ligar_transacoes_unidades) fica para uso manual por SQL.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- m2_ligar_transacoes_unidades_lote(p_limite, p_desde, p_cursor_criado_em, p_cursor_id)
-- (seção 9.2: "quando o IPTU do ano seguinte trouxer o SQL, a calibração liga a guia à unidade")
-- O que faz: pega até p_limite unidades com criado_em >= p_desde, em ordem de (criado_em, id) e
-- depois do cursor, e preenche unidade_id e predio_id das guias sem unidade com o mesmo SQL.
-- Recebe: p_limite — unidades por chamada (LIGACAO_LOTE_UNIDADES); p_desde — marco incremental
-- (nulo = todas as unidades); p_cursor_criado_em e p_cursor_id — a última unidade do lote anterior
-- (os dois nulos na 1ª chamada).
-- Devolve: uma linha com processadas (unidades olhadas), ligadas (guias ligadas) e o cursor (a última
-- unidade do lote; nulo se o lote veio vazio). Lote com menos de p_limite unidades = fim.
-- Idempotente: repetir um lote com o mesmo cursor não religa nada (só guias com unidade_id nulo).
-- -----------------------------------------------------------------------------
create function public.m2_ligar_transacoes_unidades_lote(
  p_limite integer,
  p_desde timestamptz default null,
  p_cursor_criado_em timestamptz default null,
  p_cursor_id uuid default null
)
returns table (processadas integer, ligadas integer, cursor_criado_em timestamptz, cursor_id uuid)
language plpgsql
set search_path = ''
as $$
declare
  v_primeiro boolean := p_cursor_criado_em is null;
  v_criado timestamptz;
  v_id uuid;
begin
  if p_limite is null or p_limite < 1 then
    raise exception 'p_limite precisa ser positivo' using errcode = '22023';
  end if;
  if (p_cursor_criado_em is null) <> (p_cursor_id is null) then
    raise exception 'cursor incompleto: informe p_cursor_criado_em e p_cursor_id juntos' using errcode = '22023';
  end if;
  v_criado := coalesce(p_cursor_criado_em, p_desde, '-infinity'::timestamptz);
  v_id := p_cursor_id;

  return query
  with lote as (
    -- O cursor é (criado_em, id) porque um lote do IPTU inteiro nasce com o mesmo now() (até 2.000
    -- unidades no mesmo instante). "criado_em >= v_criado" à parte deixa o plano usar
    -- m2_unidades_criado_em_idx; a comparação de linha só descarta o que o lote anterior já viu.
    select u.id, u.sql, u.predio_id, u.criado_em
      from public.m2_unidades u
     where u.criado_em >= v_criado
       and (v_primeiro or (u.criado_em, u.id) > (v_criado, v_id))
     order by u.criado_em, u.id
     limit p_limite
  ),
  feitas as (
    update public.m2_transacoes t
       set unidade_id = l.id, predio_id = l.predio_id
      from lote l
     where t.unidade_id is null and t.sql = l.sql
    returning t.id
  ),
  ultima as (
    select l.criado_em, l.id from lote l order by l.criado_em desc, l.id desc limit 1
  )
  select (select count(*)::integer from lote),
         (select count(*)::integer from feitas),
         (select x.criado_em from ultima x),
         (select x.id from ultima x);
end;
$$;
revoke all on function public.m2_ligar_transacoes_unidades_lote(integer, timestamptz, timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.m2_ligar_transacoes_unidades_lote(integer, timestamptz, timestamptz, uuid) to service_role;
