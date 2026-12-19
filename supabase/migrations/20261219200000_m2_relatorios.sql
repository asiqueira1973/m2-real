-- Fechou por Quanto — relatório do imóvel para o cliente (épico 8.26; regra 11.29).
-- Decisão do usuário (19/12/2026): o corretor gera, pelo assistente, um relatório com a marca dele (nome,
-- CRECI e telefone) e números com fonte, aberto num link público. Teaser do Premium: 3 relatórios por mês no
-- Básico, 30 no Pro; a conta Admin não tem cota. O CRECI não é conferido ("vamos acreditar").
-- Tudo só pelo servidor (service role): RLS ligado sem política, como m2_clientes.

-- -----------------------------------------------------------------------------
-- Perfil do corretor na conta de cliente (8.26). Dados dados pelo próprio usuário, no formulário.
-- -----------------------------------------------------------------------------
alter table public.m2_clientes
  add column nome text check (nome is null or char_length(btrim(nome)) between 3 and 80),
  add column creci text check (creci is null or creci ~ '^[0-9]{1,7}(-[FJ])?$'),
  add column creci_uf text check (creci_uf is null or creci_uf ~ '^[A-Z]{2}$'),
  add column telefone text check (telefone is null or telefone ~ '^[0-9]{10,11}$'),
  add column quer_premium_em timestamptz;

comment on column public.m2_clientes.nome is 'Nome do corretor, como aparece no relatório (8.26).';
comment on column public.m2_clientes.creci is 'Número do CRECI informado pelo corretor, sem conferência (8.26); ex.: 123456-F.';
comment on column public.m2_clientes.creci_uf is 'UF do CRECI (8.26).';
comment on column public.m2_clientes.telefone is 'Telefone do corretor só com dígitos, DDD incluído (8.26).';
comment on column public.m2_clientes.quer_premium_em is 'Quando entrou na lista de espera do Premium (8.26); nulo se não quer aviso.';

-- -----------------------------------------------------------------------------
-- Se o assistente do token mostra formulário (MCP Apps, 8.26). Lido no initialize, que o servidor
-- stateless não guarda; vale para as chamadas seguintes do mesmo token. Nulo: ainda não se sabe.
-- -----------------------------------------------------------------------------
alter table public.m2_tokens_mcp
  add column ui_cliente text check (ui_cliente is null or ui_cliente in ('sim', 'nao'));

comment on column public.m2_tokens_mcp.ui_cliente is 'Se o assistente deste token mostra formulário (MCP Apps): sim, nao ou nulo (8.26).';

-- -----------------------------------------------------------------------------
-- Relatórios (8.26; regra 11.29). A foto (dados) é gravada na geração e não muda depois.
-- -----------------------------------------------------------------------------
create type public.m2_publico_relatorio as enum ('comprador', 'proprietario');

create table public.m2_relatorios (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique check (codigo ~ '^[A-Za-z0-9_-]{22}$'),
  cliente_id uuid not null references public.m2_clientes (id),
  predio_id uuid not null references public.m2_predios (id),
  planta_id uuid references public.m2_plantas (id),
  unidade text check (unidade is null or char_length(btrim(unidade)) between 1 and 20),
  publico public.m2_publico_relatorio not null,
  preco_pedido numeric(14, 2) check (preco_pedido is null or preco_pedido > 0),
  preparado_para text check (preparado_para is null or char_length(btrim(preparado_para)) between 1 and 40),
  corretor jsonb not null,
  dados jsonb not null,
  versao smallint not null default 1,
  criado_em timestamptz not null default now(),
  apagado_em timestamptz
);
create index m2_relatorios_cliente_criado_idx on public.m2_relatorios (cliente_id, criado_em desc);
create index m2_relatorios_predio_idx on public.m2_relatorios (predio_id);
create index m2_relatorios_planta_idx on public.m2_relatorios (planta_id);

alter table public.m2_relatorios enable row level security;
revoke all on public.m2_relatorios from anon, authenticated;

comment on table public.m2_relatorios is
  'Relatórios do imóvel gerados pelo corretor (8.26; regra 11.29): a foto dos números na geração, aberta por /r/<codigo>. Só o servidor lê e grava.';

-- -----------------------------------------------------------------------------
-- m2_salva_corretor(...) (8.26)
-- O que faz: grava o perfil do corretor (nome, CRECI, UF, telefone) e a lista de espera do Premium.
-- Recebe: a conta, os campos já validados no servidor e se quer aviso do Premium. Devolve: nada.
-- -----------------------------------------------------------------------------
create function public.m2_salva_corretor(p_cliente_id uuid, p_nome text, p_creci text, p_creci_uf text, p_telefone text, p_quer_premium boolean)
returns void language sql security invoker set search_path = '' as $$
  update public.m2_clientes
     set nome = p_nome, creci = p_creci, creci_uf = p_creci_uf, telefone = p_telefone,
         quer_premium_em = case when p_quer_premium then coalesce(quer_premium_em, now()) else null end,
         atualizado_em = now()
   where id = p_cliente_id;
$$;

