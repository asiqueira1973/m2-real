-- =============================================================================
-- Fechou por Quanto — escolas e comércio perto do prédio (regra 11.27; épico 8.23).
-- Escolas do Censo Escolar (INEP) e estabelecimentos ativos do CNPJ (Receita Federal) em cinco grupos,
-- localizados pelo CNEFE 2022 como os prédios na 11.26. Cada carga grava as linhas com um id de carga
-- novo e só então troca a carga ativa (m2_cargas_vizinhanca), para a consulta nunca ver uma carga pela
-- metade; as linhas das cargas inativas são apagadas em lotes. Do comércio só se guarda o grupo e a
-- posição (princípio 4): sem CNPJ, razão social ou nome fantasia.
-- Carga pelo comando `npm run ingestao -- vizinhanca <pasta> <mês da Receita>`, todo mês (workflow).
-- =============================================================================

-- Rede da escola (TP_DEPENDENCIA do INEP: 1 federal, 2 estadual, 3 municipal, 4 privada).
create type public.m2_rede_escola as enum ('federal', 'estadual', 'municipal', 'particular');

-- Grupos de comércio da regra 11.27 (CNAE principal; a lista de CNAEs fica em regras.ts).
create type public.m2_grupo_comercio as enum ('mercado', 'padaria', 'farmacia', 'restaurante_bar', 'academia');

-- As duas fontes que têm carga ativa.
create type public.m2_fonte_vizinhanca as enum ('escolas', 'comercios');

-- -----------------------------------------------------------------------------
-- Carga ativa de cada fonte: a consulta só lê as linhas desta carga.
-- -----------------------------------------------------------------------------
create table public.m2_cargas_vizinhanca (
  fonte          public.m2_fonte_vizinhanca primary key,
  carga          uuid not null,
  referencia     text not null,                         -- "Censo Escolar 2024" ou "CNPJ 2026-12": citada na resposta
  linhas         integer not null check (linhas >= 0),  -- linhas da carga ativa
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now()
);

comment on table public.m2_cargas_vizinhanca is
  'Carga ativa das escolas e do comércio perto do prédio (regra 11.27; épico 8.23).';

create trigger m2_cargas_vizinhanca_atualizado_em before update on public.m2_cargas_vizinhanca
  for each row execute function public.m2_atualizar_atualizado_em();

-- -----------------------------------------------------------------------------
-- Escolas de educação básica em atividade e de ensino regular (Censo Escolar, INEP).
-- -----------------------------------------------------------------------------
create table public.m2_escolas (
  id           uuid primary key default gen_random_uuid(),
  carga        uuid not null,
  co_entidade  integer not null,                 -- código INEP da escola
  nome         text not null,
  rede         public.m2_rede_escola not null,
  infantil     boolean not null,                 -- IN_INF
  fundamental  boolean not null,                 -- IN_FUND
  medio        boolean not null,                 -- IN_MED
  latitude     numeric(9, 6) not null check (latitude between -90 and 90),
  longitude    numeric(9, 6) not null check (longitude between -180 and 180),
  metodo       public.m2_censo_metodo not null,  -- como o endereço foi localizado no CNEFE (11.27, passo 1)
  criado_em    timestamptz not null default now(),
  constraint m2_escolas_uma_por_carga unique (carga, co_entidade)
);

comment on table public.m2_escolas is
  'Escolas de educação básica do Censo Escolar (INEP), localizadas pelo CNEFE 2022 (regra 11.27; épico 8.23).';

-- Caixa de latitude e longitude da carga ativa, antes da distância.
create index m2_escolas_coordenadas on public.m2_escolas (carga, latitude, longitude);

-- -----------------------------------------------------------------------------
-- Estabelecimentos ativos na Receita, só grupo e posição.
-- -----------------------------------------------------------------------------
create table public.m2_comercios (
  id         uuid primary key default gen_random_uuid(),
  carga      uuid not null,
  grupo      public.m2_grupo_comercio not null,
  latitude   numeric(9, 6) not null check (latitude between -90 and 90),
  longitude  numeric(9, 6) not null check (longitude between -180 and 180),
  metodo     public.m2_censo_metodo not null,
  criado_em  timestamptz not null default now()
);

comment on table public.m2_comercios is
  'Estabelecimentos ativos do CNPJ (Receita) em cinco grupos, só grupo e posição (regra 11.27; épico 8.23).';

create index m2_comercios_coordenadas on public.m2_comercios (carga, latitude, longitude);

