-- =============================================================================
-- Fechou por Quanto — ligação tardia incremental (seção 9.2; épico 8.17).
-- A ingestão do ITBI já liga cada guia à unidade na gravação (m2_unidades_por_sql). Uma guia só
-- fica ligável depois quando o IPTU traz uma unidade NOVA. Cruzar as ~92 mil guias sem unidade com
-- as ~403 mil unidades a cada calibração passava dos 8 s do PostgREST; agora a calibração passa
-- p_desde e só as unidades criadas desde então são olhadas.
-- =============================================================================
create index if not exists m2_unidades_criado_em_idx on public.m2_unidades (criado_em);

drop function if exists public.m2_ligar_transacoes_unidades();

-- -----------------------------------------------------------------------------
-- m2_ligar_transacoes_unidades(p_desde) (seção 9.2: "quando o IPTU do ano seguinte trouxer o SQL,
-- a calibração liga a guia à unidade")
-- O que faz: preenche unidade_id e predio_id das guias que ainda não têm, pelo SQL.
-- Recebe: p_desde — só unidades com criado_em >= p_desde (calibração: início da última calibração
-- concluída menos LIGACAO_MARGEM_HORAS); nulo = varredura completa (banco novo).
-- Devolve: quantas guias foram ligadas. Chamada pela calibração (8.6).
-- -----------------------------------------------------------------------------
create function public.m2_ligar_transacoes_unidades(p_desde timestamptz default null)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_ligadas integer;
begin
  if p_desde is null then
    update public.m2_transacoes t
       set unidade_id = u.id, predio_id = u.predio_id
      from public.m2_unidades u
     where t.unidade_id is null and u.sql = t.sql;
  else
    -- Dois ramos (e não "p_desde is null or ..."): assim o plano usa o índice de criado_em.
    update public.m2_transacoes t
       set unidade_id = u.id, predio_id = u.predio_id
      from public.m2_unidades u
     where u.criado_em >= p_desde and t.unidade_id is null and u.sql = t.sql;
  end if;
  get diagnostics v_ligadas = row_count;
  return v_ligadas;
end;
$$;
revoke all on function public.m2_ligar_transacoes_unidades(timestamptz) from public, anon, authenticated;
grant execute on function public.m2_ligar_transacoes_unidades(timestamptz) to service_role;
