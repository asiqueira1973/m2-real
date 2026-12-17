-- =============================================================================
-- Fechou por Quanto — entorno do prédio pelo Censo 2022 (regra 11.26; épico 8.22).
-- Os setores censitários da cidade de São Paulo, com o centro (média das coordenadas dos endereços do
-- CNEFE 2022) e só os agregados que o entorno usa (princípio 4): moradores, domicílios, domicílios
-- ocupados, apartamentos e duas faixas de idade. Cada prédio guarda o setor e as coordenadas, e o
-- método da ligação (princípio 5). O entorno soma os setores num raio passado pelo MCP
-- (CENSO_RAIO_ENTORNO_M em regras.ts). Carga pelo comando `npm run ingestao -- censo <pasta>`.
-- =============================================================================

-- Método da ligação prédio → setor (regra 11.26, passo 1), do mais forte ao mais fraco.
create type public.m2_censo_metodo as enum ('endereco', 'numero_vizinho', 'logradouro', 'cep');

create table public.m2_censo_setores (
  cd_setor             char(15) primary key check (cd_setor ~ '^[0-9]{15}$'),  -- código IBGE do setor (sem o sufixo de situação)
  -- Centro do setor; nulo quando nenhum endereço do setor tem coordenada no CNEFE (o setor conta na
  -- cidade, mas não entra em nenhum raio).
  latitude             numeric(9, 6) check (latitude between -90 and 90),
  longitude            numeric(9, 6) check (longitude between -180 and 180),
  -- Agregados do Censo 2022; nulo quando o IBGE protege o valor por sigilo ("X").
  moradores            integer check (moradores >= 0),             -- básico V0001
  domicilios           integer check (domicilios >= 0),            -- básico V0002
  domicilios_ocupados  integer check (domicilios_ocupados >= 0),   -- básico V0007 (particulares permanentes ocupados)
  apartamentos         integer check (apartamentos >= 0),          -- domicílio 1, V00049 (ocupados do tipo apartamento)
  moradores_ate_14     integer check (moradores_ate_14 >= 0),      -- demografia V01031 + V01032 + V01033
  moradores_60_mais    integer check (moradores_60_mais >= 0),     -- demografia V01040 + V01041
  criado_em            timestamptz not null default now(),
  atualizado_em        timestamptz not null default now(),
  constraint m2_censo_setores_centro_completo check ((latitude is null) = (longitude is null))
);

comment on table public.m2_censo_setores is
  'Setores censitários de São Paulo com centro e agregados do Censo 2022 (IBGE), usados no entorno do prédio (regra 11.26; épico 8.22).';

-- Índice da caixa de latitude e longitude que m2_entorno_predio usa antes da distância.
create index m2_censo_setores_coordenadas on public.m2_censo_setores (latitude, longitude);

-- Trigger m2_censo_setores_atualizado_em (7.2): mantém atualizado_em quando a carga regrava o setor.
create trigger m2_censo_setores_atualizado_em before update on public.m2_censo_setores
  for each row execute function public.m2_atualizar_atualizado_em();

alter table public.m2_censo_setores enable row level security;

-- 3.5 (defesa em profundidade): dado público, mas só o servidor (service role) lê e grava; o painel lê como admin.
revoke all on public.m2_censo_setores from anon, authenticated;
grant select on public.m2_censo_setores to authenticated;

-- 6.4: só admin ativo lê pelo painel; a escrita é do service role (comando censo).
create policy m2_censo_setores_leitura_admin on public.m2_censo_setores
  for select to authenticated
  using ((select public.m2_eh_admin()));

-- Setor e coordenadas do prédio (regra 11.26, passos 1 e 2). Nulos quando o prédio não foi ligado.
alter table public.m2_predios
  add column censo_setor  char(15) references public.m2_censo_setores (cd_setor) on delete set null,
  add column censo_metodo public.m2_censo_metodo,
  add column latitude     numeric(9, 6) check (latitude between -90 and 90),
  add column longitude    numeric(9, 6) check (longitude between -180 and 180),
  -- Ligação coerente: com setor, sempre com método e coordenadas; sem setor, nada.
  add constraint m2_predios_censo_completo check (
    (censo_setor is null and censo_metodo is null and latitude is null and longitude is null)
    or (censo_setor is not null and censo_metodo is not null and latitude is not null and longitude is not null)
  );

comment on column public.m2_predios.censo_setor is 'Épico 8.22 / regra 11.26: setor censitário do prédio (Censo 2022), achado pelo CNEFE.';
comment on column public.m2_predios.censo_metodo is 'Épico 8.22 / regra 11.26: como o setor foi achado (endereco, numero_vizinho, logradouro ou cep).';

-- Índice da chave estrangeira (advisor: chave estrangeira sem índice).
create index m2_predios_censo_setor on public.m2_predios (censo_setor);

