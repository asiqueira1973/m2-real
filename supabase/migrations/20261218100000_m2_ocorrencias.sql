-- =============================================================================
-- Fechou por Quanto — ocorrências registradas perto do prédio (regra 11.28; épico 8.24).
-- Boletins de ocorrência da Secretaria da Segurança Pública (SSP-SP): roubos e furtos (SPDadosCriminais)
-- e roubos e furtos de celular (CelularesSubtraidos) dos últimos 12 meses publicados, contados a até
-- 500 m de cada prédio. A contagem é feita na carga (`npm run ingestao -- ocorrencias <pasta>`) e o banco
-- guarda só o número por prédio: nenhum boletim, endereço ou ponto de ocorrência (princípio 4).
-- A troca de carga usa a mesma tabela de cargas ativas do 8.23 (m2_cargas_vizinhanca), com a fonte nova
-- 'ocorrencias' e a coluna nova `registros` (boletins usados na carga, mostrada no site).
-- =============================================================================

alter type public.m2_fonte_vizinhanca add value if not exists 'ocorrencias';

-- Registros da fonte usados na carga (ocorrências: as da janela de 12 meses perto dos prédios, crimes e celulares somados). Nulo nas fontes do 8.23.
alter table public.m2_cargas_vizinhanca add column registros integer check (registros >= 0);

comment on column public.m2_cargas_vizinhanca.registros is
  'Registros da fonte usados na carga; nas ocorrências, as da janela perto dos prédios, crimes e celulares somados (regra 11.28; épico 8.24).';

-- -----------------------------------------------------------------------------
-- Ocorrências registradas a até 500 m de cada prédio, só a contagem.
-- -----------------------------------------------------------------------------
create table public.m2_ocorrencias_predio (
  carga           uuid not null,
  predio_id       uuid not null references public.m2_predios (id) on delete cascade,
  roubos          integer not null check (roubos >= 0),           -- natureza "ROUBO - OUTROS"
  furtos          integer not null check (furtos >= 0),           -- natureza "FURTO - OUTROS"
  roubos_veiculo  integer not null check (roubos_veiculo >= 0),   -- "ROUBO DE VEÍCULO"
  furtos_veiculo  integer not null check (furtos_veiculo >= 0),   -- "FURTO DE VEÍCULO"
  roubos_celular  integer not null check (roubos_celular >= 0),   -- celulares, rubrica Roubo (art. 157)
  furtos_celular  integer not null check (furtos_celular >= 0),   -- celulares, rubrica Furto (art. 155)
  criado_em       timestamptz not null default now(),
  primary key (carga, predio_id)
);

comment on table public.m2_ocorrencias_predio is
  'Boletins de roubo e furto da SSP-SP a até 500 m do prédio nos últimos 12 meses publicados, só a contagem (regra 11.28; épico 8.24).';

-- A pk começa pela carga; este índice serve à leitura por prédio e à cascata de m2_predios.
create index m2_ocorrencias_predio_predio on public.m2_ocorrencias_predio (predio_id);

alter table public.m2_ocorrencias_predio enable row level security;
revoke all on public.m2_ocorrencias_predio from anon, authenticated;
grant select on public.m2_ocorrencias_predio to authenticated;
create policy m2_ocorrencias_predio_leitura_admin on public.m2_ocorrencias_predio
  for select to authenticated using ((select public.m2_eh_admin()));

-- -----------------------------------------------------------------------------
-- m2_ativar_carga_vizinhanca(p_fonte, p_carga, p_referencia, p_registros) (regras 11.27 e 11.28)
-- O que faz: depois de gravadas todas as linhas da carga nova, torna-a a carga ativa da fonte, numa só
--   instrução (a consulta passa da carga velha para a nova sem ver a nova pela metade).
-- Recebe: a fonte, o id da carga nova, a referência citada na resposta e, opcional, quantos registros da
--   fonte a carga usou (nas ocorrências, as da janela perto dos prédios).
-- Devolve: quantas linhas a carga nova tem. Lança erro se a carga não tiver nenhuma linha (uma carga
--   vazia apagaria a vizinhança de todos os prédios).
-- SECURITY INVOKER: só o service role (comandos vizinhanca e ocorrencias) executa.
-- Substitui a versão de 3 parâmetros do 8.23 (o 4º tem default, as chamadas antigas continuam valendo).
-- -----------------------------------------------------------------------------
drop function public.m2_ativar_carga_vizinhanca(public.m2_fonte_vizinhanca, uuid, text);

create function public.m2_ativar_carga_vizinhanca(p_fonte public.m2_fonte_vizinhanca, p_carga uuid, p_referencia text, p_registros integer default null)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_linhas integer;
begin
  -- Comparação pelo texto: o valor 'ocorrencias' nasce nesta migration (11.28).
  if p_fonte::text = 'escolas' then
    select count(*) into v_linhas from public.m2_escolas where carga = p_carga;
  elsif p_fonte::text = 'comercios' then
    select count(*) into v_linhas from public.m2_comercios where carga = p_carga;
  else
    select count(*) into v_linhas from public.m2_ocorrencias_predio where carga = p_carga;
  end if;
  if v_linhas = 0 then
    raise exception 'Carga % de % sem linhas: a carga ativa não foi trocada.', p_carga, p_fonte;
  end if;
  insert into public.m2_cargas_vizinhanca (fonte, carga, referencia, linhas, registros)
  values (p_fonte, p_carga, p_referencia, v_linhas, p_registros)
  on conflict (fonte) do update set carga = excluded.carga, referencia = excluded.referencia, linhas = excluded.linhas, registros = excluded.registros;
  return v_linhas;
