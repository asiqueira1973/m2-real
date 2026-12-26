-- =============================================================================
-- Fechou por Quanto — nome, autoria e ano conferidos e tombamento do prédio (regras 11.32 e 11.33; épico 8.35).
-- 1. m2_predios_conferidos: nome, autoria e anos da obra de prédios conhecidos, com a fonte (livros). Na
--    ficha, na história e no relatório, valem no lugar do nome dos anúncios e do ano do IPTU (11.32). Os
--    comparáveis continuam com o ano do IPTU.
-- 2. m2_tombamentos_predio: os registros da camada de bens tombados do GeoSampa que casam com o prédio por
--    setor, quadra e condomínio (`npm run ingestao -- tombamento <arquivo>`). Usa a troca de carga ativa do
--    8.23 (m2_cargas_vizinhanca), com a fonte nova 'tombamento'. Sem registro, a resposta não diz nada (11.33).
-- =============================================================================

alter type public.m2_fonte_vizinhanca add value if not exists 'tombamento';

-- -----------------------------------------------------------------------------
-- Prédios conferidos (11.32). Escrita só por migration de dados (ou service role); leitura do admin.
-- -----------------------------------------------------------------------------
create table public.m2_predios_conferidos (
  predio_id      uuid primary key references public.m2_predios (id) on delete cascade,
  nome           text not null check (btrim(nome) <> ''),
  -- Quem fez o projeto, em texto livre ("Álvaro Vital Brazil e Adhemar Marinho"). A resposta diz "projeto de",
  -- nunca "arquiteto": nem todo autor era arquiteto formado (pedido do usuário, 26/12/2026).
  autoria        text not null check (btrim(autoria) <> ''),
  ano_inicio     integer not null check (ano_inicio between 1800 and 2100),
  ano_fim        integer check (ano_fim between 1800 and 2100 and ano_fim >= ano_inicio),  -- nulo: obra de um ano só
  fonte          text not null check (btrim(fonte) <> ''),
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now()
);

comment on table public.m2_predios_conferidos is
  'Nome, autoria e anos da obra conferidos em fonte citada; valem no lugar do nome dos anúncios e do ano do IPTU na ficha, na história e no relatório (regra 11.32; épico 8.35).';

create trigger m2_predios_conferidos_atualizado_em before update on public.m2_predios_conferidos
  for each row execute function public.m2_atualizar_atualizado_em();

alter table public.m2_predios_conferidos enable row level security;
revoke all on public.m2_predios_conferidos from anon, authenticated;
grant select on public.m2_predios_conferidos to authenticated;
create policy m2_predios_conferidos_leitura_admin on public.m2_predios_conferidos
  for select to authenticated using ((select public.m2_eh_admin()));

-- -----------------------------------------------------------------------------
-- Tombamento por prédio (11.33): uma linha por registro da camada que casou com o prédio, na carga.
-- -----------------------------------------------------------------------------
create table public.m2_tombamentos_predio (
  carga                 uuid not null,
  predio_id             uuid not null references public.m2_predios (id) on delete cascade,
  identificador         integer not null,   -- cd_identificador da camada do GeoSampa
  situacao              text not null check (situacao in ('TOMBADO', 'APT', 'APT / ESTUDO')),
  conpresp_resolucao    text,               -- municipal
  conpresp_ano          integer check (conpresp_ano between 1900 and 2100),
  condephaat_resolucao  text,               -- estadual
  condephaat_ano        integer check (condephaat_ano between 1900 and 2100),
  iphan_resolucao       text,               -- federal
  iphan_ano             integer check (iphan_ano between 1900 and 2100),
  link                  text,               -- resolução ou publicação no Diário Oficial
  criado_em             timestamptz not null default now(),
  primary key (carga, predio_id, identificador)
);

comment on table public.m2_tombamentos_predio is
  'Registros da camada de bens tombados do GeoSampa que casam com o prédio por setor, quadra e condomínio (regra 11.33; épico 8.35).';