-- RLS e grants das três tabelas (3.5 e 6.4): o servidor (service role) lê e grava; o painel lê como admin.
alter table public.m2_cargas_vizinhanca enable row level security;
alter table public.m2_escolas enable row level security;
alter table public.m2_comercios enable row level security;

revoke all on public.m2_cargas_vizinhanca, public.m2_escolas, public.m2_comercios from anon, authenticated;
grant select on public.m2_cargas_vizinhanca, public.m2_escolas, public.m2_comercios to authenticated;

create policy m2_cargas_vizinhanca_leitura_admin on public.m2_cargas_vizinhanca
  for select to authenticated using ((select public.m2_eh_admin()));
create policy m2_escolas_leitura_admin on public.m2_escolas
  for select to authenticated using ((select public.m2_eh_admin()));
create policy m2_comercios_leitura_admin on public.m2_comercios
  for select to authenticated using ((select public.m2_eh_admin()));

-- -----------------------------------------------------------------------------
-- m2_ativar_carga_vizinhanca(p_fonte, p_carga, p_referencia) (regra 11.27; épico 8.23)
-- O que faz: depois de gravadas todas as linhas da carga nova, torna-a a carga ativa da fonte, numa só
--   instrução (a consulta passa da carga velha para a nova sem ver a nova pela metade).
-- Recebe: a fonte, o id da carga nova e a referência citada na resposta.
-- Devolve: quantas linhas a carga nova tem. Lança erro se a carga não tiver nenhuma linha (uma carga
--   vazia apagaria a vizinhança de todos os prédios).
-- SECURITY INVOKER: só o service role (comando vizinhanca) executa.
-- -----------------------------------------------------------------------------
create function public.m2_ativar_carga_vizinhanca(p_fonte public.m2_fonte_vizinhanca, p_carga uuid, p_referencia text)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_linhas integer;
begin
  if p_fonte = 'escolas' then
    select count(*) into v_linhas from public.m2_escolas where carga = p_carga;
  else
    select count(*) into v_linhas from public.m2_comercios where carga = p_carga;
  end if;
  if v_linhas = 0 then
    raise exception 'Carga % de % sem linhas: a carga ativa não foi trocada.', p_carga, p_fonte;
  end if;
  insert into public.m2_cargas_vizinhanca (fonte, carga, referencia, linhas)
  values (p_fonte, p_carga, p_referencia, v_linhas)
  on conflict (fonte) do update set carga = excluded.carga, referencia = excluded.referencia, linhas = excluded.linhas;
  return v_linhas;
end;
$$;

-- -----------------------------------------------------------------------------
-- m2_apagar_cargas_inativas(p_fonte, p_limite) (regra 11.27; épico 8.23)
-- O que faz: apaga até p_limite linhas que não são da carga ativa (a carga anterior, ou uma carga que
--   falhou no meio). Sem carga ativa, não apaga nada: a carga em andamento pode estar gravando.
-- Recebe: a fonte e o tamanho do lote (abaixo do limite de 8 s do PostgREST).
-- Devolve: quantas linhas apagou; o comando repete até devolver 0.
-- SECURITY INVOKER: só o service role executa.
-- -----------------------------------------------------------------------------
create function public.m2_apagar_cargas_inativas(p_fonte public.m2_fonte_vizinhanca, p_limite integer)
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
  if p_fonte = 'escolas' then
    with alvo as (select id from public.m2_escolas where carga <> v_ativa limit p_limite)
    delete from public.m2_escolas e using alvo where e.id = alvo.id;
  else
    with alvo as (select id from public.m2_comercios where carga <> v_ativa limit p_limite)
    delete from public.m2_comercios c using alvo where c.id = alvo.id;
  end if;
  get diagnostics v_apagadas = row_count;
  return v_apagadas;
end;
$$;

