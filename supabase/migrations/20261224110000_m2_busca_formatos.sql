-- =============================================================================
-- Fechou por Quanto — busca com o endereço do jeito que as pessoas digitam (regra 11.5, correção de 24/12/2026).
-- m2_buscar_predio_por_endereco: recebe o texto livre (e os mesmos limiares de antes); devolve até `limite`
-- prédios, como antes. Mudanças:
--   1. O CEP (00000-000 ou 00000000) sai antes de tudo.
--   2. Apartamento, bloco, conjunto, sala e unidade, e o que vier depois, saem do texto.
--   3. O número do prédio é o PRIMEIRO número do texto, e a rua é o que vem antes dele. Antes, sem vírgula,
--      valia o último número ("Ipiranga 200 apto 52" procurava o 52); com vírgula, o primeiro depois dela
--      ("Rua X 1000, ap 41" procurava o 41). Nenhum logradouro do IPTU tem dígito, então a rua não perde nada.
--   4. Sem número, a busca tenta também o nome do prédio: o nome do condomínio dos anúncios casados
--      (sem "Condomínio", "Edifício", "Residencial"), com o mesmo limiar de similaridade.
-- Motivo: no site, 114 de 233 testes não acharam o prédio, e os testes com esses formatos falhavam mesmo
-- com o prédio na base (tests/300_busca_formatos.test.sql).
-- =============================================================================
create or replace function public.m2_buscar_predio_por_endereco(texto text, limiar_similaridade real default 0.4, limite integer default 5, minimo_guias_endereco integer default 2)
returns table(predio_id uuid, logradouro text, numero integer, endereco text, bairro text, bairro_slug text, ano_construcao smallint, total_unidades integer, similaridade real, endereco_vendas text)
language sql
stable
set search_path to ''
as $function$
  with limpo as (
    -- 1 e 2: sem CEP; normalizado (sem acento, sem pontuação, abreviações por extenso); sem complemento.
    select regexp_replace(
             public.m2_normalizar_endereco(regexp_replace(texto, '\d{5}-?\d{3}', ' ', 'g')),
             '\m(APTO|APT|AP|APARTAMENTO|BLOCO|BL|CONJUNTO|CONJ|CJ|SALA|UNIDADE|UNID)\M.*$', ''
           ) as t
  ),
  partes as (
    -- 3: primeiro número do texto; a rua é o que vem antes dele (sem número: o texto todo).
    select (regexp_match(l.t, '(\d+)'))[1]::integer as numero,
           btrim(coalesce((regexp_match(l.t, '^(\D*?)\s*\d'))[1], l.t)) as logradouro,
           -- 4: o nome do prédio, sem as palavras que só dizem que é um prédio.
           btrim(regexp_replace(l.t, '\m(CONDOMINIO|COND|EDIFICIO|ED|RESIDENCIAL|RES)\M', ' ', 'g')) as nome
      from limpo l
  ),
  pelo_iptu as (
    select p.id, extensions.similarity(p.logradouro, pt.logradouro) as sim, null::text as endereco_vendas
      from public.m2_predios p
      cross join partes pt
     where pt.logradouro <> ''
       and (pt.numero is null or p.numero = pt.numero or pt.numero = any (p.numeros_imovel))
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
  -- 4: pelo nome do condomínio dos anúncios casados, só quando o texto não tem número.
  pelo_nome as (
    select a.predio_id as id,
           max(extensions.similarity(
             btrim(regexp_replace(public.m2_normalizar_endereco(a.nome_condominio), '\m(CONDOMINIO|COND|EDIFICIO|ED|RESIDENCIAL|RES)\M', ' ', 'g')),
             pt.nome)) as sim,
           null::text as endereco_vendas
      from public.m2_anuncios a
      cross join partes pt
     where pt.numero is null
       and pt.nome <> ''
       and a.predio_id is not null
       and a.nome_condominio is not null
     group by a.predio_id
    having max(extensions.similarity(
             btrim(regexp_replace(public.m2_normalizar_endereco(a.nome_condominio), '\m(CONDOMINIO|COND|EDIFICIO|ED|RESIDENCIAL|RES)\M', ' ', 'g')),
             pt.nome)) >= limiar_similaridade
  ),
  -- Um prédio por linha: o achado pelo IPTU ou pelo nome ganha; entre endereços das vendas, o mais parecido.
  achados as (
    select distinct on (id) id, sim, endereco_vendas
      from (select * from pelo_iptu union all select * from pelas_vendas union all select * from pelo_nome) x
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
$function$;