-- A pk começa pela carga; este índice serve à leitura por prédio e à cascata de m2_predios.
create index m2_tombamentos_predio_predio on public.m2_tombamentos_predio (predio_id);

alter table public.m2_tombamentos_predio enable row level security;
revoke all on public.m2_tombamentos_predio from anon, authenticated;
grant select on public.m2_tombamentos_predio to authenticated;
create policy m2_tombamentos_predio_leitura_admin on public.m2_tombamentos_predio
  for select to authenticated using ((select public.m2_eh_admin()));

-- -----------------------------------------------------------------------------
-- m2_ativar_carga_vizinhanca(p_fonte, p_carga, p_referencia, p_registros) (regras 11.27, 11.28 e 11.33)
-- O que faz: depois de gravadas todas as linhas da carga nova, torna-a a carga ativa da fonte, numa só
--   instrução (a consulta passa da carga velha para a nova sem ver a nova pela metade).
-- Recebe: a fonte, o id da carga nova, a referência citada na resposta e, opcional, quantos registros da
--   fonte a carga usou (ocorrências: boletins; tombamento: registros da camada).
-- Devolve: quantas linhas a carga nova tem. Lança erro se a carga não tiver nenhuma linha.
-- SECURITY INVOKER: só o service role executa. Mesma assinatura do 8.24, com a fonte 'tombamento' (8.35).
-- -----------------------------------------------------------------------------
create or replace function public.m2_ativar_carga_vizinhanca(p_fonte public.m2_fonte_vizinhanca, p_carga uuid, p_referencia text, p_registros integer default null)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_linhas integer;
begin
  -- Comparação pelo texto: o valor 'tombamento' nasce nesta migration (11.33).
  if p_fonte::text = 'escolas' then
    select count(*) into v_linhas from public.m2_escolas where carga = p_carga;
  elsif p_fonte::text = 'comercios' then
    select count(*) into v_linhas from public.m2_comercios where carga = p_carga;
  elsif p_fonte::text = 'ocorrencias' then
    select count(*) into v_linhas from public.m2_ocorrencias_predio where carga = p_carga;
  elsif p_fonte::text = 'tombamento' then
    select count(*) into v_linhas from public.m2_tombamentos_predio where carga = p_carga;
  else
    raise exception 'Fonte % sem tabela de carga.', p_fonte;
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
-- m2_apagar_cargas_inativas(p_fonte, p_limite) (regras 11.27, 11.28 e 11.33)
-- O que faz: apaga até p_limite linhas que não são da carga ativa (a carga anterior, ou uma carga que
--   falhou no meio). Sem carga ativa, não apaga nada: a carga em andamento pode estar gravando.
-- Recebe: a fonte e o tamanho do lote (abaixo do limite de 8 s do PostgREST).
-- Devolve: quantas linhas apagou; o comando repete até devolver 0.
-- SECURITY INVOKER: só o service role executa. Mesma assinatura do 8.23, com a fonte 'tombamento' (8.35).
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
  elsif p_fonte::text = 'ocorrencias' then
    with alvo as (select carga, predio_id from public.m2_ocorrencias_predio where carga <> v_ativa limit p_limite)
    delete from public.m2_ocorrencias_predio o using alvo where o.carga = alvo.carga and o.predio_id = alvo.predio_id;
  elsif p_fonte::text = 'tombamento' then
    with alvo as (select carga, predio_id, identificador from public.m2_tombamentos_predio where carga <> v_ativa limit p_limite)
    delete from public.m2_tombamentos_predio t using alvo
     where t.carga = alvo.carga and t.predio_id = alvo.predio_id and t.identificador = alvo.identificador;
  else
    raise exception 'Fonte % sem tabela de carga.', p_fonte;
  end if;
  get diagnostics v_apagadas = row_count;
  return v_apagadas;
end;
$$;