-- -----------------------------------------------------------------------------
-- m2_vizinhanca_predio(p_predio_id, p_raio_escolas_m, p_raio_comercio_m, p_escolas_listadas)
-- (regra 11.27, passos 2 a 4; épico 8.23)
-- O que faz: escolas da carga ativa a até p_raio_escolas_m do prédio (total, públicas, particulares e as
--   p_escolas_listadas mais próximas, com distância) e o comércio da carga ativa a até p_raio_comercio_m,
--   contado por grupo. Caixa de latitude e longitude pelo índice, depois haversine (como a 11.26).
-- Recebe: o prédio, os dois raios em metros e quantas escolas listar (regras.ts).
-- Devolve: jsonb { escolas_referencia, escolas_total, escolas_publicas, escolas_particulares, escolas[],
--   comercio_referencia, comercio{grupo: n} }; referência nula = fonte ainda sem carga. Nulo se o prédio
--   não tem coordenadas.
-- SECURITY INVOKER: respeita o RLS de quem chama (service role no MCP).
-- -----------------------------------------------------------------------------
create function public.m2_vizinhanca_predio(p_predio_id uuid, p_raio_escolas_m integer, p_raio_comercio_m integer, p_escolas_listadas integer)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with predio as (
    select p.latitude::float8 as lat, p.longitude::float8 as lon
      from public.m2_predios p
     where p.id = p_predio_id and p.latitude is not null
  ),
  ativa as (
    select (select carga from public.m2_cargas_vizinhanca where fonte = 'escolas') as escolas,
           (select carga from public.m2_cargas_vizinhanca where fonte = 'comercios') as comercios
  ),
  -- Graus por metro: 1 grau de latitude ≈ 111.320 m (constante geográfica, não regra).
  escolas as (
    select e.nome, e.rede, e.infantil, e.fundamental, e.medio,
           -- Haversine com o raio médio da Terra (6.371.000 m, constante geográfica).
           round(2 * 6371000 * asin(sqrt(
             power(sin(radians(e.latitude::float8 - pr.lat) / 2), 2)
             + cos(radians(pr.lat)) * cos(radians(e.latitude::float8)) * power(sin(radians(e.longitude::float8 - pr.lon) / 2), 2)
           )))::integer as distancia_m
      from public.m2_escolas e, predio pr, ativa a
     where e.carga = a.escolas
       and e.latitude between pr.lat - p_raio_escolas_m / 111320.0 and pr.lat + p_raio_escolas_m / 111320.0
       and e.longitude between pr.lon - p_raio_escolas_m / (111320.0 * cos(radians(pr.lat))) and pr.lon + p_raio_escolas_m / (111320.0 * cos(radians(pr.lat)))
  ),
  escolas_raio as (
    select * from escolas where distancia_m <= p_raio_escolas_m
  ),
  comercios as (
    select c.grupo
      from public.m2_comercios c, predio pr, ativa a
     where c.carga = a.comercios
       and c.latitude between pr.lat - p_raio_comercio_m / 111320.0 and pr.lat + p_raio_comercio_m / 111320.0
       and c.longitude between pr.lon - p_raio_comercio_m / (111320.0 * cos(radians(pr.lat))) and pr.lon + p_raio_comercio_m / (111320.0 * cos(radians(pr.lat)))
       and 2 * 6371000 * asin(sqrt(
             power(sin(radians(c.latitude::float8 - pr.lat) / 2), 2)
             + cos(radians(pr.lat)) * cos(radians(c.latitude::float8)) * power(sin(radians(c.longitude::float8 - pr.lon) / 2), 2)
           )) <= p_raio_comercio_m
  )
  select case when not exists (select 1 from predio) then null else jsonb_build_object(
    'escolas_referencia', (select referencia from public.m2_cargas_vizinhanca where fonte = 'escolas'),
    'escolas_total', (select count(*) from escolas_raio),
    'escolas_publicas', (select count(*) from escolas_raio where rede <> 'particular'),
    'escolas_particulares', (select count(*) from escolas_raio where rede = 'particular'),
    'escolas', coalesce((
      select jsonb_agg(jsonb_build_object('nome', nome, 'rede', rede, 'infantil', infantil, 'fundamental', fundamental, 'medio', medio, 'distancia_m', distancia_m) order by distancia_m, nome)
        from (select * from escolas_raio order by distancia_m, nome limit p_escolas_listadas) mais_proximas
    ), '[]'::jsonb),
    'comercio_referencia', (select referencia from public.m2_cargas_vizinhanca where fonte = 'comercios'),
    'comercio', coalesce((select jsonb_object_agg(grupo, n) from (select grupo, count(*) as n from comercios group by grupo) g), '{}'::jsonb)
  ) end;
$$;

revoke all on function public.m2_ativar_carga_vizinhanca(public.m2_fonte_vizinhanca, uuid, text) from public, anon, authenticated;
revoke all on function public.m2_apagar_cargas_inativas(public.m2_fonte_vizinhanca, integer) from public, anon, authenticated;
revoke all on function public.m2_vizinhanca_predio(uuid, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.m2_ativar_carga_vizinhanca(public.m2_fonte_vizinhanca, uuid, text) to service_role;
grant execute on function public.m2_apagar_cargas_inativas(public.m2_fonte_vizinhanca, integer) to service_role;
grant execute on function public.m2_vizinhanca_predio(uuid, integer, integer, integer) to service_role;