end;
$$;

-- -----------------------------------------------------------------------------
-- m2_apagar_cargas_inativas(p_fonte, p_limite) (regras 11.27 e 11.28)
-- O que faz: apaga até p_limite linhas que não são da carga ativa (a carga anterior, ou uma carga que
--   falhou no meio). Sem carga ativa, não apaga nada: a carga em andamento pode estar gravando.
-- Recebe: a fonte e o tamanho do lote (abaixo do limite de 8 s do PostgREST).
-- Devolve: quantas linhas apagou; o comando repete até devolver 0.
-- SECURITY INVOKER: só o service role executa.
-- -----------------------------------------------------------------------------
create or replace function public.m2_apagar_cargas_inativas(p_fonte public.m2_fonte_vizinhanca, p_limite integer)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ativa uuid := (select carga from public.m2_cargas_vizinhanca where fonte = p_fonte);
  v_apagadas integer;
begin
  if v_ativa is null then
    return 0;
  end if;
  if p_fonte::text = 'escolas' then
    with alvo as (select id from public.m2_escolas where carga <> v_ativa limit p_limite)
    delete from public.m2_escolas e using alvo where e.id = alvo.id;
  elsif p_fonte::text = 'comercios' then
    with alvo as (select id from public.m2_comercios where carga <> v_ativa limit p_limite)
    delete from public.m2_comercios c using alvo where c.id = alvo.id;
  else
    with alvo as (select carga, predio_id from public.m2_ocorrencias_predio where carga <> v_ativa limit p_limite)
    delete from public.m2_ocorrencias_predio o using alvo where o.carga = alvo.carga and o.predio_id = alvo.predio_id;
  end if;
  get diagnostics v_apagadas = row_count;
  return v_apagadas;
end;
$$;

-- -----------------------------------------------------------------------------
-- m2_ocorrencias_predio(p_predio_id) (regra 11.28, passos 4 e 5; épico 8.24)
-- O que faz: as ocorrências registradas a até 500 m do prédio na carga ativa e, para comparar, a mediana
--   de cada contagem entre os prédios do mesmo bairro (só dado, sem nota nem adjetivo).
-- Recebe: o prédio.
-- Devolve: jsonb { referencia, boletins, roubos, furtos, roubos_veiculo, furtos_veiculo, roubos_celular,
--   furtos_celular, bairro, predios_bairro, mediana_bairro { mesmas seis contagens } }. Nulo se ainda não
--   há carga ou o prédio não está nela (sem coordenadas, ou entrou na base depois da carga).
-- SECURITY INVOKER: respeita o RLS de quem chama (service role no MCP).
-- -----------------------------------------------------------------------------
create function public.m2_ocorrencias_predio(p_predio_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with ativa as (
    -- Pelo texto: o valor 'ocorrencias' nasce nesta mesma migration (11.28).
    select carga, referencia, registros from public.m2_cargas_vizinhanca where fonte::text = 'ocorrencias'
  ),
  alvo as (
    select o.*, p.bairro_id
      from public.m2_ocorrencias_predio o
      join public.m2_predios p on p.id = o.predio_id
      join ativa a on a.carga = o.carga
     where o.predio_id = p_predio_id
  ),
  bairro as (
    select count(*) as predios,
           percentile_cont(0.5) within group (order by o.roubos) as roubos,
           percentile_cont(0.5) within group (order by o.furtos) as furtos,
           percentile_cont(0.5) within group (order by o.roubos_veiculo) as roubos_veiculo,
           percentile_cont(0.5) within group (order by o.furtos_veiculo) as furtos_veiculo,
           percentile_cont(0.5) within group (order by o.roubos_celular) as roubos_celular,
           percentile_cont(0.5) within group (order by o.furtos_celular) as furtos_celular
      from public.m2_ocorrencias_predio o
      join public.m2_predios p on p.id = o.predio_id
      join ativa a on a.carga = o.carga
      join alvo t on t.bairro_id = p.bairro_id
  )
  select case when not exists (select 1 from alvo) then null else (
    select jsonb_build_object(
      'referencia', a.referencia,
      'boletins', a.registros,
      'roubos', t.roubos, 'furtos', t.furtos,
      'roubos_veiculo', t.roubos_veiculo, 'furtos_veiculo', t.furtos_veiculo,
      'roubos_celular', t.roubos_celular, 'furtos_celular', t.furtos_celular,
      'bairro', (select nome from public.m2_bairros where id = t.bairro_id),
      'predios_bairro', b.predios,
      'mediana_bairro', jsonb_build_object(
        'roubos', round(b.roubos), 'furtos', round(b.furtos),
        'roubos_veiculo', round(b.roubos_veiculo), 'furtos_veiculo', round(b.furtos_veiculo),
        'roubos_celular', round(b.roubos_celular), 'furtos_celular', round(b.furtos_celular)
      )
    )
    from alvo t, ativa a, bairro b
  ) end;
$$;

revoke all on function public.m2_ativar_carga_vizinhanca(public.m2_fonte_vizinhanca, uuid, text, integer) from public, anon, authenticated;
revoke all on function public.m2_ocorrencias_predio(uuid) from public, anon, authenticated;
grant execute on function public.m2_ativar_carga_vizinhanca(public.m2_fonte_vizinhanca, uuid, text, integer) to service_role;
grant execute on function public.m2_ocorrencias_predio(uuid) to service_role;