revoke all on function public.m2_salva_corretor(uuid, text, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.m2_salva_corretor(uuid, text, text, text, text, boolean) to service_role;

-- -----------------------------------------------------------------------------
-- m2_cota_relatorio(p_cliente_id, p_limite_basico, p_limite_pro) (regra 11.29)
-- O que faz: quantos relatórios a conta gerou no mês corrente (horário de São Paulo, apagados contam) e o
-- limite da categoria. Recebe: a conta e os limites (regras.ts). Devolve: usados e limite (nulo = Admin).
-- -----------------------------------------------------------------------------
create function public.m2_cota_relatorio(p_cliente_id uuid, p_limite_basico integer, p_limite_pro integer)
returns table (usados integer, limite integer)
language sql stable security invoker set search_path = '' as $$
  select (select count(*)::integer from public.m2_relatorios r
           where r.cliente_id = c.id
             and r.criado_em >= date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'),
         case c.categoria when 'basico' then p_limite_basico when 'pro' then p_limite_pro else null end
    from public.m2_clientes c
   where c.id = p_cliente_id;
$$;

revoke all on function public.m2_cota_relatorio(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.m2_cota_relatorio(uuid, integer, integer) to service_role;

-- -----------------------------------------------------------------------------
-- m2_cria_relatorio(...) (regra 11.29)
-- O que faz: confere a cota do mês e grava o relatório, numa transação só: a linha da conta fica travada
-- até o fim, para duas gerações ao mesmo tempo não passarem juntas do limite.
-- Recebe: a conta, o código, o imóvel, o público, o preço pedido, o "preparado para", a foto do corretor e
-- dos números e os limites (regras.ts). Devolve: permitido, usados (contando este, se gravou) e limite.
-- -----------------------------------------------------------------------------
create function public.m2_cria_relatorio(
  p_cliente_id uuid, p_codigo text, p_predio_id uuid, p_planta_id uuid, p_unidade text,
  p_publico public.m2_publico_relatorio, p_preco_pedido numeric, p_preparado_para text,
  p_corretor jsonb, p_dados jsonb, p_limite_basico integer, p_limite_pro integer)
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
  select q.usados, q.limite into v_usados, v_limite from public.m2_cota_relatorio(p_cliente_id, p_limite_basico, p_limite_pro) q;
  if v_limite is not null and v_usados >= v_limite then
    return query select false, v_usados, v_limite;
    return;
  end if;
  insert into public.m2_relatorios (codigo, cliente_id, predio_id, planta_id, unidade, publico, preco_pedido, preparado_para, corretor, dados)
  values (p_codigo, p_cliente_id, p_predio_id, p_planta_id, p_unidade, p_publico, p_preco_pedido, p_preparado_para, p_corretor, p_dados);
  return query select true, v_usados + 1, v_limite;
end;
$$;

revoke all on function public.m2_cria_relatorio(uuid, text, uuid, uuid, text, public.m2_publico_relatorio, numeric, text, jsonb, jsonb, integer, integer) from public, anon, authenticated;
grant execute on function public.m2_cria_relatorio(uuid, text, uuid, uuid, text, public.m2_publico_relatorio, numeric, text, jsonb, jsonb, integer, integer) to service_role;

-- -----------------------------------------------------------------------------
-- m2_relatorio_por_codigo(p_codigo) (8.26; página /r/<codigo>)
-- O que faz: o relatório não apagado com esse código. Recebe: o código. Devolve: zero ou uma linha.
-- -----------------------------------------------------------------------------
create function public.m2_relatorio_por_codigo(p_codigo text)
returns table (codigo text, publico public.m2_publico_relatorio, unidade text, preco_pedido numeric, preparado_para text,
               corretor jsonb, dados jsonb, versao smallint, criado_em timestamptz)
language sql stable security invoker set search_path = '' as $$
  select r.codigo, r.publico, r.unidade, r.preco_pedido, r.preparado_para, r.corretor, r.dados, r.versao, r.criado_em
    from public.m2_relatorios r
   where r.codigo = p_codigo and r.apagado_em is null;
$$;

revoke all on function public.m2_relatorio_por_codigo(text) from public, anon, authenticated;
grant execute on function public.m2_relatorio_por_codigo(text) to service_role;

-- -----------------------------------------------------------------------------
-- m2_relatorios_do_cliente(p_cliente_id, p_limite) (8.26; ferramenta meus_relatorios)
-- O que faz: os relatórios não apagados da conta, do mais novo ao mais velho, com o endereço da foto.
-- Recebe: a conta e quantos devolver. Devolve: código, endereço, público, "preparado para" e data.
-- -----------------------------------------------------------------------------
create function public.m2_relatorios_do_cliente(p_cliente_id uuid, p_limite integer)
returns table (codigo text, endereco text, publico public.m2_publico_relatorio, preparado_para text, criado_em timestamptz)
language sql stable security invoker set search_path = '' as $$
  select r.codigo, r.dados #>> '{imovel,endereco}', r.publico, r.preparado_para, r.criado_em
    from public.m2_relatorios r
   where r.cliente_id = p_cliente_id and r.apagado_em is null
   order by r.criado_em desc
   limit p_limite;
$$;

revoke all on function public.m2_relatorios_do_cliente(uuid, integer) from public, anon, authenticated;
grant execute on function public.m2_relatorios_do_cliente(uuid, integer) to service_role;

-- -----------------------------------------------------------------------------
-- m2_apaga_relatorio(p_cliente_id, p_codigo) (8.26)
-- O que faz: apaga o relatório da própria conta (o link deixa de abrir); a cota do mês não volta.
-- Recebe: a conta e o código. Devolve: verdadeiro se apagou; falso se não é da conta ou já estava apagado.
-- -----------------------------------------------------------------------------
create function public.m2_apaga_relatorio(p_cliente_id uuid, p_codigo text)
returns boolean language sql security invoker set search_path = '' as $$
  with apagado as (
    update public.m2_relatorios set apagado_em = now()
     where codigo = p_codigo and cliente_id = p_cliente_id and apagado_em is null
    returning 1
  )
  select exists (select 1 from apagado);
$$;

revoke all on function public.m2_apaga_relatorio(uuid, text) from public, anon, authenticated;
grant execute on function public.m2_apaga_relatorio(uuid, text) to service_role;
