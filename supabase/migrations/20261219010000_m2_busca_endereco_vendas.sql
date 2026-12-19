-- =============================================================================
-- Fechou por Quanto — busca de endereço também pelo endereço das vendas (regra 11.5; correção de 19/12/2026).
-- Caso que o usuário achou: o Conjunto Nacional está no IPTU como RUA AUGUSTA, 1819, mas as vendas do
-- ITBI vêm declaradas como AV PAULISTA, 2073, e a busca respondia "fora da cobertura". Na produção, 140 dos
-- 8.256 prédios (978 de 111.703 guias) têm vendas declaradas por outra rua: esquinas e prédios com mais de
-- uma entrada. Decisão do usuário (19/12/2026): vale o endereço que aparece em pelo menos 2 vendas ligadas
-- ao prédio (BUSCA_ENDERECO_VENDAS_MIN_GUIAS em regras.ts), para um erro de digitação não virar endereço.
-- =============================================================================

-- Achar as guias pelo número (o filtro mais seletivo) antes de comparar o logradouro.
create index m2_transacoes_numero_predio_idx on public.m2_transacoes (numero, predio_id)
  where predio_id is not null and numero is not null;

-- A assinatura muda (parâmetro e coluna novos): a versão anterior sai. Quem chama só com o texto
-- (MCP, anúncios, editais, vigia) continua funcionando pelos padrões.
drop function public.m2_buscar_predio_por_endereco(text, real, integer);

-- -----------------------------------------------------------------------------
-- m2_buscar_predio_por_endereco(texto, limiar_similaridade, limite, minimo_guias_endereco) (7.4; regra 11.5)
-- O que faz: normaliza o texto (11.5), separa logradouro e número e devolve os prédios cujo logradouro do
--   IPTU tem similaridade trigram >= limiar e o número bate (o do prédio ou um dos números do imóvel);
--   com número, também os prédios cujas vendas do ITBI foram declaradas nesse logradouro e número em pelo
--   menos minimo_guias_endereco guias. Sem número, só o endereço do IPTU conta.
-- Recebe: o endereço livre, o limiar de similaridade, o máximo de prédios e o mínimo de guias.
-- Devolve: prédio, endereço do IPTU, bairro, ano, apartamentos, similaridade e endereco_vendas (o
--   endereço das vendas que bateu; nulo quando bateu o do IPTU). Achados pelo IPTU vêm primeiro; cada
--   prédio aparece uma vez.
-- SECURITY INVOKER: respeita o RLS de quem chama (service role no MCP; admin no painel).
-- -----------------------------------------------------------------------------
create function public.m2_buscar_predio_por_endereco(
  texto text,
  limiar_similaridade real default 0.4,
  limite integer default 5,
  minimo_guias_endereco integer default 2
)
returns table (
  predio_id       uuid,
  logradouro      text,
  numero          integer,
  endereco        text,
  bairro          text,
  bairro_slug     text,
  ano_construcao  smallint,
  total_unidades  integer,
  similaridade    real,
  endereco_vendas text
)
language sql
stable
set search_path = ''
as $$
  with entrada as (
    select
      public.m2_normalizar_endereco(split_part(texto, ',', 1)) as antes_da_virgula,
      public.m2_normalizar_endereco(nullif(substr(texto, strpos(texto, ',') + 1), texto)) as depois_da_virgula,
      public.m2_normalizar_endereco(texto) as tudo,
      strpos(texto, ',') > 0 as tem_virgula
  ),
  partes as (
    select
      case
        when e.tem_virgula then (regexp_match(coalesce(e.depois_da_virgula, ''), '(\d+)'))[1]::integer
        else (regexp_match(e.tudo, '(\d+)\D*$'))[1]::integer
      end as numero,
      case
        when e.tem_virgula then e.antes_da_virgula
        else btrim(regexp_replace(e.tudo, '\s*\d+\D*$', ''))
      end as logradouro
    from entrada e
  ),
  pelo_iptu as (
    select p.id, extensions.similarity(p.logradouro, pt.logradouro) as sim, null::text as endereco_vendas
      from public.m2_predios p
      cross join partes pt
     where (pt.numero is null or p.numero = pt.numero or pt.numero = any (p.numeros_imovel))
       and extensions.similarity(p.logradouro, pt.logradouro) >= limiar_similaridade
  ),
  -- Regra 11.5 (19/12/2026): endereço das vendas do ITBI, só com número e com o mínimo de guias.
  pelas_vendas as (
    select t.predio_id as id,
           extensions.similarity(public.m2_normalizar_endereco(t.logradouro), pt.logradouro) as sim,
           public.m2_normalizar_endereco(t.logradouro) || ', ' || t.numero::text as endereco_vendas
      from public.m2_transacoes t
      cross join partes pt
     where pt.numero is not null
       and t.numero = pt.numero
       and t.predio_id is not null
       and extensions.similarity(public.m2_normalizar_endereco(t.logradouro), pt.logradouro) >= limiar_similaridade
     group by t.predio_id, public.m2_normalizar_endereco(t.logradouro), t.numero, pt.logradouro
    having count(*) >= minimo_guias_endereco
  ),
  -- Um prédio por linha: o achado pelo IPTU ganha; entre endereços das vendas, o mais parecido.
  achados as (
    select distinct on (id) id, sim, endereco_vendas
      from (select * from pelo_iptu union all select * from pelas_vendas) x
     order by id, (endereco_vendas is null) desc, sim desc
  )
  select
    p.id,
    p.logradouro,
    p.numero,
    p.logradouro || coalesce(', ' || p.numero::text, ''),
    b.nome,
    b.slug,
    p.ano_construcao,
    p.total_unidades_residenciais,
    a.sim,
    a.endereco_vendas
  from achados a
  join public.m2_predios p on p.id = a.id
  join public.m2_bairros b on b.id = p.bairro_id
  order by (a.endereco_vendas is null) desc, a.sim desc, p.numero, p.id
  limit limite;
$$;

revoke all on function public.m2_buscar_predio_por_endereco(text, real, integer, integer) from public, anon;
grant execute on function public.m2_buscar_predio_por_endereco(text, real, integer, integer) to authenticated, service_role;