-- -----------------------------------------------------------------------------
-- m2_ligar_predios_censo(linhas) (regra 11.26; épico 8.22)
-- O que faz: grava, num lote, o setor, o método e as coordenadas de cada prédio; linha com setor nulo
--   desfaz a ligação (a carga é idempotente e regrava todos os prédios).
-- Recebe: jsonb com [{ id, censo_setor, censo_metodo, latitude, longitude }], em lotes menores que 1.000.
-- Devolve: quantos prédios foram atualizados.
-- SECURITY INVOKER: só o service role (comando censo) executa.
-- -----------------------------------------------------------------------------
create function public.m2_ligar_predios_censo(linhas jsonb)
returns integer
language sql
security invoker
set search_path = ''
as $$
  with alterados as (
    update public.m2_predios p
       set censo_setor = x.censo_setor, censo_metodo = x.censo_metodo, latitude = x.latitude, longitude = x.longitude
      from jsonb_to_recordset(linhas) as x(id uuid, censo_setor char(15), censo_metodo public.m2_censo_metodo, latitude numeric, longitude numeric)
     where p.id = x.id
    returning 1
  )
  select count(*)::integer from alterados;
$$;

-- -----------------------------------------------------------------------------
-- m2_entorno_predio(p_predio_id, p_raio_m) (regra 11.26, passos 3 a 6; épico 8.22)
-- O que faz: soma os agregados dos setores cujo centro fica a até p_raio_m metros do prédio (caixa de
--   latitude e longitude pelo índice, depois distância haversine) e os da cidade inteira, para comparar.
--   Os valores protegidos por sigilo (nulos) saem da soma; cada denominador só conta os setores que têm
--   o numerador (ocupados_com_tipo, moradores_com_idade, moradores_com_domicilio).
-- Recebe: o prédio e o raio em metros (CENSO_RAIO_ENTORNO_M em regras.ts).
-- Devolve: duas linhas, area = 'entorno' e area = 'cidade'; nenhuma se o prédio não tem coordenadas.
-- SECURITY INVOKER: respeita o RLS de quem chama (service role no MCP).
-- -----------------------------------------------------------------------------
create function public.m2_entorno_predio(p_predio_id uuid, p_raio_m integer)
returns table (
  area                    text,
  setores                 integer,
  moradores               bigint,
  domicilios              bigint,
  domicilios_ocupados     bigint,
  moradores_com_domicilio bigint,
  apartamentos            bigint,
  ocupados_com_tipo       bigint,
  moradores_ate_14        bigint,
  moradores_60_mais       bigint,
  moradores_com_idade     bigint
)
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
  -- Graus por metro: 1 grau de latitude ≈ 111.320 m (constante geográfica, não regra).
  caixa as (
    select lat, lon,
           p_raio_m / 111320.0 as dlat,
           p_raio_m / (111320.0 * cos(radians(lat))) as dlon
      from predio
  ),
  vizinhos as (
    select s.*
      from public.m2_censo_setores s, caixa c
     where s.latitude between c.lat - c.dlat and c.lat + c.dlat
       and s.longitude between c.lon - c.dlon and c.lon + c.dlon
       -- Haversine com o raio médio da Terra (6.371.000 m, constante geográfica).
       and 2 * 6371000 * asin(sqrt(
             power(sin(radians(s.latitude::float8 - c.lat) / 2), 2)
             + cos(radians(c.lat)) * cos(radians(s.latitude::float8)) * power(sin(radians(s.longitude::float8 - c.lon) / 2), 2)
           )) <= p_raio_m
  ),
  base as (
    select 'entorno'::text as area, v.* from vizinhos v
    union all
    select 'cidade'::text, s.* from public.m2_censo_setores s where exists (select 1 from predio)
  )
  select b.area,
         count(*)::integer,
         coalesce(sum(b.moradores), 0),
         coalesce(sum(b.domicilios), 0),
         coalesce(sum(b.domicilios_ocupados), 0),
         coalesce(sum(b.moradores) filter (where b.domicilios_ocupados is not null), 0),
         coalesce(sum(b.apartamentos) filter (where b.domicilios_ocupados is not null), 0),
         coalesce(sum(b.domicilios_ocupados) filter (where b.apartamentos is not null), 0),
         coalesce(sum(b.moradores_ate_14) filter (where b.moradores_60_mais is not null and b.moradores is not null), 0),
         coalesce(sum(b.moradores_60_mais) filter (where b.moradores_ate_14 is not null and b.moradores is not null), 0),
         coalesce(sum(b.moradores) filter (where b.moradores_ate_14 is not null and b.moradores_60_mais is not null), 0)
    from base b
   group by b.area
   order by b.area desc;
$$;

revoke all on function public.m2_ligar_predios_censo(jsonb) from public, anon, authenticated;
revoke all on function public.m2_entorno_predio(uuid, integer) from public, anon, authenticated;
grant execute on function public.m2_ligar_predios_censo(jsonb) to service_role;
grant execute on function public.m2_entorno_predio(uuid, integer) to service_role;
