-- Fechou por Quanto — cota e busca de rua da calculadora de venda (épico 8.38; regra 11.34).
-- Decisão do usuário (02/01/2027): "x consultas grátis por mês e y no premium, sempre com limite pra evitar
-- abuso de agentes". Guarda só a conta e a hora de cada cálculo: nada do imóvel nem do preço (princípio 4).
-- Tudo só pelo servidor (service role): RLS ligado sem política, como m2_relatorios.
create table public.m2_calculos (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.m2_clientes (id),
  criado_em timestamptz not null default now()
);
create index m2_calculos_cliente_criado_idx on public.m2_calculos (cliente_id, criado_em desc);

alter table public.m2_calculos enable row level security;
revoke all on public.m2_calculos from anon, authenticated;

comment on table public.m2_calculos is
  'Cálculos da calculadora de venda (8.38; regra 11.34), só para a cota do mês: a conta e a hora. Só o servidor lê e grava.';

-- -----------------------------------------------------------------------------
-- m2_cota_calculo(p_cliente_id, p_limite_basico, p_limite_pro) (regra 11.34)
-- O que faz: quantos cálculos a conta fez no mês corrente (horário de São Paulo) e o limite da categoria
-- efetiva. Recebe: a conta e os limites (regras.ts). Devolve: usados e limite (nulo = Admin).
-- -----------------------------------------------------------------------------
create function public.m2_cota_calculo(p_cliente_id uuid, p_limite_basico integer, p_limite_pro integer)
returns table (usados integer, limite integer)
language sql stable security invoker set search_path = '' as $$
  select (select count(*)::integer from public.m2_calculos k
           where k.cliente_id = c.id
             and k.criado_em >= date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'),
         case public.m2_categoria_efetiva(c.id) when 'basico' then p_limite_basico when 'pro' then p_limite_pro else null end
    from public.m2_clientes c
   where c.id = p_cliente_id;
$$;

revoke all on function public.m2_cota_calculo(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.m2_cota_calculo(uuid, integer, integer) to service_role;

-- -----------------------------------------------------------------------------
-- m2_registra_calculo(p_cliente_id, p_limite_basico, p_limite_pro) (regra 11.34)
-- O que faz: confere a cota do mês e registra o cálculo, numa transação só: a linha da conta fica travada até
-- o fim, para chamadas ao mesmo tempo não passarem juntas do limite.
-- Recebe: a conta e os limites (regras.ts). Devolve: permitido, usados (contando este, se registrou) e limite.
-- -----------------------------------------------------------------------------
create function public.m2_registra_calculo(p_cliente_id uuid, p_limite_basico integer, p_limite_pro integer)
returns table (permitido boolean, usados integer, limite integer)
language plpgsql security invoker set search_path = '' as $$
declare
  v_usados integer;
  v_limite integer;
begin
  perform 1 from public.m2_clientes where id = p_cliente_id for update;
  if not found then
    raise exception 'conta_inexistente';
  end if;
  select q.usados, q.limite into v_usados, v_limite from public.m2_cota_calculo(p_cliente_id, p_limite_basico, p_limite_pro) q;
  if v_limite is not null and v_usados >= v_limite then
    return query select false, v_usados, v_limite;
    return;
  end if;
  insert into public.m2_calculos (cliente_id) values (p_cliente_id);
  return query select true, v_usados + 1, v_limite;
end;
$$;

revoke all on function public.m2_registra_calculo(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.m2_registra_calculo(uuid, integer, integer) to service_role;

-- -----------------------------------------------------------------------------
-- m2_buscar_rua(p_texto, p_bairro_slug, p_limiar, p_limite) (regra 11.34)
-- O que faz: acha ruas com prédios na base pelo nome digitado (sem acento, com ou sem "Rua", ignorando número, CEP
-- e complemento). A mesma rua em dois bairros sai em duas linhas. Com nome igual, só os iguais; senão, os parecidos.
-- Recebe: o texto, o bairro (opcional), a semelhança mínima e quantas devolver. Devolve: rua, bairro, prédios e semelhança.
-- -----------------------------------------------------------------------------
create function public.m2_buscar_rua(p_texto text, p_bairro_slug text default null, p_limiar real default 0.4, p_limite integer default 5)
returns table (logradouro text, bairro text, bairro_slug text, predios integer, similaridade real)
language sql stable security invoker set search_path = '' as $$
  with partes as (
    select btrim(regexp_replace(regexp_replace(
             public.m2_normalizar_endereco(regexp_replace(p_texto, '\d{5}-?\d{3}', ' ', 'g')),
             '\m(APTO|APT|AP|APARTAMENTO|BLOCO|BL|CONJUNTO|CONJ|CJ|SALA|UNIDADE|UNID)\M.*$', ''), '\s+\d+\s*$', '')) as rua
  ),
  ruas as (
    select p.logradouro, b.nome as bairro, b.slug as bairro_slug, count(*)::integer as predios,
           greatest(extensions.similarity(p.logradouro, pt.rua), extensions.strict_word_similarity(pt.rua, p.logradouro)) as sim
      from public.m2_predios p
      join public.m2_bairros b on b.id = p.bairro_id
      cross join partes pt
     where pt.rua <> '' and (p_bairro_slug is null or b.slug = p_bairro_slug)
     group by p.logradouro, b.nome, b.slug, pt.rua
  )
  select r.logradouro, r.bairro, r.bairro_slug, r.predios, r.sim::real
    from ruas r
   where r.sim >= p_limiar and (r.sim = 1 or not exists (select 1 from ruas x where x.sim = 1))
   order by r.sim desc, r.predios desc, r.logradouro, r.bairro
   limit p_limite;
$$;

revoke all on function public.m2_buscar_rua(text, text, real, integer) from public, anon, authenticated;
grant execute on function public.m2_buscar_rua(text, text, real, integer) to service_role;
