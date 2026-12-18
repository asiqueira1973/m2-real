-- =============================================================================
-- Fechou por Quanto — nome do comércio perto do prédio (regra 11.27, passo 4; épico 8.25).
-- Decisão do usuário (18/12/2026): mostrar o nome dos mercados, padarias etc. mais próximos, sem o de MEI
-- e de firma de uma pessoa só, e reduzir o raio do comércio de 500 m para 300 m (o raio fica em regras.ts
-- e chega por parâmetro). m2_comercios ganha o nome fantasia, gravado só quando a natureza jurídica da
-- empresa (arquivo Empresas da Receita) não é de pessoa: empresário individual (2135, inclui todo MEI) e
-- EIRELI (2305) ficam sem nome. CNPJ e razão social continuam fora do banco (princípio 4).
-- =============================================================================

alter table public.m2_comercios add column nome text check (nome is null or btrim(nome) <> '');

comment on column public.m2_comercios.nome is
  'Nome fantasia da Receita; nulo se vazio ou se a firma é de uma pessoa só (MEI, empresário individual, EIRELI). Regra 11.27, passo 4; épico 8.25.';

comment on table public.m2_comercios is
  'Estabelecimentos ativos do CNPJ (Receita) em cinco grupos: grupo, posição e nome fantasia de empresa que não é de uma pessoa só; sem CNPJ nem razão social (regra 11.27; épicos 8.23 e 8.25).';

-- -----------------------------------------------------------------------------
-- m2_vizinhanca_predio(p_predio_id, p_raio_escolas_m, p_raio_comercio_m, p_escolas_listadas,
--   p_comercios_listados) (regra 11.27, passos 2 a 4; épicos 8.23 e 8.25)
-- O que faz: escolas da carga ativa a até p_raio_escolas_m do prédio (total, públicas, particulares e as
--   p_escolas_listadas mais próximas, com distância) e o comércio da carga ativa a até p_raio_comercio_m,
--   contado por grupo; 8.25: por grupo, os p_comercios_listados mais próximos que têm nome, com a
--   distância. Caixa de latitude e longitude pelo índice, depois haversine (como a 11.26).
-- Recebe: o prédio, os dois raios em metros, quantas escolas listar e quantos estabelecimentos com nome
--   listar por grupo (regras.ts). O último tem padrão 0, para a chamada antiga, de 4 argumentos, continuar
--   valendo até o servidor novo entrar no ar.
-- Devolve: jsonb { escolas_referencia, escolas_total, escolas_publicas, escolas_particulares, escolas[],
--   comercio_referencia, comercio{grupo: n}, comercio_proximos{grupo: [{nome, distancia_m}]} }; referência
--   nula = fonte ainda sem carga. Nulo se o prédio não tem coordenadas.
-- SECURITY INVOKER: respeita o RLS de quem chama (service role no MCP).
-- -----------------------------------------------------------------------------
drop function public.m2_vizinhanca_predio(uuid, integer, integer, integer);

create function public.m2_vizinhanca_predio(p_predio_id uuid, p_raio_escolas_m integer, p_raio_comercio_m integer, p_escolas_listadas integer, p_comercios_listados integer default 0)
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
    select c.grupo, c.nome,
           round(2 * 6371000 * asin(sqrt(
             power(sin(radians(c.latitude::float8 - pr.lat) / 2), 2)
             + cos(radians(pr.lat)) * cos(radians(c.latitude::float8)) * power(sin(radians(c.longitude::float8 - pr.lon) / 2), 2)
           )))::integer as distancia_m
      from public.m2_comercios c, predio pr, ativa a
     where c.carga = a.comercios
       and c.latitude between pr.lat - p_raio_comercio_m / 111320.0 and pr.lat + p_raio_comercio_m / 111320.0
       and c.longitude between pr.lon - p_raio_comercio_m / (111320.0 * cos(radians(pr.lat))) and pr.lon + p_raio_comercio_m / (111320.0 * cos(radians(pr.lat)))
  ),
  comercios_raio as (
    select * from comercios where distancia_m <= p_raio_comercio_m
  ),
  -- 8.25: os mais próximos com nome, por grupo (empate: o nome, para a ordem ser estável).
  proximos as (
    select grupo, nome, distancia_m,
           row_number() over (partition by grupo order by distancia_m, nome) as ordem
      from comercios_raio
     where nome is not null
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
    'comercio', coalesce((select jsonb_object_agg(grupo, n) from (select grupo, count(*) as n from comercios_raio group by grupo) g), '{}'::jsonb),
    'comercio_proximos', coalesce((
      select jsonb_object_agg(grupo, itens)
        from (
          select grupo, jsonb_agg(jsonb_build_object('nome', nome, 'distancia_m', distancia_m) order by ordem) as itens
            from proximos
           where ordem <= p_comercios_listados
           group by grupo
        ) g
    ), '{}'::jsonb)
  ) end;
$$;

revoke all on function public.m2_vizinhanca_predio(uuid, integer, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.m2_vizinhanca_predio(uuid, integer, integer, integer, integer) to service_role;
