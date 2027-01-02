


SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE SCHEMA IF NOT EXISTS "public";


ALTER SCHEMA "public" OWNER TO "pg_database_owner";


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE TYPE "public"."m2_categoria_cliente" AS ENUM (
    'basico',
    'pro',
    'admin'
);


ALTER TYPE "public"."m2_categoria_cliente" OWNER TO "postgres";


CREATE TYPE "public"."m2_censo_metodo" AS ENUM (
    'endereco',
    'numero_vizinho',
    'logradouro',
    'cep'
);


ALTER TYPE "public"."m2_censo_metodo" OWNER TO "postgres";


CREATE TYPE "public"."m2_finalidade_anuncio" AS ENUM (
    'venda',
    'aluguel'
);


ALTER TYPE "public"."m2_finalidade_anuncio" OWNER TO "postgres";


CREATE TYPE "public"."m2_fonte_dado" AS ENUM (
    'itbi',
    'iptu',
    'anuncio',
    'pagina_condominio',
    'edital_leilao',
    'revisao_manual',
    'fator_referencia',
    'calibracao'
);


ALTER TYPE "public"."m2_fonte_dado" OWNER TO "postgres";


CREATE TYPE "public"."m2_fonte_vizinhanca" AS ENUM (
    'escolas',
    'comercios',
    'ocorrencias',
    'tombamento'
);


ALTER TYPE "public"."m2_fonte_vizinhanca" OWNER TO "postgres";


CREATE TYPE "public"."m2_grupo_comercio" AS ENUM (
    'mercado',
    'padaria',
    'farmacia',
    'restaurante_bar',
    'academia',
    'papelaria',
    'banca_jornal',
    'acougue',
    'pet_shop',
    'veterinario',
    'lavanderia',
    'salao_beleza',
    'chaveiro',
    'hospital',
    'clinica',
    'laboratorio',
    'posto_combustivel',
    'banco'
);


ALTER TYPE "public"."m2_grupo_comercio" OWNER TO "postgres";


COMMENT ON TYPE "public"."m2_grupo_comercio" IS 'Grupo do comércio pelo CNAE principal (regra 11.27): os 5 do 8.23 e os 13 do 8.31. CNAEs em regras.ts.';



CREATE TYPE "public"."m2_motivo_revisao" AS ENUM (
    'fator_incoerente',
    'anuncios_divergentes',
    'anuncio_ambiguo',
    'planta_especial',
    'venda_fora_da_curva',
    'edital_divergente'
);


ALTER TYPE "public"."m2_motivo_revisao" OWNER TO "postgres";


CREATE TYPE "public"."m2_origem_bairro" AS ENUM (
    'campo',
    'cep',
    'quadra',
    'iptu'
);


ALTER TYPE "public"."m2_origem_bairro" OWNER TO "postgres";


CREATE TYPE "public"."m2_papel_usuario" AS ENUM (
    'admin'
);


ALTER TYPE "public"."m2_papel_usuario" OWNER TO "postgres";


CREATE TYPE "public"."m2_publico_relatorio" AS ENUM (
    'comprador',
    'proprietario'
);


ALTER TYPE "public"."m2_publico_relatorio" OWNER TO "postgres";


CREATE TYPE "public"."m2_rede_escola" AS ENUM (
    'federal',
    'estadual',
    'municipal',
    'particular'
);


ALTER TYPE "public"."m2_rede_escola" OWNER TO "postgres";


CREATE TYPE "public"."m2_selo_area" AS ENUM (
    'confirmada',
    'calibrada',
    'indicativa',
    'estimada',
    'sem_dado'
);


ALTER TYPE "public"."m2_selo_area" OWNER TO "postgres";


CREATE TYPE "public"."m2_situacao_assinatura" AS ENUM (
    'aguardando',
    'ativa',
    'atrasada',
    'cancelada'
);


ALTER TYPE "public"."m2_situacao_assinatura" OWNER TO "postgres";


CREATE TYPE "public"."m2_status_casamento" AS ENUM (
    'casado_planta',
    'casado_predio',
    'ambiguo',
    'sem_predio',
    'descartado'
);


ALTER TYPE "public"."m2_status_casamento" OWNER TO "postgres";


CREATE TYPE "public"."m2_status_casamento_edital" AS ENUM (
    'casado_unidade',
    'casado_predio',
    'sem_predio',
    'descartado'
);


ALTER TYPE "public"."m2_status_casamento_edital" OWNER TO "postgres";


CREATE TYPE "public"."m2_status_execucao" AS ENUM (
    'em_andamento',
    'concluida',
    'falhou',
    'substituida'
);


ALTER TYPE "public"."m2_status_execucao" OWNER TO "postgres";


CREATE TYPE "public"."m2_tipo_unidade" AS ENUM (
    'apartamento',
    'vaga',
    'outro'
);


ALTER TYPE "public"."m2_tipo_unidade" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_apaga_relatorio"("p_cliente_id" "uuid", "p_codigo" "text") RETURNS boolean
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$
  with apagado as (
    update public.m2_relatorios set apagado_em = now()
     where codigo = p_codigo and cliente_id = p_cliente_id and apagado_em is null
    returning 1
  )
  select exists (select 1 from apagado);
$$;


ALTER FUNCTION "public"."m2_apaga_relatorio"("p_cliente_id" "uuid", "p_codigo" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_apagar_cargas_inativas"("p_fonte" "public"."m2_fonte_vizinhanca", "p_limite" integer) RETURNS integer
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."m2_apagar_cargas_inativas"("p_fonte" "public"."m2_fonte_vizinhanca", "p_limite" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_aplica_evento_asaas"("p_evento_id" "text", "p_tipo" "text", "p_checkout_id" "text", "p_assinatura_asaas_id" "text", "p_cliente_asaas_id" "text", "p_referencia" "text", "p_vencimento" "date", "p_carencia_dias" integer) RETURNS "text"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $_$
declare
  v_a public.m2_assinaturas%rowtype;
  v_pago date;
  v_resultado text := 'aplicado';
begin
  insert into public.m2_eventos_asaas (id, tipo, checkout_id, assinatura_asaas_id, cliente_asaas_id, referencia, vencimento)
  values (p_evento_id, p_tipo, p_checkout_id, p_assinatura_asaas_id, p_cliente_asaas_id, p_referencia, p_vencimento)
  on conflict (id) do nothing;
  if not found then
    return 'repetido';
  end if;

  if p_assinatura_asaas_id is not null then
    select * into v_a from public.m2_assinaturas where asaas_assinatura_id = p_assinatura_asaas_id for update;
  end if;
  if v_a.id is null and p_checkout_id is not null then
    select * into v_a from public.m2_assinaturas where asaas_checkout_id = p_checkout_id for update;
  end if;
  if v_a.id is null and p_referencia ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select * into v_a from public.m2_assinaturas where id = p_referencia::uuid for update;
  end if;
  if v_a.id is null and p_cliente_asaas_id is not null then
    select * into v_a from public.m2_assinaturas where asaas_cliente_id = p_cliente_asaas_id
     order by criado_em desc limit 1 for update;
  end if;
  if v_a.id is null then
    update public.m2_eventos_asaas set resultado = 'sem_assinatura' where id = p_evento_id;
    return 'sem_assinatura';
  end if;

  update public.m2_assinaturas
     set asaas_assinatura_id = coalesce(asaas_assinatura_id, p_assinatura_asaas_id),
         asaas_checkout_id = coalesce(asaas_checkout_id, p_checkout_id),
         asaas_cliente_id = coalesce(asaas_cliente_id, p_cliente_asaas_id),
         atualizado_em = now()
   where id = v_a.id;

  if p_tipo in ('CHECKOUT_PAID', 'PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED') then
    -- 11.30: o pagamento cobre um mês a partir do vencimento pago.
    v_pago := greatest(coalesce(v_a.pago_ate, '-infinity'::date),
                       (coalesce(p_vencimento, (now() at time zone 'America/Sao_Paulo')::date) + interval '1 month')::date);
    update public.m2_assinaturas
       set situacao = case when situacao = 'cancelada' then situacao else 'ativa' end,
           pago_ate = v_pago,
           pro_ate = ((v_pago + case when situacao = 'cancelada' then 0 else p_carencia_dias end + 1)::timestamp
                      at time zone 'America/Sao_Paulo')
     where id = v_a.id;
  elsif p_tipo = 'PAYMENT_OVERDUE' then
    update public.m2_assinaturas set situacao = 'atrasada' where id = v_a.id and situacao = 'ativa';
  elsif p_tipo in ('PAYMENT_REFUNDED', 'PAYMENT_CHARGEBACK_REQUESTED') then
    update public.m2_assinaturas set pro_ate = least(coalesce(pro_ate, now()), now()) where id = v_a.id;
  elsif p_tipo in ('SUBSCRIPTION_DELETED', 'SUBSCRIPTION_INACTIVATED') then
    -- 11.30: cancelada continua Pro até o fim do mês já pago, sem carência.
    update public.m2_assinaturas
       set situacao = 'cancelada', cancelada_em = coalesce(cancelada_em, now()),
           pro_ate = case when pago_ate is null then least(coalesce(pro_ate, now()), now())
                          else least(coalesce(pro_ate, 'infinity'), ((pago_ate + 1)::timestamp at time zone 'America/Sao_Paulo')) end
     where id = v_a.id;
  else
    v_resultado := 'ignorado';
  end if;

  update public.m2_eventos_asaas set resultado = v_resultado, assinatura_id = v_a.id where id = p_evento_id;
  return v_resultado;
end;
$_$;


ALTER FUNCTION "public"."m2_aplica_evento_asaas"("p_evento_id" "text", "p_tipo" "text", "p_checkout_id" "text", "p_assinatura_asaas_id" "text", "p_cliente_asaas_id" "text", "p_referencia" "text", "p_vencimento" "date", "p_carencia_dias" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_aplicar_calibracao_plantas"("plantas" "jsonb", "historico" "jsonb") RETURNS integer
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  v_ids uuid[];
begin
  with alteradas as (
    update public.m2_plantas p
       set area_privativa   = x.area_privativa,
           vagas_inclusas   = x.vagas_inclusas,
           quartos          = x.quartos,
           fator            = x.fator,
           selo             = x.selo,
           fonte_area       = x.fonte_area,
           faixa_erro_pct   = x.faixa_erro_pct,
           especial         = x.especial,
           revisao_pendente = x.revisao_pendente,
           motivo_revisao   = x.motivo_revisao,
           atualizado_em    = now()
      from jsonb_to_recordset(m2_aplicar_calibracao_plantas.plantas) as x(
             id uuid, area_privativa numeric, vagas_inclusas smallint, quartos smallint, fator numeric,
             selo public.m2_selo_area, fonte_area public.m2_fonte_dado, faixa_erro_pct numeric,
             especial boolean, revisao_pendente boolean, motivo_revisao public.m2_motivo_revisao)
     where p.id = x.id
       and not (p.selo = 'confirmada' and p.fonte_area = 'revisao_manual')  -- regra 11.11
       and (p.area_privativa, p.vagas_inclusas, p.quartos, p.fator, p.selo, p.fonte_area, p.faixa_erro_pct,
            p.especial, p.revisao_pendente, p.motivo_revisao)
           is distinct from
           (x.area_privativa::numeric(8,2), x.vagas_inclusas, x.quartos, x.fator::numeric(5,3), x.selo, x.fonte_area,
            x.faixa_erro_pct::numeric(5,1), x.especial, x.revisao_pendente, x.motivo_revisao)
    returning p.id
  )
  select coalesce(array_agg(id), '{}') into v_ids from alteradas;

  insert into public.m2_calibracoes (planta_id, area_privativa, vagas_inclusas, fator, selo, fonte, anuncios_ids, editais_ids, autor)
  select h.planta_id, h.area_privativa, h.vagas_inclusas, h.fator, h.selo, h.fonte,
         coalesce(h.anuncios_ids, '{}'), coalesce(h.editais_ids, '{}'), 'pipeline'
    from jsonb_to_recordset(m2_aplicar_calibracao_plantas.historico) as h(
           planta_id uuid, area_privativa numeric, vagas_inclusas smallint, fator numeric,
           selo public.m2_selo_area, fonte public.m2_fonte_dado, anuncios_ids uuid[], editais_ids uuid[])
   where h.planta_id = any (v_ids);  -- só plantas atualizadas agora (nunca as da 11.11)

  return coalesce(array_length(v_ids, 1), 0);
end;
$$;


ALTER FUNCTION "public"."m2_aplicar_calibracao_plantas"("plantas" "jsonb", "historico" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_assinatura_do_cliente"("p_cliente_id" "uuid") RETURNS TABLE("categoria" "public"."m2_categoria_cliente", "assinatura_id" "uuid", "situacao" "public"."m2_situacao_assinatura", "valor" numeric, "pago_ate" "date", "pro_ate" timestamp with time zone, "asaas_assinatura_id" "text", "criado_em" timestamp with time zone, "cancelada_em" timestamp with time zone)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select public.m2_categoria_efetiva(c.id), a.id, a.situacao, a.valor, a.pago_ate, a.pro_ate, a.asaas_assinatura_id,
         a.criado_em, a.cancelada_em
    from public.m2_clientes c
    left join lateral (
      select * from public.m2_assinaturas x
       where x.cliente_id = c.id
       order by (x.situacao = 'aguardando'), x.criado_em desc
       limit 1
    ) a on true
   where c.id = p_cliente_id;
$$;


ALTER FUNCTION "public"."m2_assinatura_do_cliente"("p_cliente_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_ativar_carga_vizinhanca"("p_fonte" "public"."m2_fonte_vizinhanca", "p_carga" "uuid", "p_referencia" "text", "p_registros" integer DEFAULT NULL::integer) RETURNS integer
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  v_linhas integer;
begin
  -- Comparação pelo texto: o valor 'tombamento' nasce nesta migration (11.32).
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


ALTER FUNCTION "public"."m2_ativar_carga_vizinhanca"("p_fonte" "public"."m2_fonte_vizinhanca", "p_carga" "uuid", "p_referencia" "text", "p_registros" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_atualizar_atualizado_em"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;


ALTER FUNCTION "public"."m2_atualizar_atualizado_em"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_atualizar_fator_predio"("ids" "uuid"[], "fatores" numeric[]) RETURNS integer
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  v_atualizados integer;
begin
  if coalesce(array_length(ids, 1), 0) <> coalesce(array_length(fatores, 1), 0) then
    raise exception 'ids e fatores com tamanhos diferentes.' using errcode = '22023';
  end if;
  update public.m2_predios p
     set fator_predio = x.fator, atualizado_em = now()
    from unnest(m2_atualizar_fator_predio.ids, m2_atualizar_fator_predio.fatores) as x(id, fator)
   where p.id = x.id
     and p.fator_predio is distinct from x.fator;
  get diagnostics v_atualizados = row_count;
  return v_atualizados;
end;
$$;


ALTER FUNCTION "public"."m2_atualizar_fator_predio"("ids" "uuid"[], "fatores" numeric[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_atualizar_prioridades"("ids" "uuid"[], "prioridades" integer[]) RETURNS integer
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  v_atualizados integer;
begin
  if coalesce(array_length(ids, 1), 0) <> coalesce(array_length(prioridades, 1), 0) then
    raise exception 'ids e prioridades com tamanhos diferentes.' using errcode = '22023';
  end if;
  update public.m2_predios p
     set prioridade_coleta = x.prioridade
    from unnest(m2_atualizar_prioridades.ids, m2_atualizar_prioridades.prioridades) as x(id, prioridade)
   where p.id = x.id
     and p.prioridade_coleta is distinct from x.prioridade;
  get diagnostics v_atualizados = row_count;
  return v_atualizados;
end;
$$;


ALTER FUNCTION "public"."m2_atualizar_prioridades"("ids" "uuid"[], "prioridades" integer[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_bloqueia_cliente"("p_cliente_id" "uuid", "p_bloquear" boolean) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if not (select public.m2_eh_admin()) then
    raise exception 'acesso_negado';
  end if;
  update public.m2_clientes
     set bloqueado_em = case when p_bloquear then coalesce(bloqueado_em, now()) else null end
   where id = p_cliente_id;
end;
$$;


ALTER FUNCTION "public"."m2_bloqueia_cliente"("p_cliente_id" "uuid", "p_bloquear" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_buscar_predio_por_endereco"("texto" "text", "limiar_similaridade" real DEFAULT 0.4, "limite" integer DEFAULT 5, "minimo_guias_endereco" integer DEFAULT 2) RETURNS TABLE("predio_id" "uuid", "logradouro" "text", "numero" integer, "endereco" "text", "bairro" "text", "bairro_slug" "text", "ano_construcao" smallint, "total_unidades" integer, "similaridade" real, "endereco_vendas" "text")
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $_$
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
$_$;


ALTER FUNCTION "public"."m2_buscar_predio_por_endereco"("texto" "text", "limiar_similaridade" real, "limite" integer, "minimo_guias_endereco" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_buscar_rua"("p_texto" "text", "p_bairro_slug" "text" DEFAULT NULL::"text", "p_limiar" real DEFAULT 0.4, "p_limite" integer DEFAULT 5) RETURNS TABLE("logradouro" "text", "bairro" "text", "bairro_slug" "text", "predios" integer, "similaridade" real)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."m2_buscar_rua"("p_texto" "text", "p_bairro_slug" "text", "p_limiar" real, "p_limite" integer) OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."m2_anuncios" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "url" "text" NOT NULL,
    "dominio" "text" NOT NULL,
    "fonte" "public"."m2_fonte_dado" NOT NULL,
    "execucao_id" "uuid" NOT NULL,
    "logradouro_extraido" "text",
    "numero_extraido" integer,
    "nome_condominio" "text",
    "finalidade" "public"."m2_finalidade_anuncio",
    "area_privativa" numeric(8,2),
    "area_privativa_min" numeric(8,2),
    "area_privativa_max" numeric(8,2),
    "quartos" smallint,
    "vagas" smallint,
    "andar" smallint,
    "preco_pedido" numeric(14,2),
    "predio_id" "uuid",
    "planta_id" "uuid",
    "status_casamento" "public"."m2_status_casamento" DEFAULT 'sem_predio'::"public"."m2_status_casamento" NOT NULL,
    "confianca_casamento" numeric(4,3),
    "casado_manual" boolean DEFAULT false NOT NULL,
    "coletado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    "atualizado_em" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."m2_anuncios" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_casar_anuncio"("anuncio_id" "uuid", "predio_id" "uuid", "planta_id" "uuid") RETURNS "public"."m2_anuncios"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
#variable_conflict use_column
declare
  v_status  public.m2_status_casamento;
  v_anuncio public.m2_anuncios;
begin
  if not public.m2_eh_admin() then
    raise exception 'Acesso negado: só o admin casa ou descarta anúncios (seção 5).'
      using errcode = '42501';
  end if;

  if m2_casar_anuncio.predio_id is null then
    if m2_casar_anuncio.planta_id is not null then
      raise exception 'Planta informada sem prédio.' using errcode = '22023';
    end if;
    v_status := 'descartado';
  elsif m2_casar_anuncio.planta_id is not null then
    if not exists (
      select 1 from public.m2_plantas pl
      where pl.id = m2_casar_anuncio.planta_id and pl.predio_id = m2_casar_anuncio.predio_id
    ) then
      raise exception 'A planta não pertence ao prédio informado.' using errcode = '22023';
    end if;
    v_status := 'casado_planta';
  else
    if not exists (select 1 from public.m2_predios pr where pr.id = m2_casar_anuncio.predio_id) then
      raise exception 'Prédio não encontrado.' using errcode = 'P0002';
    end if;
    v_status := 'casado_predio';
  end if;

  update public.m2_anuncios a
     set predio_id           = m2_casar_anuncio.predio_id,
         planta_id           = m2_casar_anuncio.planta_id,
         status_casamento    = v_status,
         confianca_casamento = null,  -- vínculo manual não tem confiança calculada
         casado_manual       = true
   where a.id = m2_casar_anuncio.anuncio_id
  returning a.* into v_anuncio;

  if not found then
    raise exception 'Anúncio não encontrado.' using errcode = 'P0002';
  end if;
  return v_anuncio;
end;
$$;


ALTER FUNCTION "public"."m2_casar_anuncio"("anuncio_id" "uuid", "predio_id" "uuid", "planta_id" "uuid") OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."m2_editais_leilao" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "url" "text" NOT NULL,
    "url_documento" "text",
    "dominio" "text" NOT NULL,
    "execucao_id" "uuid" NOT NULL,
    "logradouro_extraido" "text",
    "numero_extraido" integer,
    "complemento_extraido" "text",
    "matricula" "text",
    "cartorio" "text",
    "area_privativa" numeric(8,2),
    "area_comum" numeric(8,2),
    "area_total" numeric(8,2),
    "fracao_ideal" numeric(8,6),
    "vagas" smallint,
    "vagas_vinculadas_area" boolean,
    "valor_avaliacao" numeric(14,2),
    "data_leilao" "date",
    "origem_documento" "text" NOT NULL,
    "predio_id" "uuid",
    "unidade_id" "uuid",
    "status_casamento" "public"."m2_status_casamento_edital" DEFAULT 'sem_predio'::"public"."m2_status_casamento_edital" NOT NULL,
    "casado_manual" boolean DEFAULT false NOT NULL,
    "coletado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    "atualizado_em" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."m2_editais_leilao" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_casar_edital"("edital_id" "uuid", "predio_id" "uuid", "unidade_id" "uuid") RETURNS "public"."m2_editais_leilao"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
#variable_conflict use_column
declare
  v_status public.m2_status_casamento_edital;
  v_edital public.m2_editais_leilao;
begin
  if not public.m2_eh_admin() then
    raise exception 'Acesso negado: só o admin casa ou descarta editais (seção 5).'
      using errcode = '42501';
  end if;

  if m2_casar_edital.predio_id is null then
    if m2_casar_edital.unidade_id is not null then
      raise exception 'Unidade informada sem prédio.' using errcode = '22023';
    end if;
    v_status := 'descartado';
  elsif m2_casar_edital.unidade_id is not null then
    if not exists (
      select 1 from public.m2_unidades u
      where u.id = m2_casar_edital.unidade_id and u.predio_id = m2_casar_edital.predio_id
    ) then
      raise exception 'A unidade não pertence ao prédio informado.' using errcode = '22023';
    end if;
    v_status := 'casado_unidade';
  else
    if not exists (select 1 from public.m2_predios pr where pr.id = m2_casar_edital.predio_id) then
      raise exception 'Prédio não encontrado.' using errcode = 'P0002';
    end if;
    v_status := 'casado_predio';
  end if;

  update public.m2_editais_leilao e
     set predio_id        = m2_casar_edital.predio_id,
         unidade_id       = m2_casar_edital.unidade_id,
         status_casamento = v_status,
         casado_manual    = true
   where e.id = m2_casar_edital.edital_id
  returning e.* into v_edital;

  if not found then
    raise exception 'Edital não encontrado.' using errcode = 'P0002';
  end if;
  return v_edital;
end;
$$;


ALTER FUNCTION "public"."m2_casar_edital"("edital_id" "uuid", "predio_id" "uuid", "unidade_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_categoria_efetiva"("p_cliente_id" "uuid") RETURNS "public"."m2_categoria_cliente"
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select case
           when c.categoria <> 'basico' then c.categoria
           when exists (select 1 from public.m2_assinaturas a where a.cliente_id = c.id and a.pro_ate > now())
             then 'pro'::public.m2_categoria_cliente
           else c.categoria
         end
    from public.m2_clientes c
   where c.id = p_cliente_id;
$$;


ALTER FUNCTION "public"."m2_categoria_efetiva"("p_cliente_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_clientes_mcp"("limite" integer, "deslocamento" integer) RETURNS TABLE("id" "uuid", "email" "text", "criado_em" timestamp with time zone, "bloqueado_em" timestamp with time zone, "ultimo_uso_em" timestamp with time zone, "chamadas_24h" integer, "tokens_ativos" integer, "total" integer, "categoria" "public"."m2_categoria_cliente")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  with pagina as (
    select c.*, count(*) over ()::integer as total
      from public.m2_clientes c
     where (select public.m2_eh_admin())
     order by c.criado_em desc, c.id
     limit limite offset deslocamento
  )
  select p.id, p.email, p.criado_em, p.bloqueado_em,
         (select max(t.ultimo_uso_em) from public.m2_tokens_mcp t where t.cliente_id = p.id),
         coalesce((select sum(u.chamadas)::integer from public.m2_uso_mcp u join public.m2_tokens_mcp t on t.id = u.token_id
                    where t.cliente_id = p.id and u.janela > now() - interval '24 hours'), 0),
         (select count(*)::integer from public.m2_tokens_mcp t where t.cliente_id = p.id and t.revogado_em is null),
         p.total,
         p.categoria
    from pagina p
   order by p.criado_em desc, p.id;
$$;


ALTER FUNCTION "public"."m2_clientes_mcp"("limite" integer, "deslocamento" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_cobertura_atual"() RETURNS TABLE("bairro_id" smallint, "bairro_nome" "text", "calculado_em" timestamp with time zone, "vendas_24m" integer, "vendas_confirmada" integer, "vendas_calibrada" integer, "vendas_indicativa" integer, "vendas_estimada" integer, "vendas_sem_dado" integer, "pct_cobertura" numeric)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select distinct on (c.bairro_id)
         c.bairro_id, b.nome, c.calculado_em, c.vendas_24m, c.vendas_confirmada, c.vendas_calibrada,
         c.vendas_indicativa, c.vendas_estimada, c.vendas_sem_dado, c.pct_cobertura
    from public.m2_cobertura_bairros c
    join public.m2_bairros b on b.id = c.bairro_id
   order by c.bairro_id, c.calculado_em desc, c.id;
$$;


ALTER FUNCTION "public"."m2_cobertura_atual"() OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."m2_plantas" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "predio_id" "uuid" NOT NULL,
    "area_iptu_referencia" numeric(10,2) NOT NULL,
    "qtd_unidades" integer NOT NULL,
    "area_privativa" numeric(8,2),
    "vagas_inclusas" smallint,
    "quartos" smallint,
    "fator" numeric(5,3),
    "selo" "public"."m2_selo_area" DEFAULT 'sem_dado'::"public"."m2_selo_area" NOT NULL,
    "fonte_area" "public"."m2_fonte_dado",
    "faixa_erro_pct" numeric(5,1),
    "especial" boolean DEFAULT false NOT NULL,
    "revisao_pendente" boolean DEFAULT false NOT NULL,
    "motivo_revisao" "public"."m2_motivo_revisao",
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    "atualizado_em" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."m2_plantas" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_confirmar_area_planta"("planta_id" "uuid", "area_privativa" numeric, "vagas_inclusas" smallint, "observacao" "text") RETURNS "public"."m2_plantas"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
#variable_conflict use_column
declare
  v_planta public.m2_plantas;
  v_autor  text;
begin
  if not public.m2_eh_admin() then
    raise exception 'Acesso negado: só o admin confirma a área de uma planta (seção 5).'
      using errcode = '42501';
  end if;
  if m2_confirmar_area_planta.observacao is null or btrim(m2_confirmar_area_planta.observacao) = '' then
    raise exception 'A observação é obrigatória para confirmar a área (seção 7.4).'
      using errcode = '22023';
  end if;
  if m2_confirmar_area_planta.area_privativa is null or m2_confirmar_area_planta.area_privativa <= 0 then
    raise exception 'A área privativa precisa ser maior que zero.' using errcode = '22023';
  end if;

  select pf.email into v_autor from public.m2_perfis pf where pf.id = auth.uid();

  update public.m2_plantas p
     set area_privativa   = m2_confirmar_area_planta.area_privativa,
         vagas_inclusas   = m2_confirmar_area_planta.vagas_inclusas,
         fator            = round(m2_confirmar_area_planta.area_privativa / p.area_iptu_referencia, 3),
         selo             = 'confirmada',
         fonte_area       = 'revisao_manual',
         faixa_erro_pct   = null,   -- faixa de erro só existe no selo estimada (7.2)
         revisao_pendente = false,
         motivo_revisao   = null
   where p.id = m2_confirmar_area_planta.planta_id
  returning p.* into v_planta;

  if not found then
    raise exception 'Planta não encontrada.' using errcode = 'P0002';
  end if;

  insert into public.m2_calibracoes
    (planta_id, area_privativa, vagas_inclusas, fator, selo, fonte, observacao, autor)
  values
    (v_planta.id, v_planta.area_privativa, v_planta.vagas_inclusas, v_planta.fator,
     'confirmada', 'revisao_manual', btrim(m2_confirmar_area_planta.observacao), v_autor);

  return v_planta;
end;
$$;


ALTER FUNCTION "public"."m2_confirmar_area_planta"("planta_id" "uuid", "area_privativa" numeric, "vagas_inclusas" smallint, "observacao" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_cota_calculo"("p_cliente_id" "uuid", "p_limite_basico" integer, "p_limite_pro" integer) RETURNS TABLE("usados" integer, "limite" integer)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select (select count(*)::integer from public.m2_calculos k
           where k.cliente_id = c.id
             and k.criado_em >= date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'),
         case public.m2_categoria_efetiva(c.id) when 'basico' then p_limite_basico when 'pro' then p_limite_pro else null end
    from public.m2_clientes c
   where c.id = p_cliente_id;
$$;


ALTER FUNCTION "public"."m2_cota_calculo"("p_cliente_id" "uuid", "p_limite_basico" integer, "p_limite_pro" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_cota_relatorio"("p_cliente_id" "uuid", "p_limite_basico" integer, "p_limite_pro" integer) RETURNS TABLE("usados" integer, "limite" integer)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select (select count(*)::integer from public.m2_relatorios r
           where r.cliente_id = c.id
             and r.criado_em >= date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'),
         case public.m2_categoria_efetiva(c.id) when 'basico' then p_limite_basico when 'pro' then p_limite_pro else null end
    from public.m2_clientes c
   where c.id = p_cliente_id;
$$;


ALTER FUNCTION "public"."m2_cota_relatorio"("p_cliente_id" "uuid", "p_limite_basico" integer, "p_limite_pro" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_cria_assinatura"("p_cliente_id" "uuid", "p_valor" numeric) RETURNS "uuid"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  v_categoria public.m2_categoria_cliente;
  v_id uuid;
begin
  select categoria into v_categoria from public.m2_clientes where id = p_cliente_id and bloqueado_em is null for update;
  if not found then
    raise exception 'conta_inexistente';
  end if;
  if v_categoria = 'admin' then
    raise exception 'conta_admin';
  end if;
  if v_categoria = 'pro' then
    raise exception 'ja_pro';
  end if;
  if exists (select 1 from public.m2_assinaturas where cliente_id = p_cliente_id and situacao in ('ativa', 'atrasada')) then
    raise exception 'ja_assinante';
  end if;
  insert into public.m2_assinaturas (cliente_id, valor) values (p_cliente_id, p_valor) returning id into v_id;
  return v_id;
end;
$$;


ALTER FUNCTION "public"."m2_cria_assinatura"("p_cliente_id" "uuid", "p_valor" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_cria_codigo_oauth"("p_codigo_hash" "text", "p_oauth_cliente_id" "uuid", "p_cliente_id" "uuid", "p_redirect_uri" "text", "p_code_challenge" "text", "p_validade_s" integer) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_uris text[];
begin
  select redirect_uris into v_uris from public.m2_oauth_clientes where id = p_oauth_cliente_id;
  if v_uris is null then
    raise exception 'invalid_client';
  end if;
  if not (p_redirect_uri = any (v_uris)) or p_code_challenge !~ '^[A-Za-z0-9_-]{43}$' then
    raise exception 'invalid_request';
  end if;
  if not exists (select 1 from public.m2_clientes where id = p_cliente_id and bloqueado_em is null) then
    raise exception 'access_denied';
  end if;
  delete from public.m2_oauth_codigos where expira_em < now() - interval '1 day';
  insert into public.m2_oauth_codigos (codigo_hash, oauth_cliente_id, cliente_id, redirect_uri, code_challenge, expira_em)
  values (p_codigo_hash, p_oauth_cliente_id, p_cliente_id, p_redirect_uri, p_code_challenge, now() + make_interval(secs => p_validade_s));
end;
$_$;


ALTER FUNCTION "public"."m2_cria_codigo_oauth"("p_codigo_hash" "text", "p_oauth_cliente_id" "uuid", "p_cliente_id" "uuid", "p_redirect_uri" "text", "p_code_challenge" "text", "p_validade_s" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_cria_relatorio"("p_cliente_id" "uuid", "p_codigo" "text", "p_predio_id" "uuid", "p_planta_id" "uuid", "p_unidade" "text", "p_publico" "public"."m2_publico_relatorio", "p_preco_pedido" numeric, "p_preparado_para" "text", "p_corretor" "jsonb", "p_dados" "jsonb", "p_limite_basico" integer, "p_limite_pro" integer) RETURNS TABLE("permitido" boolean, "usados" integer, "limite" integer)
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."m2_cria_relatorio"("p_cliente_id" "uuid", "p_codigo" "text", "p_predio_id" "uuid", "p_planta_id" "uuid", "p_unidade" "text", "p_publico" "public"."m2_publico_relatorio", "p_preco_pedido" numeric, "p_preparado_para" "text", "p_corretor" "jsonb", "p_dados" "jsonb", "p_limite_basico" integer, "p_limite_pro" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_define_categoria_cliente"("p_cliente_id" "uuid", "p_categoria" "public"."m2_categoria_cliente") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if not (select public.m2_eh_admin()) then
    raise exception 'acesso_negado';
  end if;
  if p_categoria not in ('basico', 'pro') then
    raise exception 'categoria_invalida';
  end if;
  if exists (select 1 from public.m2_clientes where id = p_cliente_id and categoria = 'admin') then
    raise exception 'conta_admin';
  end if;
  update public.m2_clientes set categoria = p_categoria where id = p_cliente_id;
end;
$$;


ALTER FUNCTION "public"."m2_define_categoria_cliente"("p_cliente_id" "uuid", "p_categoria" "public"."m2_categoria_cliente") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_eh_admin"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists (
    select 1
    from public.m2_perfis p
    where p.id = auth.uid()
      and p.papel = 'admin'
      and p.ativo
  );
$$;


ALTER FUNCTION "public"."m2_eh_admin"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_enfileira_calibracao"("p_predio" "uuid", "p_token" "uuid", "p_max_conta_dia" integer, "p_recoleta_dias" integer) RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_fila public.m2_fila_calibracao%rowtype;
  v_ultima_coleta timestamptz;
  v_cliente uuid;
  v_na_conta integer;
begin
  perform pg_advisory_xact_lock(hashtext('m2_fila_calibracao:' || p_predio::text));

  select * into v_fila from public.m2_fila_calibracao f where f.predio_id = p_predio;
  if found and v_fila.status in ('na_fila', 'coletando') then
    return 'na_fila';
  end if;

  select p.ultima_coleta_em into v_ultima_coleta from public.m2_predios p where p.id = p_predio;
  if greatest(v_ultima_coleta, v_fila.coletado_em) > now() - make_interval(days => p_recoleta_dias) then
    return 'coletado';
  end if;

  if p_token is null then
    return 'sem_conta';
  end if;
  select t.cliente_id into v_cliente from public.m2_tokens_mcp t where t.id = p_token;
  if v_cliente is null then
    return 'sem_conta';
  end if;

  -- 11.24: limite por conta nas últimas 24 h (janela móvel, como a 11.22); a trava por conta serializa.
  perform pg_advisory_xact_lock(hashtext('m2_fila_calibracao_conta:' || v_cliente::text));
  select count(*) into v_na_conta from public.m2_fila_calibracao f
   where f.cliente_id = v_cliente and f.entrou_em > now() - interval '24 hours';
  if v_na_conta >= p_max_conta_dia then
    return 'limite';
  end if;

  insert into public.m2_fila_calibracao as f (predio_id, cliente_id, status, entrou_em, coletado_em, execucao_id)
  values (p_predio, v_cliente, 'na_fila', now(), null, null)
  on conflict (predio_id) do update
    set cliente_id = excluded.cliente_id, status = 'na_fila', entrou_em = now(), coletado_em = null, execucao_id = null;
  return 'na_fila';
end;
$$;


ALTER FUNCTION "public"."m2_enfileira_calibracao"("p_predio" "uuid", "p_token" "uuid", "p_max_conta_dia" integer, "p_recoleta_dias" integer) OWNER TO "postgres";


COMMENT ON FUNCTION "public"."m2_enfileira_calibracao"("p_predio" "uuid", "p_token" "uuid", "p_max_conta_dia" integer, "p_recoleta_dias" integer) IS 'Regra 11.24 (épico 8.20): põe o prédio consultado na fila de calibração; devolve na_fila, coletado, sem_conta ou limite.';



CREATE OR REPLACE FUNCTION "public"."m2_entorno_predio"("p_predio_id" "uuid", "p_raio_m" integer) RETURNS TABLE("area" "text", "setores" integer, "moradores" bigint, "domicilios" bigint, "domicilios_ocupados" bigint, "moradores_com_domicilio" bigint, "apartamentos" bigint, "ocupados_com_tipo" bigint, "moradores_ate_14" bigint, "moradores_60_mais" bigint, "moradores_com_idade" bigint)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."m2_entorno_predio"("p_predio_id" "uuid", "p_raio_m" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_entra_cliente"("p_sub" "text", "p_email" "text", "p_limite_novos_dia" integer) RETURNS TABLE("cliente_id" "uuid", "situacao" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_c public.m2_clientes;
begin
  select * into v_c from public.m2_clientes where google_sub = p_sub;
  if v_c.id is not null then
    if v_c.bloqueado_em is not null then
      return query select v_c.id, 'bloqueada'::text;
      return;
    end if;
    update public.m2_clientes set email = p_email where id = v_c.id and email is distinct from p_email;
    return query select v_c.id, 'existente'::text;
    return;
  end if;
  perform pg_advisory_xact_lock(hashtext('m2_entra_cliente'));
  if (select count(*) from public.m2_clientes where criado_em > now() - interval '24 hours') >= p_limite_novos_dia then
    return query select null::uuid, 'pausado'::text;
    return;
  end if;
  insert into public.m2_clientes (google_sub, email) values (p_sub, p_email)
  on conflict (google_sub) do update set email = excluded.email
  returning * into v_c;
  return query select v_c.id, 'nova'::text;
end;
$$;


ALTER FUNCTION "public"."m2_entra_cliente"("p_sub" "text", "p_email" "text", "p_limite_novos_dia" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_fila_revisao"("bairro" integer, "motivo" "public"."m2_motivo_revisao", "janela_meses" integer, "limite" integer, "deslocamento" integer) RETURNS TABLE("tipo" "text", "item_id" "uuid", "motivo" "public"."m2_motivo_revisao", "predio_id" "uuid", "logradouro" "text", "numero" integer, "bairro_nome" "text", "vendas_janela" integer, "area_iptu" numeric, "area_privativa" numeric, "fator" numeric, "fator_predio" numeric, "selo" "public"."m2_selo_area", "areas_anuncios" numeric[], "areas_editais" numeric[], "data_venda" "date", "unidade" "text", "valor_total" numeric, "m2_privativo" numeric, "total_motivo" bigint)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  with
  vendas as (
    select v.predio_id, count(*)::integer as qtd
      from public.m2_vendas_consolidadas v
     where v.data_transacao >= (current_date - make_interval(months => janela_meses))
     group by v.predio_id
  ),
  itens as (
    select 'planta'::text as tipo, pl.id as item_id, pl.motivo_revisao as motivo, pl.predio_id,
           pl.area_iptu_referencia as area_iptu, pl.area_privativa, pl.fator, pl.selo,
           (select array_agg(coalesce(a.area_privativa, a.area_privativa_min) order by coalesce(a.area_privativa, a.area_privativa_min), a.id)
              from public.m2_anuncios a
             where a.planta_id = pl.id and a.status_casamento = 'casado_planta') as areas_anuncios,
           (select array_agg(e.area_privativa order by e.area_privativa, e.id)
              from public.m2_editais_leilao e
              join public.m2_unidades u on u.id = e.unidade_id
             where u.planta_id = pl.id and e.status_casamento = 'casado_unidade' and e.area_privativa is not null) as areas_editais,
           null::date as data_venda, null::text as unidade, null::numeric as valor_total, null::numeric as m2_privativo
      from public.m2_plantas pl
     where pl.revisao_pendente and pl.motivo_revisao is not null
    union all
    select 'venda', v.id, 'venda_fora_da_curva'::public.m2_motivo_revisao, v.predio_id,
           null, v.area_privativa, null, v.selo_area, null, null,
           v.data_transacao, u.complemento, v.valor_total, v.m2_privativo
      from public.m2_vendas_consolidadas v
      join public.m2_unidades u on u.id = v.unidade_id
     where v.fora_da_curva and not v.marcado_manual
  ),
  filtrados as (
    select i.*, p.logradouro, p.numero, b.nome as bairro_nome, p.fator_predio, coalesce(vd.qtd, 0) as vendas_janela,
           row_number() over (partition by i.motivo order by coalesce(vd.qtd, 0) desc, p.logradouro, i.item_id) as posicao,
           count(*) over (partition by i.motivo) as total_motivo
      from itens i
      join public.m2_predios p on p.id = i.predio_id
      join public.m2_bairros b on b.id = p.bairro_id
      left join vendas vd on vd.predio_id = i.predio_id
     where (m2_fila_revisao.bairro is null or p.bairro_id = m2_fila_revisao.bairro)
       and (m2_fila_revisao.motivo is null or i.motivo = m2_fila_revisao.motivo)
  )
  select f.tipo, f.item_id, f.motivo, f.predio_id, f.logradouro, f.numero, f.bairro_nome, f.vendas_janela,
         f.area_iptu, f.area_privativa, f.fator, f.fator_predio, f.selo, f.areas_anuncios, f.areas_editais,
         f.data_venda, f.unidade, f.valor_total, f.m2_privativo, f.total_motivo
    from filtrados f
   where f.posicao > greatest(coalesce(deslocamento, 0), 0)
     and f.posicao <= greatest(coalesce(deslocamento, 0), 0) + least(greatest(coalesce(limite, 20), 1), 100)
   order by f.motivo, f.posicao;
$$;


ALTER FUNCTION "public"."m2_fila_revisao"("bairro" integer, "motivo" "public"."m2_motivo_revisao", "janela_meses" integer, "limite" integer, "deslocamento" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_itbi_reatribuir_bairros"("p_hashes" "text"[], "p_bairros" smallint[], "p_origens" "public"."m2_origem_bairro"[]) RETURNS integer
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$
  with novo as (
    select * from unnest(p_hashes, p_bairros, p_origens) as n(hash_linha, bairro_id, origem)
  ), mudou as (
    update public.m2_transacoes t
       set bairro_id = n.bairro_id, origem_bairro = n.origem
      from novo n
     where t.hash_linha = n.hash_linha
       and (t.bairro_id is distinct from n.bairro_id or t.origem_bairro is distinct from n.origem)
    returning 1
  )
  select count(*)::integer from mudou;
$$;


ALTER FUNCTION "public"."m2_itbi_reatribuir_bairros"("p_hashes" "text"[], "p_bairros" smallint[], "p_origens" "public"."m2_origem_bairro"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_itbi_substituir_ano"("ano" integer, "execucao_id" "uuid", "hashes" "text"[]) RETURNS integer
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
#variable_conflict use_column
declare
  v_apagadas integer;
begin
  create temporary table m2_tmp_guias_removidas on commit drop as
    select t.id
    from public.m2_transacoes t
    where t.mes_referencia >= make_date(m2_itbi_substituir_ano.ano, 1, 1)
      and t.mes_referencia <  make_date(m2_itbi_substituir_ano.ano + 1, 1, 1)
      and t.execucao_id <> m2_itbi_substituir_ano.execucao_id
      and not (t.hash_linha = any (m2_itbi_substituir_ano.hashes));

  delete from public.m2_vendas_consolidadas v
   where v.transacao_apartamento_id in (select id from m2_tmp_guias_removidas);

  delete from public.m2_transacoes t where t.id in (select id from m2_tmp_guias_removidas);
  get diagnostics v_apagadas = row_count;

  update public.m2_execucoes_ingestao e
     set status = 'substituida'
   where e.rotina = 'ingestao-itbi'
     and e.referencia = m2_itbi_substituir_ano.ano::text
     and e.status = 'concluida'
     and e.id <> m2_itbi_substituir_ano.execucao_id;

  return v_apagadas;
end;
$$;


ALTER FUNCTION "public"."m2_itbi_substituir_ano"("ano" integer, "execucao_id" "uuid", "hashes" "text"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_ligar_predios_censo"("linhas" "jsonb") RETURNS integer
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$
  with alterados as (
    update public.m2_predios p
       set censo_setor = x.censo_setor, censo_metodo = x.censo_metodo, latitude = x.latitude, longitude = x.longitude
      from jsonb_to_recordset(linhas) as x(id uuid, censo_setor char(15), censo_metodo public.m2_censo_metodo, latitude numeric, longitude numeric)
     where p.id = x.id
    returning 1
  )
  select count(*)::integer from alterados;
$$;


ALTER FUNCTION "public"."m2_ligar_predios_censo"("linhas" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_ligar_transacoes_unidades"("p_desde" timestamp with time zone DEFAULT NULL::timestamp with time zone) RETURNS integer
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."m2_ligar_transacoes_unidades"("p_desde" timestamp with time zone) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_listar_predios"("bairro" integer, "selo" "public"."m2_selo_area", "so_revisao" boolean, "busca" "text", "janela_meses" integer, "limite" integer, "deslocamento" integer) RETURNS TABLE("id" "uuid", "logradouro" "text", "numero" integer, "bairro_id" smallint, "bairro_nome" "text", "ano_construcao" smallint, "total_unidades" integer, "qtd_plantas" integer, "pior_selo" "public"."m2_selo_area", "vendas_janela" integer, "revisao_pendente" boolean, "total" bigint)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  with
  termo as (
    select nullif(trim(regexp_replace(public.m2_normalizar_endereco(coalesce(busca, '')), '\d+', '', 'g')), '') as texto,
           (regexp_match(coalesce(busca, ''), '\d+'))[1]::integer as numero
  ),
  plantas as (
    select pl.predio_id,
           count(*)::integer as qtd,
           min(array_position(array['sem_dado','estimada','indicativa','calibrada','confirmada']::public.m2_selo_area[], pl.selo)) as pior,
           bool_or(pl.revisao_pendente) as revisao
      from public.m2_plantas pl
     group by pl.predio_id
  ),
  vendas as (
    select v.predio_id, count(*)::integer as qtd
      from public.m2_vendas_consolidadas v
     where v.data_transacao >= (current_date - make_interval(months => janela_meses))
     group by v.predio_id
  ),
  filtrados as (
    select p.id, p.logradouro, p.numero, p.bairro_id, b.nome as bairro_nome, p.ano_construcao,
           p.total_unidades_residenciais as total_unidades, coalesce(pl.qtd, 0) as qtd_plantas,
           (array['sem_dado','estimada','indicativa','calibrada','confirmada']::public.m2_selo_area[])[pl.pior] as pior_selo,
           coalesce(v.qtd, 0) as vendas_janela, coalesce(pl.revisao, false) as revisao_pendente
      from public.m2_predios p
      join public.m2_bairros b on b.id = p.bairro_id
      left join plantas pl on pl.predio_id = p.id
      left join vendas v on v.predio_id = p.id
      cross join termo t
     where (m2_listar_predios.bairro is null or p.bairro_id = m2_listar_predios.bairro)
       and (not coalesce(so_revisao, false) or coalesce(pl.revisao, false))
       and (t.texto is null or p.logradouro like '%' || t.texto || '%')
       and (t.numero is null or p.numero = t.numero or t.numero = any (p.numeros_imovel))
  )
  select f.id, f.logradouro, f.numero, f.bairro_id, f.bairro_nome, f.ano_construcao, f.total_unidades, f.qtd_plantas,
         f.pior_selo, f.vendas_janela, f.revisao_pendente, count(*) over () as total
    from filtrados f
   where m2_listar_predios.selo is null or f.pior_selo = m2_listar_predios.selo
   order by f.vendas_janela desc, f.logradouro, f.numero, f.id
   limit least(greatest(coalesce(limite, 50), 1), 100)
  offset greatest(coalesce(deslocamento, 0), 0);
$$;


ALTER FUNCTION "public"."m2_listar_predios"("bairro" integer, "selo" "public"."m2_selo_area", "so_revisao" boolean, "busca" "text", "janela_meses" integer, "limite" integer, "deslocamento" integer) OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."m2_vendas_consolidadas" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "transacao_apartamento_id" "uuid" NOT NULL,
    "transacoes_vagas_ids" "uuid"[] DEFAULT '{}'::"uuid"[] NOT NULL,
    "predio_id" "uuid" NOT NULL,
    "unidade_id" "uuid" NOT NULL,
    "planta_id" "uuid",
    "data_transacao" "date" NOT NULL,
    "valor_apartamento" numeric(14,2) NOT NULL,
    "valor_vagas" numeric(14,2) DEFAULT 0 NOT NULL,
    "valor_total" numeric(14,2) NOT NULL,
    "qtd_vagas_separadas" smallint DEFAULT 0 NOT NULL,
    "vagas_inclusas_area" smallint,
    "area_privativa" numeric(8,2),
    "selo_area" "public"."m2_selo_area" NOT NULL,
    "m2_privativo" numeric(10,2),
    "m2_iptu" numeric(10,2) NOT NULL,
    "fora_da_curva" boolean DEFAULT false NOT NULL,
    "marcado_manual" boolean DEFAULT false NOT NULL,
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    "atualizado_em" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."m2_vendas_consolidadas" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_marcar_outlier"("venda_id" "uuid", "fora_da_curva" boolean) RETURNS "public"."m2_vendas_consolidadas"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
#variable_conflict use_column
declare
  v_venda public.m2_vendas_consolidadas;
begin
  if not public.m2_eh_admin() then
    raise exception 'Acesso negado: só o admin marca venda fora da curva (seção 5).'
      using errcode = '42501';
  end if;
  if m2_marcar_outlier.fora_da_curva is null then
    raise exception 'Informe verdadeiro ou falso.' using errcode = '22023';
  end if;

  update public.m2_vendas_consolidadas v
     set fora_da_curva  = m2_marcar_outlier.fora_da_curva,
         marcado_manual = true
   where v.id = m2_marcar_outlier.venda_id
  returning v.* into v_venda;

  if not found then
    raise exception 'Venda não encontrada.' using errcode = 'P0002';
  end if;
  return v_venda;
end;
$$;


ALTER FUNCTION "public"."m2_marcar_outlier"("venda_id" "uuid", "fora_da_curva" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_marcar_planta_especial"("planta_id" "uuid", "especial" boolean) RETURNS "public"."m2_plantas"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
#variable_conflict use_column
declare
  v_planta public.m2_plantas;
begin
  if not public.m2_eh_admin() then
    raise exception 'Acesso negado: só o admin marca planta especial (seção 5).'
      using errcode = '42501';
  end if;
  if m2_marcar_planta_especial.especial is null then
    raise exception 'Informe verdadeiro ou falso.' using errcode = '22023';
  end if;

  update public.m2_plantas p
     set especial         = m2_marcar_planta_especial.especial,
         revisao_pendente = case when p.motivo_revisao = 'planta_especial' then false else p.revisao_pendente end,
         motivo_revisao   = case when p.motivo_revisao = 'planta_especial' then null else p.motivo_revisao end
   where p.id = m2_marcar_planta_especial.planta_id
  returning p.* into v_planta;

  if not found then
    raise exception 'Planta não encontrada.' using errcode = 'P0002';
  end if;
  return v_planta;
end;
$$;


ALTER FUNCTION "public"."m2_marcar_planta_especial"("planta_id" "uuid", "especial" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_mediana_bairro"("bairro_slug" "text", "janela_meses" integer, "quartos" integer) RETURNS TABLE("bairro" "text", "mediana_m2_privativo" numeric, "p25" numeric, "p75" numeric, "n_vendas" integer, "distribuicao_selos" "jsonb", "com_vagas_inclusas" integer)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  with b as (select id, nome from public.m2_bairros where slug = bairro_slug),
  validas as (
    select v.m2_privativo, v.selo_area, v.vagas_inclusas_area
      from public.m2_vendas_consolidadas v
      join public.m2_predios p on p.id = v.predio_id
      join b on b.id = p.bairro_id
      left join public.m2_plantas pl on pl.id = v.planta_id
     where v.data_transacao >= (current_date - make_interval(months => janela_meses))
       and not v.fora_da_curva
       and v.m2_privativo is not null
       and v.selo_area in ('estimada', 'indicativa', 'calibrada', 'confirmada')  -- regra 11.17: selo ≥ estimada
       and (m2_mediana_bairro.quartos is null or pl.quartos = m2_mediana_bairro.quartos)
  )
  select b.nome,
         round((select percentile_cont(0.5) within group (order by m2_privativo) from validas)::numeric),
         round((select percentile_cont(0.25) within group (order by m2_privativo) from validas)::numeric),
         round((select percentile_cont(0.75) within group (order by m2_privativo) from validas)::numeric),
         (select count(*)::integer from validas),
         coalesce((select jsonb_object_agg(selo_area, n) from (select selo_area::text, count(*) n from validas group by 1) s), '{}'::jsonb),
         (select count(*)::integer from validas where coalesce(vagas_inclusas_area, 0) > 0)
    from b;
$$;


ALTER FUNCTION "public"."m2_mediana_bairro"("bairro_slug" "text", "janela_meses" integer, "quartos" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_normalizar_endereco"("texto" "text") RETURNS "text"
    LANGUAGE "plpgsql" IMMUTABLE PARALLEL SAFE
    SET "search_path" TO ''
    AS $$
declare
  t text;
  abreviacao record;
begin
  if texto is null then
    return null;
  end if;
  -- Sem acento e em maiúsculas.
  t := upper(extensions.unaccent('extensions.unaccent'::regdictionary, texto));
  -- Sem pontuação: tudo que não é letra, dígito ou espaço vira espaço.
  t := regexp_replace(t, '[^A-Z0-9 ]', ' ', 'g');
  -- Espaços simples.
  t := btrim(regexp_replace(t, '\s+', ' ', 'g'));
  -- Abreviações da regra 11.5, só como palavra inteira (\m e \M são limites de palavra).
  for abreviacao in
    select * from (values
      ('R', 'RUA'), ('AV', 'AVENIDA'), ('AL', 'ALAMEDA'), ('PCA', 'PRACA'), ('DR', 'DOUTOR'),
      ('PROF', 'PROFESSOR'), ('CEL', 'CORONEL'), ('MIN', 'MINISTRO'), ('CAP', 'CAPITAO'),
      ('SEN', 'SENADOR'), ('VER', 'VEREADOR')
    ) as a (curta, longa)
  loop
    t := regexp_replace(t, '\m' || abreviacao.curta || '\M', abreviacao.longa, 'g');
  end loop;
  return t;
end;
$$;


ALTER FUNCTION "public"."m2_normalizar_endereco"("texto" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_ocorrencias_predio"("p_predio_id" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."m2_ocorrencias_predio"("p_predio_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_registra_calculo"("p_cliente_id" "uuid", "p_limite_basico" integer, "p_limite_pro" integer) RETURNS TABLE("permitido" boolean, "usados" integer, "limite" integer)
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."m2_registra_calculo"("p_cliente_id" "uuid", "p_limite_basico" integer, "p_limite_pro" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_registra_checkout"("p_assinatura_id" "uuid", "p_checkout_id" "text") RETURNS "void"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$
  update public.m2_assinaturas set asaas_checkout_id = p_checkout_id, atualizado_em = now()
   where id = p_assinatura_id and situacao = 'aguardando';
$$;


ALTER FUNCTION "public"."m2_registra_checkout"("p_assinatura_id" "uuid", "p_checkout_id" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_registra_cliente_oauth"("p_nome" "text", "p_redirect_uris" "text"[], "p_limite_hora" integer, "p_dias_sem_uso" integer) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('m2_registra_cliente_oauth'));
  delete from public.m2_oauth_clientes o
   where o.criado_em < now() - make_interval(days => p_dias_sem_uso)
     and not exists (select 1 from public.m2_oauth_codigos c where c.oauth_cliente_id = o.id)
     and not exists (select 1 from public.m2_tokens_mcp t where t.oauth_cliente_id = o.id);
  if (select count(*) from public.m2_oauth_clientes where criado_em > now() - interval '1 hour') >= p_limite_hora then
    return null;
  end if;
  insert into public.m2_oauth_clientes (nome, redirect_uris) values (p_nome, p_redirect_uris) returning id into v_id;
  return v_id;
end;
$$;


ALTER FUNCTION "public"."m2_registra_cliente_oauth"("p_nome" "text", "p_redirect_uris" "text"[], "p_limite_hora" integer, "p_dias_sem_uso" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_registra_teste_site"("p_ip_hash" "text", "p_predio_id" "uuid", "p_janela_dias" integer) RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_t public.m2_testes_site;
begin
  perform pg_advisory_xact_lock(hashtext(p_ip_hash));
  delete from public.m2_testes_site where criado_em < now() - make_interval(days => p_janela_dias);
  select * into v_t from public.m2_testes_site where ip_hash = p_ip_hash;
  if v_t.ip_hash is null then
    insert into public.m2_testes_site (ip_hash, predio_id) values (p_ip_hash, p_predio_id);
    return true;
  end if;
  return v_t.predio_id = p_predio_id;
end;
$$;


ALTER FUNCTION "public"."m2_registra_teste_site"("p_ip_hash" "text", "p_predio_id" "uuid", "p_janela_dias" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_relatorio_por_codigo"("p_codigo" "text") RETURNS TABLE("codigo" "text", "publico" "public"."m2_publico_relatorio", "unidade" "text", "preco_pedido" numeric, "preparado_para" "text", "corretor" "jsonb", "dados" "jsonb", "versao" smallint, "criado_em" timestamp with time zone)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select r.codigo, r.publico, r.unidade, r.preco_pedido, r.preparado_para, r.corretor, r.dados, r.versao, r.criado_em
    from public.m2_relatorios r
   where r.codigo = p_codigo and r.apagado_em is null;
$$;


ALTER FUNCTION "public"."m2_relatorio_por_codigo"("p_codigo" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_relatorios_do_cliente"("p_cliente_id" "uuid", "p_limite" integer) RETURNS TABLE("codigo" "text", "endereco" "text", "publico" "public"."m2_publico_relatorio", "preparado_para" "text", "criado_em" timestamp with time zone)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select r.codigo, r.dados #>> '{imovel,endereco}', r.publico, r.preparado_para, r.criado_em
    from public.m2_relatorios r
   where r.cliente_id = p_cliente_id and r.apagado_em is null
   order by r.criado_em desc
   limit p_limite;
$$;


ALTER FUNCTION "public"."m2_relatorios_do_cliente"("p_cliente_id" "uuid", "p_limite" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_salva_corretor"("p_cliente_id" "uuid", "p_nome" "text", "p_creci" "text", "p_creci_uf" "text", "p_telefone" "text", "p_quer_premium" boolean) RETURNS "void"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$
  update public.m2_clientes
     set nome = p_nome, creci = p_creci, creci_uf = p_creci_uf, telefone = p_telefone,
         quer_premium_em = case when p_quer_premium then coalesce(quer_premium_em, now()) else null end,
         atualizado_em = now()
   where id = p_cliente_id;
$$;


ALTER FUNCTION "public"."m2_salva_corretor"("p_cliente_id" "uuid", "p_nome" "text", "p_creci" "text", "p_creci_uf" "text", "p_telefone" "text", "p_quer_premium" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_substituir_fatores_referencia"("linhas" "jsonb") RETURNS integer
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  v_inseridos integer;
begin
  delete from public.m2_fatores_referencia where true;
  insert into public.m2_fatores_referencia
         (bairro_id, decada_construcao, vagas_cadastro_proprio, fator_mediano, fator_p25, fator_p75, qtd_plantas, calculado_em)
  select x.bairro_id, x.decada_construcao, x.vagas_cadastro_proprio, x.fator_mediano, x.fator_p25, x.fator_p75, x.qtd_plantas, now()
    from jsonb_to_recordset(m2_substituir_fatores_referencia.linhas) as x(
           bairro_id smallint, decada_construcao smallint, vagas_cadastro_proprio boolean,
           fator_mediano numeric, fator_p25 numeric, fator_p75 numeric, qtd_plantas integer);
  get diagnostics v_inseridos = row_count;
  return v_inseridos;
end;
$$;


ALTER FUNCTION "public"."m2_substituir_fatores_referencia"("linhas" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_troca_codigo_oauth"("p_codigo_hash" "text", "p_oauth_cliente_id" "uuid", "p_redirect_uri" "text", "p_challenge_do_verifier" "text", "p_token_hash" "text", "p_token_prefixo" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_c public.m2_oauth_codigos;
  v_token uuid;
begin
  select * into v_c from public.m2_oauth_codigos where codigo_hash = p_codigo_hash for update;
  if v_c.codigo_hash is null then
    return null;
  end if;
  if v_c.usado_em is not null then
    update public.m2_tokens_mcp set revogado_em = now() where id = v_c.token_id and revogado_em is null;
    return null;
  end if;
  if v_c.expira_em <= now()
     or v_c.oauth_cliente_id <> p_oauth_cliente_id
     or v_c.redirect_uri is distinct from p_redirect_uri
     or v_c.code_challenge is distinct from p_challenge_do_verifier then
    return null;
  end if;
  if exists (select 1 from public.m2_clientes where id = v_c.cliente_id and bloqueado_em is not null) then
    return null;
  end if;
  insert into public.m2_tokens_mcp (cliente_id, oauth_cliente_id, prefixo, hash_token)
  values (v_c.cliente_id, p_oauth_cliente_id, p_token_prefixo, p_token_hash)
  returning id into v_token;
  update public.m2_oauth_codigos set usado_em = now(), token_id = v_token where codigo_hash = p_codigo_hash;
  return v_c.cliente_id;
end;
$$;


ALTER FUNCTION "public"."m2_troca_codigo_oauth"("p_codigo_hash" "text", "p_oauth_cliente_id" "uuid", "p_redirect_uri" "text", "p_challenge_do_verifier" "text", "p_token_hash" "text", "p_token_prefixo" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_ultimas_execucoes"() RETURNS TABLE("rotina" "text", "status" "public"."m2_status_execucao", "iniciada_em" timestamp with time zone, "concluida_em" timestamp with time zone, "linhas_lidas" integer, "linhas_gravadas" integer, "mensagem_erro" "text")
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select distinct on (e.rotina)
         e.rotina, e.status, e.iniciada_em, e.concluida_em, e.linhas_lidas, e.linhas_gravadas, e.mensagem_erro
    from public.m2_execucoes_ingestao e
   order by e.rotina, e.iniciada_em desc, e.id;
$$;


ALTER FUNCTION "public"."m2_ultimas_execucoes"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_unidades_por_sql"("sqls" "text"[]) RETURNS TABLE("sql" "text", "unidade_id" "uuid", "predio_id" "uuid", "bairro_id" smallint)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select u.sql::text, u.id, u.predio_id, p.bairro_id
  from public.m2_unidades u
  join public.m2_predios p on p.id = u.predio_id
  where u.sql = any (sqls::char(11)[]);
$$;


ALTER FUNCTION "public"."m2_unidades_por_sql"("sqls" "text"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_usa_token_mcp"("p_hash" "text", "p_por_minuto_basico" integer, "p_por_dia_basico" integer, "p_por_minuto_pro" integer, "p_por_dia_pro" integer) RETURNS TABLE("token_id" "uuid", "permitido" boolean, "espera_s" integer)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_token uuid;
  v_cliente uuid;
  v_categoria public.m2_categoria_cliente;
  v_por_minuto integer;
  v_por_dia integer;
  v_minuto timestamptz := date_trunc('minute', now());
  v_no_minuto integer;
  v_no_dia integer;
  v_mais_antiga timestamptz;
begin
  select t.id, t.cliente_id into v_token, v_cliente
    from public.m2_tokens_mcp t join public.m2_clientes c on c.id = t.cliente_id
   where t.hash_token = p_hash and t.revogado_em is null and c.bloqueado_em is null;
  if v_token is null then
    return;
  end if;
  perform pg_advisory_xact_lock(hashtext(v_cliente::text));
  -- 8.27: a assinatura em dia vale como Pro.
  v_categoria := public.m2_categoria_efetiva(v_cliente);
  -- 8.18: Admin não passa pelo limite; Básico e Pro usam o teto da categoria.
  if v_categoria <> 'admin' then
    v_por_minuto := case v_categoria when 'pro' then p_por_minuto_pro else p_por_minuto_basico end;
    v_por_dia    := case v_categoria when 'pro' then p_por_dia_pro    else p_por_dia_basico    end;
    -- 11.22: o uso é da conta: soma todos os tokens dela (m2_tokens_mcp_cliente_idx).
    select coalesce(sum(u.chamadas) filter (where u.janela = v_minuto), 0),
           coalesce(sum(u.chamadas), 0),
           min(u.janela)
      into v_no_minuto, v_no_dia, v_mais_antiga
      from public.m2_uso_mcp u join public.m2_tokens_mcp t on t.id = u.token_id
     where t.cliente_id = v_cliente and u.janela > now() - interval '24 hours';
    if v_no_dia >= v_por_dia then
      return query select v_token, false, greatest(1, ceil(extract(epoch from (v_mais_antiga + interval '24 hours' + interval '1 minute' - now())))::integer);
      return;
    end if;
    if v_no_minuto >= v_por_minuto then
      return query select v_token, false, greatest(1, ceil(extract(epoch from (v_minuto + interval '1 minute' - now())))::integer);
      return;
    end if;
  end if;
  insert into public.m2_uso_mcp as u (token_id, janela, chamadas) values (v_token, v_minuto, 1)
  on conflict on constraint m2_uso_mcp_pkey do update set chamadas = u.chamadas + 1;
  update public.m2_tokens_mcp set ultimo_uso_em = now() where id = v_token;
  delete from public.m2_uso_mcp where m2_uso_mcp.token_id = v_token and janela < now() - interval '2 days';
  return query select v_token, true, 0;
end;
$$;


ALTER FUNCTION "public"."m2_usa_token_mcp"("p_hash" "text", "p_por_minuto_basico" integer, "p_por_dia_basico" integer, "p_por_minuto_pro" integer, "p_por_dia_pro" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_vendas_remover_obsoletas"("manter" "uuid"[]) RETURNS integer
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  v_apagadas integer;
begin
  delete from public.m2_vendas_consolidadas v
   where not v.marcado_manual
     and not (v.transacao_apartamento_id = any (m2_vendas_remover_obsoletas.manter));
  get diagnostics v_apagadas = row_count;
  return v_apagadas;
end;
$$;


ALTER FUNCTION "public"."m2_vendas_remover_obsoletas"("manter" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."m2_vizinhanca_predio"("p_predio_id" "uuid", "p_raio_escolas_m" integer, "p_raio_comercio_m" integer, "p_escolas_listadas" integer, "p_comercios_listados" integer DEFAULT 0) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."m2_vizinhanca_predio"("p_predio_id" "uuid", "p_raio_escolas_m" integer, "p_raio_comercio_m" integer, "p_escolas_listadas" integer, "p_comercios_listados" integer) OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."m2_assinaturas" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "cliente_id" "uuid" NOT NULL,
    "situacao" "public"."m2_situacao_assinatura" DEFAULT 'aguardando'::"public"."m2_situacao_assinatura" NOT NULL,
    "valor" numeric(10,2) NOT NULL,
    "asaas_checkout_id" "text",
    "asaas_assinatura_id" "text",
    "asaas_cliente_id" "text",
    "pago_ate" "date",
    "pro_ate" timestamp with time zone,
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    "atualizado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    "cancelada_em" timestamp with time zone,
    CONSTRAINT "m2_assinaturas_valor_check" CHECK (("valor" > (0)::numeric))
);


ALTER TABLE "public"."m2_assinaturas" OWNER TO "postgres";


COMMENT ON TABLE "public"."m2_assinaturas" IS 'Assinaturas do Pro pelo Asaas (8.27; regra 11.30). pro_ate: até quando a conta é Pro por esta assinatura (pago_ate + carência; sem carência depois de cancelada). Sem dados do cartão nem do pagador.';



CREATE TABLE IF NOT EXISTS "public"."m2_bairros" (
    "id" smallint NOT NULL,
    "nome" "text" NOT NULL,
    "slug" "text" NOT NULL,
    "prefixos_cep" "text"[] NOT NULL,
    "padroes_nome" "text"[] NOT NULL,
    "ativo" boolean DEFAULT true NOT NULL,
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    "atualizado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    "quadras" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    CONSTRAINT "m2_bairros_slug_formato" CHECK (("slug" ~ '^[a-z0-9-]+$'::"text"))
);


ALTER TABLE "public"."m2_bairros" OWNER TO "postgres";


COMMENT ON COLUMN "public"."m2_bairros"."quadras" IS 'Regra 11.2, passo 5: quadras ("setor-quadra", ex. 024-059) do bairro, usadas só quando campo e votos não decidem.';



ALTER TABLE "public"."m2_bairros" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."m2_bairros_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."m2_calculos" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "cliente_id" "uuid" NOT NULL,
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."m2_calculos" OWNER TO "postgres";


COMMENT ON TABLE "public"."m2_calculos" IS 'Cálculos da calculadora de venda (8.38; regra 11.34), só para a cota do mês: a conta e a hora. Só o servidor lê e grava.';



CREATE TABLE IF NOT EXISTS "public"."m2_calibracoes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "planta_id" "uuid" NOT NULL,
    "area_privativa" numeric(8,2),
    "vagas_inclusas" smallint,
    "fator" numeric(5,3),
    "selo" "public"."m2_selo_area" NOT NULL,
    "fonte" "public"."m2_fonte_dado" NOT NULL,
    "anuncios_ids" "uuid"[] DEFAULT '{}'::"uuid"[] NOT NULL,
    "editais_ids" "uuid"[] DEFAULT '{}'::"uuid"[] NOT NULL,
    "observacao" "text",
    "autor" "text" NOT NULL,
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."m2_calibracoes" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."m2_cargas_vizinhanca" (
    "fonte" "public"."m2_fonte_vizinhanca" NOT NULL,
    "carga" "uuid" NOT NULL,
    "referencia" "text" NOT NULL,
    "linhas" integer NOT NULL,
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    "atualizado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    "registros" integer,
    CONSTRAINT "m2_cargas_vizinhanca_linhas_check" CHECK (("linhas" >= 0)),
    CONSTRAINT "m2_cargas_vizinhanca_registros_check" CHECK (("registros" >= 0))
);


ALTER TABLE "public"."m2_cargas_vizinhanca" OWNER TO "postgres";


COMMENT ON TABLE "public"."m2_cargas_vizinhanca" IS 'Carga ativa das escolas e do comércio perto do prédio (regra 11.27; épico 8.23).';



COMMENT ON COLUMN "public"."m2_cargas_vizinhanca"."registros" IS 'Registros da fonte usados na carga; nas ocorrências, as da janela perto dos prédios, crimes e celulares somados (regra 11.28; épico 8.24).';



CREATE TABLE IF NOT EXISTS "public"."m2_censo_setores" (
    "cd_setor" character(15) NOT NULL,
    "latitude" numeric(9,6),
    "longitude" numeric(9,6),
    "moradores" integer,
    "domicilios" integer,
    "domicilios_ocupados" integer,
    "apartamentos" integer,
    "moradores_ate_14" integer,
    "moradores_60_mais" integer,
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    "atualizado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "m2_censo_setores_apartamentos_check" CHECK (("apartamentos" >= 0)),
    CONSTRAINT "m2_censo_setores_cd_setor_check" CHECK (("cd_setor" ~ '^[0-9]{15}$'::"text")),
    CONSTRAINT "m2_censo_setores_centro_completo" CHECK ((("latitude" IS NULL) = ("longitude" IS NULL))),
    CONSTRAINT "m2_censo_setores_domicilios_check" CHECK (("domicilios" >= 0)),
    CONSTRAINT "m2_censo_setores_domicilios_ocupados_check" CHECK (("domicilios_ocupados" >= 0)),
    CONSTRAINT "m2_censo_setores_latitude_check" CHECK ((("latitude" >= ('-90'::integer)::numeric) AND ("latitude" <= (90)::numeric))),
    CONSTRAINT "m2_censo_setores_longitude_check" CHECK ((("longitude" >= ('-180'::integer)::numeric) AND ("longitude" <= (180)::numeric))),
    CONSTRAINT "m2_censo_setores_moradores_60_mais_check" CHECK (("moradores_60_mais" >= 0)),
    CONSTRAINT "m2_censo_setores_moradores_ate_14_check" CHECK (("moradores_ate_14" >= 0)),
    CONSTRAINT "m2_censo_setores_moradores_check" CHECK (("moradores" >= 0))
);


ALTER TABLE "public"."m2_censo_setores" OWNER TO "postgres";


COMMENT ON TABLE "public"."m2_censo_setores" IS 'Setores censitários de São Paulo com centro e agregados do Censo 2022 (IBGE), usados no entorno do prédio (regra 11.26; épico 8.22).';



CREATE TABLE IF NOT EXISTS "public"."m2_chaves_api" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "nome" "text" NOT NULL,
    "prefixo" character(8) NOT NULL,
    "hash_chave" "text" NOT NULL,
    "ativa" boolean DEFAULT true NOT NULL,
    "ultimo_uso_em" timestamp with time zone,
    "criada_por" "uuid" NOT NULL,
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    "atualizado_em" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."m2_chaves_api" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."m2_clientes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "google_sub" "text" NOT NULL,
    "email" "text" NOT NULL,
    "bloqueado_em" timestamp with time zone,
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    "atualizado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    "categoria" "public"."m2_categoria_cliente" DEFAULT 'basico'::"public"."m2_categoria_cliente" NOT NULL,
    "nome" "text",
    "creci" "text",
    "creci_uf" "text",
    "telefone" "text",
    "quer_premium_em" timestamp with time zone,
    CONSTRAINT "m2_clientes_creci_check" CHECK ((("creci" IS NULL) OR ("creci" ~ '^[0-9]{1,7}(-[FJ])?$'::"text"))),
    CONSTRAINT "m2_clientes_creci_uf_check" CHECK ((("creci_uf" IS NULL) OR ("creci_uf" ~ '^[A-Z]{2}$'::"text"))),
    CONSTRAINT "m2_clientes_nome_check" CHECK ((("nome" IS NULL) OR (("char_length"("btrim"("nome")) >= 3) AND ("char_length"("btrim"("nome")) <= 80)))),
    CONSTRAINT "m2_clientes_telefone_check" CHECK ((("telefone" IS NULL) OR ("telefone" ~ '^[0-9]{10,11}$'::"text")))
);


ALTER TABLE "public"."m2_clientes" OWNER TO "postgres";


COMMENT ON COLUMN "public"."m2_clientes"."nome" IS 'Nome do corretor, como aparece no relatório (8.26).';



COMMENT ON COLUMN "public"."m2_clientes"."creci" IS 'Número do CRECI informado pelo corretor, sem conferência (8.26); ex.: 123456-F.';



COMMENT ON COLUMN "public"."m2_clientes"."creci_uf" IS 'UF do CRECI (8.26).';



COMMENT ON COLUMN "public"."m2_clientes"."telefone" IS 'Telefone do corretor só com dígitos, DDD incluído (8.26).';



COMMENT ON COLUMN "public"."m2_clientes"."quer_premium_em" IS 'Quando entrou na lista de espera do Premium (8.26); nulo se não quer aviso.';



CREATE TABLE IF NOT EXISTS "public"."m2_cobertura_bairros" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "bairro_id" smallint NOT NULL,
    "calculado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    "vendas_24m" integer NOT NULL,
    "vendas_confirmada" integer NOT NULL,
    "vendas_calibrada" integer NOT NULL,
    "vendas_indicativa" integer NOT NULL,
    "vendas_estimada" integer NOT NULL,
    "vendas_sem_dado" integer NOT NULL,
    "pct_cobertura" numeric(5,1) NOT NULL,
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."m2_cobertura_bairros" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."m2_comercios" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "carga" "uuid" NOT NULL,
    "grupo" "public"."m2_grupo_comercio" NOT NULL,
    "latitude" numeric(9,6) NOT NULL,
    "longitude" numeric(9,6) NOT NULL,
    "metodo" "public"."m2_censo_metodo" NOT NULL,
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    "nome" "text",
    CONSTRAINT "m2_comercios_latitude_check" CHECK ((("latitude" >= ('-90'::integer)::numeric) AND ("latitude" <= (90)::numeric))),
    CONSTRAINT "m2_comercios_longitude_check" CHECK ((("longitude" >= ('-180'::integer)::numeric) AND ("longitude" <= (180)::numeric))),
    CONSTRAINT "m2_comercios_nome_check" CHECK ((("nome" IS NULL) OR ("btrim"("nome") <> ''::"text")))
);


ALTER TABLE "public"."m2_comercios" OWNER TO "postgres";


COMMENT ON TABLE "public"."m2_comercios" IS 'Estabelecimentos ativos do CNPJ (Receita) em cinco grupos: grupo, posição e nome fantasia de empresa que não é de uma pessoa só; sem CNPJ nem razão social (regra 11.27; épicos 8.23 e 8.25).';



COMMENT ON COLUMN "public"."m2_comercios"."nome" IS 'Nome fantasia da Receita; nulo se vazio ou se a firma é de uma pessoa só (MEI, empresário individual, EIRELI). Regra 11.27, passo 4; épico 8.25.';



CREATE TABLE IF NOT EXISTS "public"."m2_contas_internas" (
    "cliente_id" "uuid" NOT NULL,
    "motivo" "text" DEFAULT 'time'::"text" NOT NULL,
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "m2_contas_internas_motivo_check" CHECK ((("length"("motivo") >= 1) AND ("length"("motivo") <= 120)))
);


ALTER TABLE "public"."m2_contas_internas" OWNER TO "postgres";


COMMENT ON TABLE "public"."m2_contas_internas" IS 'Contas do próprio time, fora das contagens de m2_uso_resumo e m2_uso_bairros. Só o service role lê e grava.';



CREATE TABLE IF NOT EXISTS "public"."m2_escolas" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "carga" "uuid" NOT NULL,
    "co_entidade" integer NOT NULL,
    "nome" "text" NOT NULL,
    "rede" "public"."m2_rede_escola" NOT NULL,
    "infantil" boolean NOT NULL,
    "fundamental" boolean NOT NULL,
    "medio" boolean NOT NULL,
    "latitude" numeric(9,6) NOT NULL,
    "longitude" numeric(9,6) NOT NULL,
    "metodo" "public"."m2_censo_metodo" NOT NULL,
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "m2_escolas_latitude_check" CHECK ((("latitude" >= ('-90'::integer)::numeric) AND ("latitude" <= (90)::numeric))),
    CONSTRAINT "m2_escolas_longitude_check" CHECK ((("longitude" >= ('-180'::integer)::numeric) AND ("longitude" <= (180)::numeric)))
);


ALTER TABLE "public"."m2_escolas" OWNER TO "postgres";


COMMENT ON TABLE "public"."m2_escolas" IS 'Escolas de educação básica do Censo Escolar (INEP), localizadas pelo CNEFE 2022 (regra 11.27; épico 8.23).';



CREATE TABLE IF NOT EXISTS "public"."m2_eventos_asaas" (
    "id" "text" NOT NULL,
    "tipo" "text" NOT NULL,
    "checkout_id" "text",
    "assinatura_asaas_id" "text",
    "cliente_asaas_id" "text",
    "referencia" "text",
    "vencimento" "date",
    "assinatura_id" "uuid",
    "resultado" "text",
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."m2_eventos_asaas" OWNER TO "postgres";


COMMENT ON TABLE "public"."m2_eventos_asaas" IS 'Eventos recebidos do webhook do Asaas (8.27), pelo id, para não aplicar duas vezes. resultado: aplicado, sem_assinatura ou ignorado.';



CREATE TABLE IF NOT EXISTS "public"."m2_execucoes_ingestao" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "fonte" "public"."m2_fonte_dado" NOT NULL,
    "rotina" "text" NOT NULL,
    "referencia" "text",
    "arquivo_url" "text",
    "arquivo_hash" "text",
    "caminho_storage" "text",
    "status" "public"."m2_status_execucao" DEFAULT 'em_andamento'::"public"."m2_status_execucao" NOT NULL,
    "linhas_lidas" integer DEFAULT 0 NOT NULL,
    "linhas_gravadas" integer DEFAULT 0 NOT NULL,
    "linhas_descartadas" integer DEFAULT 0 NOT NULL,
    "mensagem_erro" "text",
    "iniciada_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    "concluida_em" timestamp with time zone,
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    "atualizado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    "creditos_firecrawl" integer
);


ALTER TABLE "public"."m2_execucoes_ingestao" OWNER TO "postgres";


COMMENT ON COLUMN "public"."m2_execucoes_ingestao"."creditos_firecrawl" IS 'Créditos do Firecrawl gastos na execução (8.20; regra 11.24). Nulo nas rotinas que não usam o Firecrawl.';



CREATE TABLE IF NOT EXISTS "public"."m2_fatores_referencia" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "bairro_id" smallint,
    "decada_construcao" smallint,
    "vagas_cadastro_proprio" boolean NOT NULL,
    "fator_mediano" numeric(5,3) NOT NULL,
    "fator_p25" numeric(5,3) NOT NULL,
    "fator_p75" numeric(5,3) NOT NULL,
    "qtd_plantas" integer NOT NULL,
    "calculado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    "atualizado_em" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."m2_fatores_referencia" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."m2_fila_calibracao" (
    "predio_id" "uuid" NOT NULL,
    "cliente_id" "uuid",
    "status" "text" DEFAULT 'na_fila'::"text" NOT NULL,
    "entrou_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    "coletado_em" timestamp with time zone,
    "execucao_id" "uuid",
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    "atualizado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "m2_fila_calibracao_status_check" CHECK (("status" = ANY (ARRAY['na_fila'::"text", 'coletando'::"text", 'coletado'::"text"])))
);


ALTER TABLE "public"."m2_fila_calibracao" OWNER TO "postgres";


COMMENT ON TABLE "public"."m2_fila_calibracao" IS 'Fila de calibração sob demanda (regra 11.24; épico 8.20): prédios consultados pelo MCP com área estimada.';



CREATE TABLE IF NOT EXISTS "public"."m2_ipca" (
    "mes" "date" NOT NULL,
    "variacao_pct" numeric(8,4) NOT NULL,
    "indice" numeric(14,6) NOT NULL,
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    "atualizado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "m2_ipca_indice_check" CHECK (("indice" > (0)::numeric)),
    CONSTRAINT "m2_ipca_mes_check" CHECK ((EXTRACT("day" FROM "mes") = (1)::numeric))
);


ALTER TABLE "public"."m2_ipca" OWNER TO "postgres";


COMMENT ON TABLE "public"."m2_ipca" IS 'IPCA mensal (SGS 433 do Banco Central) e o índice encadeado usado para corrigir valores das vendas (regra 11.25; épico 8.21).';



CREATE TABLE IF NOT EXISTS "public"."m2_oauth_clientes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "nome" "text" NOT NULL,
    "redirect_uris" "text"[] NOT NULL,
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."m2_oauth_clientes" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."m2_oauth_codigos" (
    "codigo_hash" "text" NOT NULL,
    "oauth_cliente_id" "uuid" NOT NULL,
    "cliente_id" "uuid" NOT NULL,
    "redirect_uri" "text" NOT NULL,
    "code_challenge" "text" NOT NULL,
    "expira_em" timestamp with time zone NOT NULL,
    "usado_em" timestamp with time zone,
    "token_id" "uuid",
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."m2_oauth_codigos" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."m2_ocorrencias_predio" (
    "carga" "uuid" NOT NULL,
    "predio_id" "uuid" NOT NULL,
    "roubos" integer NOT NULL,
    "furtos" integer NOT NULL,
    "roubos_veiculo" integer NOT NULL,
    "furtos_veiculo" integer NOT NULL,
    "roubos_celular" integer NOT NULL,
    "furtos_celular" integer NOT NULL,
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "m2_ocorrencias_predio_furtos_celular_check" CHECK (("furtos_celular" >= 0)),
    CONSTRAINT "m2_ocorrencias_predio_furtos_check" CHECK (("furtos" >= 0)),
    CONSTRAINT "m2_ocorrencias_predio_furtos_veiculo_check" CHECK (("furtos_veiculo" >= 0)),
    CONSTRAINT "m2_ocorrencias_predio_roubos_celular_check" CHECK (("roubos_celular" >= 0)),
    CONSTRAINT "m2_ocorrencias_predio_roubos_check" CHECK (("roubos" >= 0)),
    CONSTRAINT "m2_ocorrencias_predio_roubos_veiculo_check" CHECK (("roubos_veiculo" >= 0))
);


ALTER TABLE "public"."m2_ocorrencias_predio" OWNER TO "postgres";


COMMENT ON TABLE "public"."m2_ocorrencias_predio" IS 'Boletins de roubo e furto da SSP-SP a até 500 m do prédio nos últimos 12 meses publicados, só a contagem (regra 11.28; épico 8.24).';



CREATE TABLE IF NOT EXISTS "public"."m2_perfis" (
    "id" "uuid" NOT NULL,
    "email" "text" NOT NULL,
    "papel" "public"."m2_papel_usuario" DEFAULT 'admin'::"public"."m2_papel_usuario" NOT NULL,
    "ativo" boolean DEFAULT true NOT NULL,
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    "atualizado_em" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."m2_perfis" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."m2_predios" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "chave_predio" "text" NOT NULL,
    "setor" character(3) NOT NULL,
    "quadra" character(3) NOT NULL,
    "numero_condominio" "text" NOT NULL,
    "bairro_id" smallint NOT NULL,
    "logradouro" "text" NOT NULL,
    "numero" integer,
    "cep" character(8) NOT NULL,
    "ano_construcao" smallint,
    "qtd_pavimentos" smallint,
    "padrao_iptu" "text",
    "total_unidades_residenciais" integer DEFAULT 0 NOT NULL,
    "vagas_cadastro_proprio" boolean DEFAULT false NOT NULL,
    "fator_predio" numeric(5,3),
    "prioridade_coleta" integer DEFAULT 0 NOT NULL,
    "ultima_coleta_em" timestamp with time zone,
    "ultima_coleta_leilao_em" timestamp with time zone,
    "exercicio_iptu" smallint NOT NULL,
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    "atualizado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    "numeros_imovel" integer[] DEFAULT '{}'::integer[] NOT NULL,
    "busca_nome_em" timestamp with time zone,
    "censo_setor" character(15),
    "censo_metodo" "public"."m2_censo_metodo",
    "latitude" numeric(9,6),
    "longitude" numeric(9,6),
    CONSTRAINT "m2_predios_censo_completo" CHECK (((("censo_setor" IS NULL) AND ("censo_metodo" IS NULL) AND ("latitude" IS NULL) AND ("longitude" IS NULL)) OR (("censo_setor" IS NOT NULL) AND ("censo_metodo" IS NOT NULL) AND ("latitude" IS NOT NULL) AND ("longitude" IS NOT NULL)))),
    CONSTRAINT "m2_predios_latitude_check" CHECK ((("latitude" >= ('-90'::integer)::numeric) AND ("latitude" <= (90)::numeric))),
    CONSTRAINT "m2_predios_longitude_check" CHECK ((("longitude" >= ('-180'::integer)::numeric) AND ("longitude" <= (180)::numeric)))
);


ALTER TABLE "public"."m2_predios" OWNER TO "postgres";


COMMENT ON COLUMN "public"."m2_predios"."busca_nome_em" IS 'Épico 8.16 / regra 11.13: quando a coleta fez a busca pelo nome do condomínio (uma vez por prédio com planta indicativa).';



COMMENT ON COLUMN "public"."m2_predios"."censo_setor" IS 'Épico 8.22 / regra 11.26: setor censitário do prédio (Censo 2022), achado pelo CNEFE.';



COMMENT ON COLUMN "public"."m2_predios"."censo_metodo" IS 'Épico 8.22 / regra 11.26: como o setor foi achado (endereco, numero_vizinho, logradouro ou cep).';



CREATE TABLE IF NOT EXISTS "public"."m2_predios_conferidos" (
    "predio_id" "uuid" NOT NULL,
    "nome" "text" NOT NULL,
    "autoria" "text" NOT NULL,
    "ano_inicio" integer NOT NULL,
    "ano_fim" integer,
    "fonte" "text" NOT NULL,
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    "atualizado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "m2_predios_conferidos_ano_inicio_check" CHECK ((("ano_inicio" >= 1800) AND ("ano_inicio" <= 2100))),
    CONSTRAINT "m2_predios_conferidos_autoria_check" CHECK (("btrim"("autoria") <> ''::"text")),
    CONSTRAINT "m2_predios_conferidos_check" CHECK (((("ano_fim" >= 1800) AND ("ano_fim" <= 2100)) AND ("ano_fim" >= "ano_inicio"))),
    CONSTRAINT "m2_predios_conferidos_fonte_check" CHECK (("btrim"("fonte") <> ''::"text")),
    CONSTRAINT "m2_predios_conferidos_nome_check" CHECK (("btrim"("nome") <> ''::"text"))
);


ALTER TABLE "public"."m2_predios_conferidos" OWNER TO "postgres";


COMMENT ON TABLE "public"."m2_predios_conferidos" IS 'Nome, autoria e anos da obra conferidos em fonte citada; valem no lugar do nome dos anúncios e do ano do IPTU na ficha, na história e no relatório (regra 11.31; épico 8.35).';



CREATE TABLE IF NOT EXISTS "public"."m2_relatorios" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "codigo" "text" NOT NULL,
    "cliente_id" "uuid" NOT NULL,
    "predio_id" "uuid" NOT NULL,
    "planta_id" "uuid",
    "unidade" "text",
    "publico" "public"."m2_publico_relatorio" NOT NULL,
    "preco_pedido" numeric(14,2),
    "preparado_para" "text",
    "corretor" "jsonb" NOT NULL,
    "dados" "jsonb" NOT NULL,
    "versao" smallint DEFAULT 1 NOT NULL,
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    "apagado_em" timestamp with time zone,
    CONSTRAINT "m2_relatorios_codigo_check" CHECK (("codigo" ~ '^[A-Za-z0-9_-]{22}$'::"text")),
    CONSTRAINT "m2_relatorios_preco_pedido_check" CHECK ((("preco_pedido" IS NULL) OR ("preco_pedido" > (0)::numeric))),
    CONSTRAINT "m2_relatorios_preparado_para_check" CHECK ((("preparado_para" IS NULL) OR (("char_length"("btrim"("preparado_para")) >= 1) AND ("char_length"("btrim"("preparado_para")) <= 40)))),
    CONSTRAINT "m2_relatorios_unidade_check" CHECK ((("unidade" IS NULL) OR (("char_length"("btrim"("unidade")) >= 1) AND ("char_length"("btrim"("unidade")) <= 20))))
);


ALTER TABLE "public"."m2_relatorios" OWNER TO "postgres";


COMMENT ON TABLE "public"."m2_relatorios" IS 'Relatórios do imóvel gerados pelo corretor (8.26; regra 11.29): a foto dos números na geração, aberta por /r/<codigo>. Só o servidor lê e grava.';



CREATE TABLE IF NOT EXISTS "public"."m2_testes_site" (
    "ip_hash" "text" NOT NULL,
    "predio_id" "uuid" NOT NULL,
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."m2_testes_site" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."m2_tokens_mcp" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "cliente_id" "uuid" NOT NULL,
    "oauth_cliente_id" "uuid",
    "prefixo" "text" NOT NULL,
    "hash_token" "text" NOT NULL,
    "revogado_em" timestamp with time zone,
    "ultimo_uso_em" timestamp with time zone,
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    "ui_cliente" "text",
    CONSTRAINT "m2_tokens_mcp_ui_cliente_check" CHECK ((("ui_cliente" IS NULL) OR ("ui_cliente" = ANY (ARRAY['sim'::"text", 'nao'::"text"]))))
);


ALTER TABLE "public"."m2_tokens_mcp" OWNER TO "postgres";


COMMENT ON COLUMN "public"."m2_tokens_mcp"."ui_cliente" IS 'Se o assistente deste token mostra formulário (MCP Apps): sim, nao ou nulo (8.26).';



CREATE TABLE IF NOT EXISTS "public"."m2_tombamentos_predio" (
    "carga" "uuid" NOT NULL,
    "predio_id" "uuid" NOT NULL,
    "identificador" integer NOT NULL,
    "situacao" "text" NOT NULL,
    "conpresp_resolucao" "text",
    "conpresp_ano" integer,
    "condephaat_resolucao" "text",
    "condephaat_ano" integer,
    "iphan_resolucao" "text",
    "iphan_ano" integer,
    "link" "text",
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "m2_tombamentos_predio_condephaat_ano_check" CHECK ((("condephaat_ano" >= 1900) AND ("condephaat_ano" <= 2100))),
    CONSTRAINT "m2_tombamentos_predio_conpresp_ano_check" CHECK ((("conpresp_ano" >= 1900) AND ("conpresp_ano" <= 2100))),
    CONSTRAINT "m2_tombamentos_predio_iphan_ano_check" CHECK ((("iphan_ano" >= 1900) AND ("iphan_ano" <= 2100))),
    CONSTRAINT "m2_tombamentos_predio_situacao_check" CHECK (("situacao" = ANY (ARRAY['TOMBADO'::"text", 'APT'::"text", 'APT / ESTUDO'::"text"])))
);


ALTER TABLE "public"."m2_tombamentos_predio" OWNER TO "postgres";


COMMENT ON TABLE "public"."m2_tombamentos_predio" IS 'Registros da camada de bens tombados do GeoSampa que casam com o prédio por setor, quadra e condomínio (regra 11.32; épico 8.35).';



CREATE TABLE IF NOT EXISTS "public"."m2_transacoes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "hash_linha" "text" NOT NULL,
    "execucao_id" "uuid" NOT NULL,
    "sql" character(11) NOT NULL,
    "unidade_id" "uuid",
    "predio_id" "uuid",
    "bairro_id" smallint NOT NULL,
    "origem_bairro" "public"."m2_origem_bairro" NOT NULL,
    "logradouro" "text" NOT NULL,
    "numero" integer,
    "complemento" "text",
    "cep" character(8),
    "natureza" "text" NOT NULL,
    "eh_compra_venda" boolean NOT NULL,
    "data_transacao" "date" NOT NULL,
    "mes_referencia" "date" NOT NULL,
    "valor_declarado" numeric(14,2) NOT NULL,
    "valor_venal_referencia" numeric(14,2),
    "base_calculo" numeric(14,2),
    "proporcao_transmitida" numeric(6,4),
    "tipo_financiamento" "text",
    "valor_financiado" numeric(14,2) DEFAULT 0 NOT NULL,
    "cartorio" "text",
    "matricula" "text",
    "uso_iptu_guia" "text",
    "area_construida_guia" numeric(10,2),
    "fracao_ideal_guia" numeric(8,6),
    "unidade_sem_cadastro_proprio" boolean DEFAULT false NOT NULL,
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    "atualizado_em" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."m2_transacoes" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."m2_unidades" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "sql" character(11) NOT NULL,
    "predio_id" "uuid" NOT NULL,
    "planta_id" "uuid",
    "tipo_unidade" "public"."m2_tipo_unidade" NOT NULL,
    "complemento" "text",
    "uso_iptu" "text" NOT NULL,
    "area_construida" numeric(10,2) NOT NULL,
    "fracao_ideal" numeric(8,6),
    "andar_inferido" smallint,
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    "atualizado_em" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."m2_unidades" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."m2_uso_bairros" WITH ("security_invoker"='true') AS
 WITH "externas" AS (
         SELECT "c_1"."id"
           FROM "public"."m2_clientes" "c_1"
          WHERE (NOT (EXISTS ( SELECT 1
                   FROM "public"."m2_contas_internas" "i"
                  WHERE ("i"."cliente_id" = "c_1"."id"))))
        ), "consultas" AS (
         SELECT "s"."predio_id",
            'site'::"text" AS "origem"
           FROM "public"."m2_testes_site" "s"
        UNION ALL
         SELECT "f"."predio_id",
            'mcp'::"text"
           FROM ("public"."m2_fila_calibracao" "f"
             JOIN "externas" "e" ON (("e"."id" = "f"."cliente_id")))
        )
 SELECT "b"."nome" AS "bairro",
    "count"(DISTINCT "c"."predio_id") FILTER (WHERE ("c"."origem" = 'site'::"text")) AS "predios_site_30d",
    "count"(DISTINCT "c"."predio_id") FILTER (WHERE ("c"."origem" = 'mcp'::"text")) AS "predios_mcp_na_fila",
    "count"(DISTINCT "c"."predio_id") AS "predios"
   FROM (("consultas" "c"
     JOIN "public"."m2_predios" "p" ON (("p"."id" = "c"."predio_id")))
     JOIN "public"."m2_bairros" "b" ON (("b"."id" = "p"."bairro_id")))
  GROUP BY "b"."nome";


ALTER VIEW "public"."m2_uso_bairros" OWNER TO "postgres";


COMMENT ON VIEW "public"."m2_uso_bairros" IS 'Prédios consultados por bairro (site: últimos 30 dias; MCP: fila de calibração), sem as contas internas.';



CREATE TABLE IF NOT EXISTS "public"."m2_uso_mcp" (
    "token_id" "uuid" NOT NULL,
    "janela" timestamp with time zone NOT NULL,
    "chamadas" integer DEFAULT 0 NOT NULL,
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."m2_uso_mcp" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."m2_uso_resumo" WITH ("security_invoker"='true') AS
 WITH "externas" AS (
         SELECT "c"."id"
           FROM "public"."m2_clientes" "c"
          WHERE (NOT (EXISTS ( SELECT 1
                   FROM "public"."m2_contas_internas" "i"
                  WHERE ("i"."cliente_id" = "c"."id"))))
        ), "tokens" AS (
         SELECT "t"."id",
            "t"."cliente_id",
            "t"."oauth_cliente_id",
            "t"."prefixo",
            "t"."hash_token",
            "t"."revogado_em",
            "t"."ultimo_uso_em",
            "t"."criado_em",
            "t"."ui_cliente",
            COALESCE("o"."nome", '?'::"text") AS "app"
           FROM (("public"."m2_tokens_mcp" "t"
             JOIN "externas" "e" ON (("e"."id" = "t"."cliente_id")))
             LEFT JOIN "public"."m2_oauth_clientes" "o" ON (("o"."id" = "t"."oauth_cliente_id")))
        ), "apps" AS (
         SELECT
                CASE
                    WHEN ("tokens"."app" ~~* 'claude%'::"text") THEN 'Claude'::"text"
                    WHEN ("tokens"."app" ~~* 'chatgpt%'::"text") THEN 'ChatGPT'::"text"
                    WHEN ("tokens"."app" ~~* 'muse%'::"text") THEN 'Muse'::"text"
                    WHEN ("tokens"."app" ~~* 'cursor%'::"text") THEN 'Cursor'::"text"
                    ELSE "tokens"."app"
                END AS "assistente",
            "count"(*) AS "conexoes"
           FROM "tokens"
          GROUP BY
                CASE
                    WHEN ("tokens"."app" ~~* 'claude%'::"text") THEN 'Claude'::"text"
                    WHEN ("tokens"."app" ~~* 'chatgpt%'::"text") THEN 'ChatGPT'::"text"
                    WHEN ("tokens"."app" ~~* 'muse%'::"text") THEN 'Muse'::"text"
                    WHEN ("tokens"."app" ~~* 'cursor%'::"text") THEN 'Cursor'::"text"
                    ELSE "tokens"."app"
                END
        )
 SELECT "now"() AS "gerado_em",
    ( SELECT "count"(*) AS "count"
           FROM "externas") AS "contas",
    ( SELECT "count"(DISTINCT "tokens"."cliente_id") AS "count"
           FROM "tokens") AS "contas_conectadas",
    ( SELECT "count"(*) AS "count"
           FROM "tokens") AS "conexoes",
    ( SELECT COALESCE("jsonb_object_agg"("apps"."assistente", "apps"."conexoes"), '{}'::"jsonb") AS "coalesce"
           FROM "apps") AS "conexoes_por_assistente",
    ( SELECT "count"(DISTINCT "tokens"."cliente_id") AS "count"
           FROM "tokens"
          WHERE ("tokens"."ultimo_uso_em" >= ("now"() - '7 days'::interval))) AS "contas_ativas_7d",
    ( SELECT "count"(DISTINCT "tokens"."cliente_id") AS "count"
           FROM "tokens"
          WHERE ("tokens"."ultimo_uso_em" >= ("now"() - '30 days'::interval))) AS "contas_ativas_30d",
    ( SELECT "count"(*) AS "count"
           FROM ("externas" "e"
             JOIN "public"."m2_clientes" "c" ON (("c"."id" = "e"."id")))
          WHERE ("c"."criado_em" >= ("now"() - '7 days'::interval))) AS "contas_novas_7d",
    ( SELECT COALESCE("sum"("u"."chamadas"), (0)::bigint) AS "coalesce"
           FROM ("public"."m2_uso_mcp" "u"
             JOIN "tokens" "t" ON (("t"."id" = "u"."token_id")))) AS "chamadas_mcp_ainda_na_tabela",
    ( SELECT "count"(*) AS "count"
           FROM "public"."m2_testes_site") AS "testes_site_30d",
    ( SELECT "count"(DISTINCT "m2_testes_site"."ip_hash") AS "count"
           FROM "public"."m2_testes_site") AS "visitantes_site_30d",
    ( SELECT "count"(DISTINCT "m2_testes_site"."predio_id") AS "count"
           FROM "public"."m2_testes_site") AS "predios_site_30d",
    ( SELECT "count"(DISTINCT "f"."predio_id") AS "count"
           FROM ("public"."m2_fila_calibracao" "f"
             JOIN "externas" "e" ON (("e"."id" = "f"."cliente_id")))) AS "predios_mcp_na_fila",
    ( SELECT "count"(*) AS "count"
           FROM ("public"."m2_relatorios" "r"
             JOIN "externas" "e" ON (("e"."id" = "r"."cliente_id")))
          WHERE ("r"."apagado_em" IS NULL)) AS "relatorios";


ALTER VIEW "public"."m2_uso_resumo" OWNER TO "postgres";


COMMENT ON VIEW "public"."m2_uso_resumo" IS 'Resumo de uso sem as contas de m2_contas_internas. O total de consultas do MCP fica no Visão de Produto (m2_uso_mcp guarda só 2 dias por token).';



CREATE TABLE IF NOT EXISTS "public"."m2_vitrines_interessados" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "perfil" "text" NOT NULL,
    "nome" "text" NOT NULL,
    "empresa_ou_creci" "text",
    "cidade" "text",
    "quantidade_imoveis" "text" NOT NULL,
    "origem_catalogo" "text" NOT NULL,
    "email" "text" NOT NULL,
    "whatsapp" "text",
    "mensagem" "text",
    "ip_hash" "text" NOT NULL,
    "criado_em" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "m2_vitrines_interessados_cidade_check" CHECK (("char_length"("cidade") <= 120)),
    CONSTRAINT "m2_vitrines_interessados_email_check" CHECK ((("char_length"("email") <= 200) AND ("email" ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'::"text"))),
    CONSTRAINT "m2_vitrines_interessados_empresa_ou_creci_check" CHECK (("char_length"("empresa_ou_creci") <= 120)),
    CONSTRAINT "m2_vitrines_interessados_mensagem_check" CHECK (("char_length"("mensagem") <= 600)),
    CONSTRAINT "m2_vitrines_interessados_nome_check" CHECK ((("char_length"("nome") >= 2) AND ("char_length"("nome") <= 120))),
    CONSTRAINT "m2_vitrines_interessados_origem_catalogo_check" CHECK (("origem_catalogo" = ANY (ARRAY['sistema'::"text", 'planilha'::"text", 'portal'::"text", 'nenhum'::"text"]))),
    CONSTRAINT "m2_vitrines_interessados_perfil_check" CHECK (("perfil" = ANY (ARRAY['corretor'::"text", 'imobiliaria'::"text"]))),
    CONSTRAINT "m2_vitrines_interessados_quantidade_imoveis_check" CHECK (("quantidade_imoveis" = ANY (ARRAY['ate_30'::"text", '31_a_100'::"text", '101_a_500'::"text", 'mais_de_500'::"text"]))),
    CONSTRAINT "m2_vitrines_interessados_whatsapp_check" CHECK (("char_length"("whatsapp") <= 40))
);


ALTER TABLE "public"."m2_vitrines_interessados" OWNER TO "postgres";


COMMENT ON TABLE "public"."m2_vitrines_interessados" IS 'Interessados na Vitrine IA (8.30; regra 11.31): o que a pessoa enviou no formulário de /vitrine-ia e o HMAC do IP (limite por dia). Só pelo servidor.';



ALTER TABLE ONLY "public"."m2_anuncios"
    ADD CONSTRAINT "m2_anuncios_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."m2_anuncios"
    ADD CONSTRAINT "m2_anuncios_url_key" UNIQUE ("url");



ALTER TABLE ONLY "public"."m2_assinaturas"
    ADD CONSTRAINT "m2_assinaturas_asaas_assinatura_id_key" UNIQUE ("asaas_assinatura_id");



ALTER TABLE ONLY "public"."m2_assinaturas"
    ADD CONSTRAINT "m2_assinaturas_asaas_checkout_id_key" UNIQUE ("asaas_checkout_id");



ALTER TABLE ONLY "public"."m2_assinaturas"
    ADD CONSTRAINT "m2_assinaturas_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."m2_bairros"
    ADD CONSTRAINT "m2_bairros_nome_key" UNIQUE ("nome");



ALTER TABLE ONLY "public"."m2_bairros"
    ADD CONSTRAINT "m2_bairros_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."m2_bairros"
    ADD CONSTRAINT "m2_bairros_slug_key" UNIQUE ("slug");



ALTER TABLE ONLY "public"."m2_calculos"
    ADD CONSTRAINT "m2_calculos_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."m2_calibracoes"
    ADD CONSTRAINT "m2_calibracoes_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."m2_cargas_vizinhanca"
    ADD CONSTRAINT "m2_cargas_vizinhanca_pkey" PRIMARY KEY ("fonte");



ALTER TABLE ONLY "public"."m2_censo_setores"
    ADD CONSTRAINT "m2_censo_setores_pkey" PRIMARY KEY ("cd_setor");



ALTER TABLE ONLY "public"."m2_chaves_api"
    ADD CONSTRAINT "m2_chaves_api_hash_chave_key" UNIQUE ("hash_chave");



ALTER TABLE ONLY "public"."m2_chaves_api"
    ADD CONSTRAINT "m2_chaves_api_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."m2_clientes"
    ADD CONSTRAINT "m2_clientes_google_sub_key" UNIQUE ("google_sub");



ALTER TABLE ONLY "public"."m2_clientes"
    ADD CONSTRAINT "m2_clientes_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."m2_cobertura_bairros"
    ADD CONSTRAINT "m2_cobertura_bairros_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."m2_comercios"
    ADD CONSTRAINT "m2_comercios_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."m2_contas_internas"
    ADD CONSTRAINT "m2_contas_internas_pkey" PRIMARY KEY ("cliente_id");



ALTER TABLE ONLY "public"."m2_editais_leilao"
    ADD CONSTRAINT "m2_editais_leilao_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."m2_editais_leilao"
    ADD CONSTRAINT "m2_editais_leilao_url_key" UNIQUE ("url");



ALTER TABLE ONLY "public"."m2_escolas"
    ADD CONSTRAINT "m2_escolas_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."m2_escolas"
    ADD CONSTRAINT "m2_escolas_uma_por_carga" UNIQUE ("carga", "co_entidade");



ALTER TABLE ONLY "public"."m2_eventos_asaas"
    ADD CONSTRAINT "m2_eventos_asaas_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."m2_execucoes_ingestao"
    ADD CONSTRAINT "m2_execucoes_ingestao_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."m2_fatores_referencia"
    ADD CONSTRAINT "m2_fatores_referencia_grupo_unico" UNIQUE NULLS NOT DISTINCT ("bairro_id", "decada_construcao", "vagas_cadastro_proprio");



ALTER TABLE ONLY "public"."m2_fatores_referencia"
    ADD CONSTRAINT "m2_fatores_referencia_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."m2_fila_calibracao"
    ADD CONSTRAINT "m2_fila_calibracao_pkey" PRIMARY KEY ("predio_id");



ALTER TABLE ONLY "public"."m2_ipca"
    ADD CONSTRAINT "m2_ipca_pkey" PRIMARY KEY ("mes");



ALTER TABLE ONLY "public"."m2_oauth_clientes"
    ADD CONSTRAINT "m2_oauth_clientes_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."m2_oauth_codigos"
    ADD CONSTRAINT "m2_oauth_codigos_pkey" PRIMARY KEY ("codigo_hash");



ALTER TABLE ONLY "public"."m2_ocorrencias_predio"
    ADD CONSTRAINT "m2_ocorrencias_predio_pkey" PRIMARY KEY ("carga", "predio_id");



ALTER TABLE ONLY "public"."m2_perfis"
    ADD CONSTRAINT "m2_perfis_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."m2_plantas"
    ADD CONSTRAINT "m2_plantas_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."m2_predios"
    ADD CONSTRAINT "m2_predios_chave_predio_key" UNIQUE ("chave_predio");



ALTER TABLE ONLY "public"."m2_predios_conferidos"
    ADD CONSTRAINT "m2_predios_conferidos_pkey" PRIMARY KEY ("predio_id");



ALTER TABLE ONLY "public"."m2_predios"
    ADD CONSTRAINT "m2_predios_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."m2_relatorios"
    ADD CONSTRAINT "m2_relatorios_codigo_key" UNIQUE ("codigo");



ALTER TABLE ONLY "public"."m2_relatorios"
    ADD CONSTRAINT "m2_relatorios_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."m2_testes_site"
    ADD CONSTRAINT "m2_testes_site_pkey" PRIMARY KEY ("ip_hash");



ALTER TABLE ONLY "public"."m2_tokens_mcp"
    ADD CONSTRAINT "m2_tokens_mcp_hash_token_key" UNIQUE ("hash_token");



ALTER TABLE ONLY "public"."m2_tokens_mcp"
    ADD CONSTRAINT "m2_tokens_mcp_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."m2_tombamentos_predio"
    ADD CONSTRAINT "m2_tombamentos_predio_pkey" PRIMARY KEY ("carga", "predio_id", "identificador");



ALTER TABLE ONLY "public"."m2_transacoes"
    ADD CONSTRAINT "m2_transacoes_hash_linha_key" UNIQUE ("hash_linha");



ALTER TABLE ONLY "public"."m2_transacoes"
    ADD CONSTRAINT "m2_transacoes_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."m2_unidades"
    ADD CONSTRAINT "m2_unidades_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."m2_unidades"
    ADD CONSTRAINT "m2_unidades_sql_key" UNIQUE ("sql");



ALTER TABLE ONLY "public"."m2_uso_mcp"
    ADD CONSTRAINT "m2_uso_mcp_pkey" PRIMARY KEY ("token_id", "janela");



ALTER TABLE ONLY "public"."m2_vendas_consolidadas"
    ADD CONSTRAINT "m2_vendas_consolidadas_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."m2_vendas_consolidadas"
    ADD CONSTRAINT "m2_vendas_consolidadas_transacao_apartamento_id_key" UNIQUE ("transacao_apartamento_id");



ALTER TABLE ONLY "public"."m2_vitrines_interessados"
    ADD CONSTRAINT "m2_vitrines_interessados_pkey" PRIMARY KEY ("id");



CREATE INDEX "m2_anuncios_execucao_idx" ON "public"."m2_anuncios" USING "btree" ("execucao_id");



CREATE INDEX "m2_anuncios_planta_idx" ON "public"."m2_anuncios" USING "btree" ("planta_id");



CREATE INDEX "m2_anuncios_predio_idx" ON "public"."m2_anuncios" USING "btree" ("predio_id");



CREATE INDEX "m2_assinaturas_cliente_asaas_idx" ON "public"."m2_assinaturas" USING "btree" ("asaas_cliente_id");



CREATE INDEX "m2_assinaturas_cliente_idx" ON "public"."m2_assinaturas" USING "btree" ("cliente_id", "criado_em" DESC);



CREATE INDEX "m2_calculos_cliente_criado_idx" ON "public"."m2_calculos" USING "btree" ("cliente_id", "criado_em" DESC);



CREATE INDEX "m2_calibracoes_planta_idx" ON "public"."m2_calibracoes" USING "btree" ("planta_id");



CREATE INDEX "m2_censo_setores_coordenadas" ON "public"."m2_censo_setores" USING "btree" ("latitude", "longitude");



CREATE INDEX "m2_chaves_api_criada_por_idx" ON "public"."m2_chaves_api" USING "btree" ("criada_por");



CREATE INDEX "m2_clientes_criado_em_idx" ON "public"."m2_clientes" USING "btree" ("criado_em");



CREATE INDEX "m2_cobertura_bairros_bairro_idx" ON "public"."m2_cobertura_bairros" USING "btree" ("bairro_id", "calculado_em");



CREATE INDEX "m2_comercios_coordenadas" ON "public"."m2_comercios" USING "btree" ("carga", "latitude", "longitude");



CREATE INDEX "m2_editais_leilao_execucao_idx" ON "public"."m2_editais_leilao" USING "btree" ("execucao_id");



CREATE INDEX "m2_editais_leilao_matricula_idx" ON "public"."m2_editais_leilao" USING "btree" ("matricula");



CREATE INDEX "m2_editais_leilao_predio_idx" ON "public"."m2_editais_leilao" USING "btree" ("predio_id");



CREATE INDEX "m2_editais_leilao_unidade_idx" ON "public"."m2_editais_leilao" USING "btree" ("unidade_id");



CREATE INDEX "m2_escolas_coordenadas" ON "public"."m2_escolas" USING "btree" ("carga", "latitude", "longitude");



CREATE INDEX "m2_eventos_asaas_assinatura_idx" ON "public"."m2_eventos_asaas" USING "btree" ("assinatura_id");



CREATE INDEX "m2_fatores_referencia_bairro_idx" ON "public"."m2_fatores_referencia" USING "btree" ("bairro_id");



CREATE INDEX "m2_fila_calibracao_cliente_entrou_idx" ON "public"."m2_fila_calibracao" USING "btree" ("cliente_id", "entrou_em");



CREATE INDEX "m2_fila_calibracao_execucao_idx" ON "public"."m2_fila_calibracao" USING "btree" ("execucao_id");



CREATE INDEX "m2_fila_calibracao_status_entrou_idx" ON "public"."m2_fila_calibracao" USING "btree" ("status", "entrou_em");



CREATE INDEX "m2_oauth_clientes_criado_em_idx" ON "public"."m2_oauth_clientes" USING "btree" ("criado_em");



CREATE INDEX "m2_oauth_codigos_cliente_idx" ON "public"."m2_oauth_codigos" USING "btree" ("cliente_id");



CREATE INDEX "m2_oauth_codigos_expira_idx" ON "public"."m2_oauth_codigos" USING "btree" ("expira_em");



CREATE INDEX "m2_oauth_codigos_oauth_cliente_idx" ON "public"."m2_oauth_codigos" USING "btree" ("oauth_cliente_id");



CREATE INDEX "m2_oauth_codigos_token_idx" ON "public"."m2_oauth_codigos" USING "btree" ("token_id");



CREATE INDEX "m2_ocorrencias_predio_predio" ON "public"."m2_ocorrencias_predio" USING "btree" ("predio_id");



CREATE INDEX "m2_plantas_predio_idx" ON "public"."m2_plantas" USING "btree" ("predio_id");



CREATE INDEX "m2_predios_bairro_idx" ON "public"."m2_predios" USING "btree" ("bairro_id");



CREATE INDEX "m2_predios_censo_setor" ON "public"."m2_predios" USING "btree" ("censo_setor");



CREATE INDEX "m2_predios_logradouro_numero_idx" ON "public"."m2_predios" USING "btree" ("logradouro", "numero");



CREATE INDEX "m2_predios_logradouro_trgm_idx" ON "public"."m2_predios" USING "gin" ("logradouro" "extensions"."gin_trgm_ops");



CREATE INDEX "m2_relatorios_cliente_criado_idx" ON "public"."m2_relatorios" USING "btree" ("cliente_id", "criado_em" DESC);



CREATE INDEX "m2_relatorios_planta_idx" ON "public"."m2_relatorios" USING "btree" ("planta_id");



CREATE INDEX "m2_relatorios_predio_idx" ON "public"."m2_relatorios" USING "btree" ("predio_id");



CREATE INDEX "m2_testes_site_criado_em_idx" ON "public"."m2_testes_site" USING "btree" ("criado_em");



CREATE INDEX "m2_testes_site_predio_idx" ON "public"."m2_testes_site" USING "btree" ("predio_id");



CREATE INDEX "m2_tokens_mcp_cliente_idx" ON "public"."m2_tokens_mcp" USING "btree" ("cliente_id");



CREATE INDEX "m2_tokens_mcp_oauth_cliente_idx" ON "public"."m2_tokens_mcp" USING "btree" ("oauth_cliente_id");



CREATE INDEX "m2_tombamentos_predio_predio" ON "public"."m2_tombamentos_predio" USING "btree" ("predio_id");



CREATE INDEX "m2_transacoes_bairro_data_idx" ON "public"."m2_transacoes" USING "btree" ("bairro_id", "data_transacao");



CREATE INDEX "m2_transacoes_execucao_idx" ON "public"."m2_transacoes" USING "btree" ("execucao_id");



CREATE INDEX "m2_transacoes_numero_predio_idx" ON "public"."m2_transacoes" USING "btree" ("numero", "predio_id") WHERE (("predio_id" IS NOT NULL) AND ("numero" IS NOT NULL));



CREATE INDEX "m2_transacoes_predio_data_idx" ON "public"."m2_transacoes" USING "btree" ("predio_id", "data_transacao");



CREATE INDEX "m2_transacoes_sql_idx" ON "public"."m2_transacoes" USING "btree" ("sql");



CREATE INDEX "m2_transacoes_sql_sem_unidade_idx" ON "public"."m2_transacoes" USING "btree" ("sql") WHERE ("unidade_id" IS NULL);



CREATE INDEX "m2_transacoes_unidade_idx" ON "public"."m2_transacoes" USING "btree" ("unidade_id");



CREATE INDEX "m2_unidades_criado_em_idx" ON "public"."m2_unidades" USING "btree" ("criado_em");



CREATE INDEX "m2_unidades_planta_idx" ON "public"."m2_unidades" USING "btree" ("planta_id");



CREATE INDEX "m2_unidades_predio_idx" ON "public"."m2_unidades" USING "btree" ("predio_id");



CREATE INDEX "m2_uso_mcp_janela_idx" ON "public"."m2_uso_mcp" USING "btree" ("janela");



CREATE INDEX "m2_vendas_consolidadas_data_idx" ON "public"."m2_vendas_consolidadas" USING "btree" ("data_transacao");



CREATE INDEX "m2_vendas_consolidadas_planta_idx" ON "public"."m2_vendas_consolidadas" USING "btree" ("planta_id");



CREATE INDEX "m2_vendas_consolidadas_predio_data_idx" ON "public"."m2_vendas_consolidadas" USING "btree" ("predio_id", "data_transacao");



CREATE INDEX "m2_vendas_consolidadas_unidade_idx" ON "public"."m2_vendas_consolidadas" USING "btree" ("unidade_id");



CREATE INDEX "m2_vitrines_interessados_criado_idx" ON "public"."m2_vitrines_interessados" USING "btree" ("criado_em" DESC);



CREATE INDEX "m2_vitrines_interessados_ip_idx" ON "public"."m2_vitrines_interessados" USING "btree" ("ip_hash", "criado_em" DESC);



CREATE OR REPLACE TRIGGER "m2_anuncios_atualizado_em" BEFORE UPDATE ON "public"."m2_anuncios" FOR EACH ROW EXECUTE FUNCTION "public"."m2_atualizar_atualizado_em"();



CREATE OR REPLACE TRIGGER "m2_assinaturas_atualizado_em" BEFORE UPDATE ON "public"."m2_assinaturas" FOR EACH ROW EXECUTE FUNCTION "public"."m2_atualizar_atualizado_em"();



CREATE OR REPLACE TRIGGER "m2_bairros_atualizado_em" BEFORE UPDATE ON "public"."m2_bairros" FOR EACH ROW EXECUTE FUNCTION "public"."m2_atualizar_atualizado_em"();



CREATE OR REPLACE TRIGGER "m2_cargas_vizinhanca_atualizado_em" BEFORE UPDATE ON "public"."m2_cargas_vizinhanca" FOR EACH ROW EXECUTE FUNCTION "public"."m2_atualizar_atualizado_em"();



CREATE OR REPLACE TRIGGER "m2_censo_setores_atualizado_em" BEFORE UPDATE ON "public"."m2_censo_setores" FOR EACH ROW EXECUTE FUNCTION "public"."m2_atualizar_atualizado_em"();



CREATE OR REPLACE TRIGGER "m2_chaves_api_atualizado_em" BEFORE UPDATE ON "public"."m2_chaves_api" FOR EACH ROW EXECUTE FUNCTION "public"."m2_atualizar_atualizado_em"();



CREATE OR REPLACE TRIGGER "m2_clientes_atualizado_em" BEFORE UPDATE ON "public"."m2_clientes" FOR EACH ROW EXECUTE FUNCTION "public"."m2_atualizar_atualizado_em"();



CREATE OR REPLACE TRIGGER "m2_editais_leilao_atualizado_em" BEFORE UPDATE ON "public"."m2_editais_leilao" FOR EACH ROW EXECUTE FUNCTION "public"."m2_atualizar_atualizado_em"();



CREATE OR REPLACE TRIGGER "m2_execucoes_ingestao_atualizado_em" BEFORE UPDATE ON "public"."m2_execucoes_ingestao" FOR EACH ROW EXECUTE FUNCTION "public"."m2_atualizar_atualizado_em"();



CREATE OR REPLACE TRIGGER "m2_fatores_referencia_atualizado_em" BEFORE UPDATE ON "public"."m2_fatores_referencia" FOR EACH ROW EXECUTE FUNCTION "public"."m2_atualizar_atualizado_em"();



CREATE OR REPLACE TRIGGER "m2_fila_calibracao_atualizado_em" BEFORE UPDATE ON "public"."m2_fila_calibracao" FOR EACH ROW EXECUTE FUNCTION "public"."m2_atualizar_atualizado_em"();



CREATE OR REPLACE TRIGGER "m2_ipca_atualizado_em" BEFORE UPDATE ON "public"."m2_ipca" FOR EACH ROW EXECUTE FUNCTION "public"."m2_atualizar_atualizado_em"();



CREATE OR REPLACE TRIGGER "m2_perfis_atualizado_em" BEFORE UPDATE ON "public"."m2_perfis" FOR EACH ROW EXECUTE FUNCTION "public"."m2_atualizar_atualizado_em"();



CREATE OR REPLACE TRIGGER "m2_plantas_atualizado_em" BEFORE UPDATE ON "public"."m2_plantas" FOR EACH ROW EXECUTE FUNCTION "public"."m2_atualizar_atualizado_em"();



CREATE OR REPLACE TRIGGER "m2_predios_atualizado_em" BEFORE UPDATE ON "public"."m2_predios" FOR EACH ROW EXECUTE FUNCTION "public"."m2_atualizar_atualizado_em"();



CREATE OR REPLACE TRIGGER "m2_predios_conferidos_atualizado_em" BEFORE UPDATE ON "public"."m2_predios_conferidos" FOR EACH ROW EXECUTE FUNCTION "public"."m2_atualizar_atualizado_em"();



CREATE OR REPLACE TRIGGER "m2_transacoes_atualizado_em" BEFORE UPDATE ON "public"."m2_transacoes" FOR EACH ROW EXECUTE FUNCTION "public"."m2_atualizar_atualizado_em"();



CREATE OR REPLACE TRIGGER "m2_unidades_atualizado_em" BEFORE UPDATE ON "public"."m2_unidades" FOR EACH ROW EXECUTE FUNCTION "public"."m2_atualizar_atualizado_em"();



CREATE OR REPLACE TRIGGER "m2_vendas_consolidadas_atualizado_em" BEFORE UPDATE ON "public"."m2_vendas_consolidadas" FOR EACH ROW EXECUTE FUNCTION "public"."m2_atualizar_atualizado_em"();



ALTER TABLE ONLY "public"."m2_anuncios"
    ADD CONSTRAINT "m2_anuncios_execucao_id_fkey" FOREIGN KEY ("execucao_id") REFERENCES "public"."m2_execucoes_ingestao"("id");



ALTER TABLE ONLY "public"."m2_anuncios"
    ADD CONSTRAINT "m2_anuncios_planta_id_fkey" FOREIGN KEY ("planta_id") REFERENCES "public"."m2_plantas"("id");



ALTER TABLE ONLY "public"."m2_anuncios"
    ADD CONSTRAINT "m2_anuncios_predio_id_fkey" FOREIGN KEY ("predio_id") REFERENCES "public"."m2_predios"("id");



ALTER TABLE ONLY "public"."m2_assinaturas"
    ADD CONSTRAINT "m2_assinaturas_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "public"."m2_clientes"("id");



ALTER TABLE ONLY "public"."m2_calculos"
    ADD CONSTRAINT "m2_calculos_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "public"."m2_clientes"("id");



ALTER TABLE ONLY "public"."m2_calibracoes"
    ADD CONSTRAINT "m2_calibracoes_planta_id_fkey" FOREIGN KEY ("planta_id") REFERENCES "public"."m2_plantas"("id");



ALTER TABLE ONLY "public"."m2_chaves_api"
    ADD CONSTRAINT "m2_chaves_api_criada_por_fkey" FOREIGN KEY ("criada_por") REFERENCES "public"."m2_perfis"("id");



ALTER TABLE ONLY "public"."m2_cobertura_bairros"
    ADD CONSTRAINT "m2_cobertura_bairros_bairro_id_fkey" FOREIGN KEY ("bairro_id") REFERENCES "public"."m2_bairros"("id");



ALTER TABLE ONLY "public"."m2_contas_internas"
    ADD CONSTRAINT "m2_contas_internas_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "public"."m2_clientes"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."m2_editais_leilao"
    ADD CONSTRAINT "m2_editais_leilao_execucao_id_fkey" FOREIGN KEY ("execucao_id") REFERENCES "public"."m2_execucoes_ingestao"("id");



ALTER TABLE ONLY "public"."m2_editais_leilao"
    ADD CONSTRAINT "m2_editais_leilao_predio_id_fkey" FOREIGN KEY ("predio_id") REFERENCES "public"."m2_predios"("id");



ALTER TABLE ONLY "public"."m2_editais_leilao"
    ADD CONSTRAINT "m2_editais_leilao_unidade_id_fkey" FOREIGN KEY ("unidade_id") REFERENCES "public"."m2_unidades"("id");



ALTER TABLE ONLY "public"."m2_eventos_asaas"
    ADD CONSTRAINT "m2_eventos_asaas_assinatura_id_fkey" FOREIGN KEY ("assinatura_id") REFERENCES "public"."m2_assinaturas"("id");



ALTER TABLE ONLY "public"."m2_fatores_referencia"
    ADD CONSTRAINT "m2_fatores_referencia_bairro_id_fkey" FOREIGN KEY ("bairro_id") REFERENCES "public"."m2_bairros"("id");



ALTER TABLE ONLY "public"."m2_fila_calibracao"
    ADD CONSTRAINT "m2_fila_calibracao_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "public"."m2_clientes"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."m2_fila_calibracao"
    ADD CONSTRAINT "m2_fila_calibracao_execucao_id_fkey" FOREIGN KEY ("execucao_id") REFERENCES "public"."m2_execucoes_ingestao"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."m2_fila_calibracao"
    ADD CONSTRAINT "m2_fila_calibracao_predio_id_fkey" FOREIGN KEY ("predio_id") REFERENCES "public"."m2_predios"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."m2_oauth_codigos"
    ADD CONSTRAINT "m2_oauth_codigos_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "public"."m2_clientes"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."m2_oauth_codigos"
    ADD CONSTRAINT "m2_oauth_codigos_oauth_cliente_id_fkey" FOREIGN KEY ("oauth_cliente_id") REFERENCES "public"."m2_oauth_clientes"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."m2_oauth_codigos"
    ADD CONSTRAINT "m2_oauth_codigos_token_id_fkey" FOREIGN KEY ("token_id") REFERENCES "public"."m2_tokens_mcp"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."m2_ocorrencias_predio"
    ADD CONSTRAINT "m2_ocorrencias_predio_predio_id_fkey" FOREIGN KEY ("predio_id") REFERENCES "public"."m2_predios"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."m2_perfis"
    ADD CONSTRAINT "m2_perfis_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."m2_plantas"
    ADD CONSTRAINT "m2_plantas_predio_id_fkey" FOREIGN KEY ("predio_id") REFERENCES "public"."m2_predios"("id");



ALTER TABLE ONLY "public"."m2_predios"
    ADD CONSTRAINT "m2_predios_bairro_id_fkey" FOREIGN KEY ("bairro_id") REFERENCES "public"."m2_bairros"("id");



ALTER TABLE ONLY "public"."m2_predios"
    ADD CONSTRAINT "m2_predios_censo_setor_fkey" FOREIGN KEY ("censo_setor") REFERENCES "public"."m2_censo_setores"("cd_setor") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."m2_predios_conferidos"
    ADD CONSTRAINT "m2_predios_conferidos_predio_id_fkey" FOREIGN KEY ("predio_id") REFERENCES "public"."m2_predios"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."m2_relatorios"
    ADD CONSTRAINT "m2_relatorios_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "public"."m2_clientes"("id");



ALTER TABLE ONLY "public"."m2_relatorios"
    ADD CONSTRAINT "m2_relatorios_planta_id_fkey" FOREIGN KEY ("planta_id") REFERENCES "public"."m2_plantas"("id");



ALTER TABLE ONLY "public"."m2_relatorios"
    ADD CONSTRAINT "m2_relatorios_predio_id_fkey" FOREIGN KEY ("predio_id") REFERENCES "public"."m2_predios"("id");



ALTER TABLE ONLY "public"."m2_testes_site"
    ADD CONSTRAINT "m2_testes_site_predio_id_fkey" FOREIGN KEY ("predio_id") REFERENCES "public"."m2_predios"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."m2_tokens_mcp"
    ADD CONSTRAINT "m2_tokens_mcp_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "public"."m2_clientes"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."m2_tokens_mcp"
    ADD CONSTRAINT "m2_tokens_mcp_oauth_cliente_id_fkey" FOREIGN KEY ("oauth_cliente_id") REFERENCES "public"."m2_oauth_clientes"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."m2_tombamentos_predio"
    ADD CONSTRAINT "m2_tombamentos_predio_predio_id_fkey" FOREIGN KEY ("predio_id") REFERENCES "public"."m2_predios"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."m2_transacoes"
    ADD CONSTRAINT "m2_transacoes_bairro_id_fkey" FOREIGN KEY ("bairro_id") REFERENCES "public"."m2_bairros"("id");



ALTER TABLE ONLY "public"."m2_transacoes"
    ADD CONSTRAINT "m2_transacoes_execucao_id_fkey" FOREIGN KEY ("execucao_id") REFERENCES "public"."m2_execucoes_ingestao"("id");



ALTER TABLE ONLY "public"."m2_transacoes"
    ADD CONSTRAINT "m2_transacoes_predio_id_fkey" FOREIGN KEY ("predio_id") REFERENCES "public"."m2_predios"("id");



ALTER TABLE ONLY "public"."m2_transacoes"
    ADD CONSTRAINT "m2_transacoes_unidade_id_fkey" FOREIGN KEY ("unidade_id") REFERENCES "public"."m2_unidades"("id");



ALTER TABLE ONLY "public"."m2_unidades"
    ADD CONSTRAINT "m2_unidades_planta_id_fkey" FOREIGN KEY ("planta_id") REFERENCES "public"."m2_plantas"("id");



ALTER TABLE ONLY "public"."m2_unidades"
    ADD CONSTRAINT "m2_unidades_predio_id_fkey" FOREIGN KEY ("predio_id") REFERENCES "public"."m2_predios"("id");



ALTER TABLE ONLY "public"."m2_uso_mcp"
    ADD CONSTRAINT "m2_uso_mcp_token_id_fkey" FOREIGN KEY ("token_id") REFERENCES "public"."m2_tokens_mcp"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."m2_vendas_consolidadas"
    ADD CONSTRAINT "m2_vendas_consolidadas_planta_id_fkey" FOREIGN KEY ("planta_id") REFERENCES "public"."m2_plantas"("id");



ALTER TABLE ONLY "public"."m2_vendas_consolidadas"
    ADD CONSTRAINT "m2_vendas_consolidadas_predio_id_fkey" FOREIGN KEY ("predio_id") REFERENCES "public"."m2_predios"("id");



ALTER TABLE ONLY "public"."m2_vendas_consolidadas"
    ADD CONSTRAINT "m2_vendas_consolidadas_transacao_apartamento_id_fkey" FOREIGN KEY ("transacao_apartamento_id") REFERENCES "public"."m2_transacoes"("id");



ALTER TABLE ONLY "public"."m2_vendas_consolidadas"
    ADD CONSTRAINT "m2_vendas_consolidadas_unidade_id_fkey" FOREIGN KEY ("unidade_id") REFERENCES "public"."m2_unidades"("id");



ALTER TABLE "public"."m2_anuncios" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "m2_anuncios_leitura_admin" ON "public"."m2_anuncios" FOR SELECT TO "authenticated" USING (( SELECT "public"."m2_eh_admin"() AS "m2_eh_admin"));



ALTER TABLE "public"."m2_assinaturas" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."m2_bairros" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "m2_bairros_leitura_admin" ON "public"."m2_bairros" FOR SELECT TO "authenticated" USING (( SELECT "public"."m2_eh_admin"() AS "m2_eh_admin"));



ALTER TABLE "public"."m2_calculos" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."m2_calibracoes" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "m2_calibracoes_leitura_admin" ON "public"."m2_calibracoes" FOR SELECT TO "authenticated" USING (( SELECT "public"."m2_eh_admin"() AS "m2_eh_admin"));



ALTER TABLE "public"."m2_cargas_vizinhanca" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "m2_cargas_vizinhanca_leitura_admin" ON "public"."m2_cargas_vizinhanca" FOR SELECT TO "authenticated" USING (( SELECT "public"."m2_eh_admin"() AS "m2_eh_admin"));



ALTER TABLE "public"."m2_censo_setores" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "m2_censo_setores_leitura_admin" ON "public"."m2_censo_setores" FOR SELECT TO "authenticated" USING (( SELECT "public"."m2_eh_admin"() AS "m2_eh_admin"));



ALTER TABLE "public"."m2_chaves_api" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "m2_chaves_api_atualizacao_admin" ON "public"."m2_chaves_api" FOR UPDATE TO "authenticated" USING (( SELECT "public"."m2_eh_admin"() AS "m2_eh_admin")) WITH CHECK (( SELECT "public"."m2_eh_admin"() AS "m2_eh_admin"));



CREATE POLICY "m2_chaves_api_insercao_admin" ON "public"."m2_chaves_api" FOR INSERT TO "authenticated" WITH CHECK ((( SELECT "public"."m2_eh_admin"() AS "m2_eh_admin") AND ("criada_por" = ( SELECT "auth"."uid"() AS "uid"))));



CREATE POLICY "m2_chaves_api_leitura_admin" ON "public"."m2_chaves_api" FOR SELECT TO "authenticated" USING (( SELECT "public"."m2_eh_admin"() AS "m2_eh_admin"));



ALTER TABLE "public"."m2_clientes" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."m2_cobertura_bairros" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "m2_cobertura_bairros_leitura_admin" ON "public"."m2_cobertura_bairros" FOR SELECT TO "authenticated" USING (( SELECT "public"."m2_eh_admin"() AS "m2_eh_admin"));



ALTER TABLE "public"."m2_comercios" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "m2_comercios_leitura_admin" ON "public"."m2_comercios" FOR SELECT TO "authenticated" USING (( SELECT "public"."m2_eh_admin"() AS "m2_eh_admin"));



ALTER TABLE "public"."m2_contas_internas" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."m2_editais_leilao" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "m2_editais_leilao_leitura_admin" ON "public"."m2_editais_leilao" FOR SELECT TO "authenticated" USING (( SELECT "public"."m2_eh_admin"() AS "m2_eh_admin"));



ALTER TABLE "public"."m2_escolas" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "m2_escolas_leitura_admin" ON "public"."m2_escolas" FOR SELECT TO "authenticated" USING (( SELECT "public"."m2_eh_admin"() AS "m2_eh_admin"));



ALTER TABLE "public"."m2_eventos_asaas" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."m2_execucoes_ingestao" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "m2_execucoes_ingestao_leitura_admin" ON "public"."m2_execucoes_ingestao" FOR SELECT TO "authenticated" USING (( SELECT "public"."m2_eh_admin"() AS "m2_eh_admin"));



ALTER TABLE "public"."m2_fatores_referencia" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "m2_fatores_referencia_leitura_admin" ON "public"."m2_fatores_referencia" FOR SELECT TO "authenticated" USING (( SELECT "public"."m2_eh_admin"() AS "m2_eh_admin"));



ALTER TABLE "public"."m2_fila_calibracao" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "m2_fila_calibracao_leitura_admin" ON "public"."m2_fila_calibracao" FOR SELECT TO "authenticated" USING (( SELECT "public"."m2_eh_admin"() AS "m2_eh_admin"));



ALTER TABLE "public"."m2_ipca" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "m2_ipca_leitura_admin" ON "public"."m2_ipca" FOR SELECT TO "authenticated" USING (( SELECT "public"."m2_eh_admin"() AS "m2_eh_admin"));



ALTER TABLE "public"."m2_oauth_clientes" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."m2_oauth_codigos" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."m2_ocorrencias_predio" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "m2_ocorrencias_predio_leitura_admin" ON "public"."m2_ocorrencias_predio" FOR SELECT TO "authenticated" USING (( SELECT "public"."m2_eh_admin"() AS "m2_eh_admin"));



ALTER TABLE "public"."m2_perfis" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "m2_perfis_leitura_propria" ON "public"."m2_perfis" FOR SELECT TO "authenticated" USING (("id" = ( SELECT "auth"."uid"() AS "uid")));



ALTER TABLE "public"."m2_plantas" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "m2_plantas_leitura_admin" ON "public"."m2_plantas" FOR SELECT TO "authenticated" USING (( SELECT "public"."m2_eh_admin"() AS "m2_eh_admin"));



ALTER TABLE "public"."m2_predios" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."m2_predios_conferidos" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "m2_predios_conferidos_leitura_admin" ON "public"."m2_predios_conferidos" FOR SELECT TO "authenticated" USING (( SELECT "public"."m2_eh_admin"() AS "m2_eh_admin"));



CREATE POLICY "m2_predios_leitura_admin" ON "public"."m2_predios" FOR SELECT TO "authenticated" USING (( SELECT "public"."m2_eh_admin"() AS "m2_eh_admin"));



ALTER TABLE "public"."m2_relatorios" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."m2_testes_site" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."m2_tokens_mcp" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."m2_tombamentos_predio" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "m2_tombamentos_predio_leitura_admin" ON "public"."m2_tombamentos_predio" FOR SELECT TO "authenticated" USING (( SELECT "public"."m2_eh_admin"() AS "m2_eh_admin"));



ALTER TABLE "public"."m2_transacoes" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "m2_transacoes_leitura_admin" ON "public"."m2_transacoes" FOR SELECT TO "authenticated" USING (( SELECT "public"."m2_eh_admin"() AS "m2_eh_admin"));



ALTER TABLE "public"."m2_unidades" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "m2_unidades_leitura_admin" ON "public"."m2_unidades" FOR SELECT TO "authenticated" USING (( SELECT "public"."m2_eh_admin"() AS "m2_eh_admin"));



ALTER TABLE "public"."m2_uso_mcp" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."m2_vendas_consolidadas" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "m2_vendas_consolidadas_leitura_admin" ON "public"."m2_vendas_consolidadas" FOR SELECT TO "authenticated" USING (( SELECT "public"."m2_eh_admin"() AS "m2_eh_admin"));



ALTER TABLE "public"."m2_vitrines_interessados" ENABLE ROW LEVEL SECURITY;


GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_apaga_relatorio"("p_cliente_id" "uuid", "p_codigo" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_apaga_relatorio"("p_cliente_id" "uuid", "p_codigo" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_apagar_cargas_inativas"("p_fonte" "public"."m2_fonte_vizinhanca", "p_limite" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_apagar_cargas_inativas"("p_fonte" "public"."m2_fonte_vizinhanca", "p_limite" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_aplica_evento_asaas"("p_evento_id" "text", "p_tipo" "text", "p_checkout_id" "text", "p_assinatura_asaas_id" "text", "p_cliente_asaas_id" "text", "p_referencia" "text", "p_vencimento" "date", "p_carencia_dias" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_aplica_evento_asaas"("p_evento_id" "text", "p_tipo" "text", "p_checkout_id" "text", "p_assinatura_asaas_id" "text", "p_cliente_asaas_id" "text", "p_referencia" "text", "p_vencimento" "date", "p_carencia_dias" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_aplicar_calibracao_plantas"("plantas" "jsonb", "historico" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_aplicar_calibracao_plantas"("plantas" "jsonb", "historico" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_assinatura_do_cliente"("p_cliente_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_assinatura_do_cliente"("p_cliente_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_ativar_carga_vizinhanca"("p_fonte" "public"."m2_fonte_vizinhanca", "p_carga" "uuid", "p_referencia" "text", "p_registros" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_ativar_carga_vizinhanca"("p_fonte" "public"."m2_fonte_vizinhanca", "p_carga" "uuid", "p_referencia" "text", "p_registros" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_atualizar_atualizado_em"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_atualizar_atualizado_em"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_atualizar_fator_predio"("ids" "uuid"[], "fatores" numeric[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_atualizar_fator_predio"("ids" "uuid"[], "fatores" numeric[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_atualizar_prioridades"("ids" "uuid"[], "prioridades" integer[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_atualizar_prioridades"("ids" "uuid"[], "prioridades" integer[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_bloqueia_cliente"("p_cliente_id" "uuid", "p_bloquear" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_bloqueia_cliente"("p_cliente_id" "uuid", "p_bloquear" boolean) TO "service_role";
GRANT ALL ON FUNCTION "public"."m2_bloqueia_cliente"("p_cliente_id" "uuid", "p_bloquear" boolean) TO "authenticated";



REVOKE ALL ON FUNCTION "public"."m2_buscar_predio_por_endereco"("texto" "text", "limiar_similaridade" real, "limite" integer, "minimo_guias_endereco" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_buscar_predio_por_endereco"("texto" "text", "limiar_similaridade" real, "limite" integer, "minimo_guias_endereco" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."m2_buscar_predio_por_endereco"("texto" "text", "limiar_similaridade" real, "limite" integer, "minimo_guias_endereco" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_buscar_rua"("p_texto" "text", "p_bairro_slug" "text", "p_limiar" real, "p_limite" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_buscar_rua"("p_texto" "text", "p_bairro_slug" "text", "p_limiar" real, "p_limite" integer) TO "service_role";



GRANT ALL ON TABLE "public"."m2_anuncios" TO "service_role";
GRANT SELECT ON TABLE "public"."m2_anuncios" TO "anon";
GRANT SELECT ON TABLE "public"."m2_anuncios" TO "authenticated";



REVOKE ALL ON FUNCTION "public"."m2_casar_anuncio"("anuncio_id" "uuid", "predio_id" "uuid", "planta_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_casar_anuncio"("anuncio_id" "uuid", "predio_id" "uuid", "planta_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."m2_casar_anuncio"("anuncio_id" "uuid", "predio_id" "uuid", "planta_id" "uuid") TO "service_role";



GRANT ALL ON TABLE "public"."m2_editais_leilao" TO "service_role";
GRANT SELECT ON TABLE "public"."m2_editais_leilao" TO "anon";
GRANT SELECT ON TABLE "public"."m2_editais_leilao" TO "authenticated";



REVOKE ALL ON FUNCTION "public"."m2_casar_edital"("edital_id" "uuid", "predio_id" "uuid", "unidade_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_casar_edital"("edital_id" "uuid", "predio_id" "uuid", "unidade_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."m2_casar_edital"("edital_id" "uuid", "predio_id" "uuid", "unidade_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_categoria_efetiva"("p_cliente_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_categoria_efetiva"("p_cliente_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_clientes_mcp"("limite" integer, "deslocamento" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_clientes_mcp"("limite" integer, "deslocamento" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."m2_clientes_mcp"("limite" integer, "deslocamento" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_cobertura_atual"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_cobertura_atual"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."m2_cobertura_atual"() TO "service_role";



GRANT ALL ON TABLE "public"."m2_plantas" TO "service_role";
GRANT SELECT ON TABLE "public"."m2_plantas" TO "anon";
GRANT SELECT ON TABLE "public"."m2_plantas" TO "authenticated";



REVOKE ALL ON FUNCTION "public"."m2_confirmar_area_planta"("planta_id" "uuid", "area_privativa" numeric, "vagas_inclusas" smallint, "observacao" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_confirmar_area_planta"("planta_id" "uuid", "area_privativa" numeric, "vagas_inclusas" smallint, "observacao" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."m2_confirmar_area_planta"("planta_id" "uuid", "area_privativa" numeric, "vagas_inclusas" smallint, "observacao" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_cota_calculo"("p_cliente_id" "uuid", "p_limite_basico" integer, "p_limite_pro" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_cota_calculo"("p_cliente_id" "uuid", "p_limite_basico" integer, "p_limite_pro" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_cota_relatorio"("p_cliente_id" "uuid", "p_limite_basico" integer, "p_limite_pro" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_cota_relatorio"("p_cliente_id" "uuid", "p_limite_basico" integer, "p_limite_pro" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_cria_assinatura"("p_cliente_id" "uuid", "p_valor" numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_cria_assinatura"("p_cliente_id" "uuid", "p_valor" numeric) TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_cria_codigo_oauth"("p_codigo_hash" "text", "p_oauth_cliente_id" "uuid", "p_cliente_id" "uuid", "p_redirect_uri" "text", "p_code_challenge" "text", "p_validade_s" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_cria_codigo_oauth"("p_codigo_hash" "text", "p_oauth_cliente_id" "uuid", "p_cliente_id" "uuid", "p_redirect_uri" "text", "p_code_challenge" "text", "p_validade_s" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_cria_relatorio"("p_cliente_id" "uuid", "p_codigo" "text", "p_predio_id" "uuid", "p_planta_id" "uuid", "p_unidade" "text", "p_publico" "public"."m2_publico_relatorio", "p_preco_pedido" numeric, "p_preparado_para" "text", "p_corretor" "jsonb", "p_dados" "jsonb", "p_limite_basico" integer, "p_limite_pro" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_cria_relatorio"("p_cliente_id" "uuid", "p_codigo" "text", "p_predio_id" "uuid", "p_planta_id" "uuid", "p_unidade" "text", "p_publico" "public"."m2_publico_relatorio", "p_preco_pedido" numeric, "p_preparado_para" "text", "p_corretor" "jsonb", "p_dados" "jsonb", "p_limite_basico" integer, "p_limite_pro" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_define_categoria_cliente"("p_cliente_id" "uuid", "p_categoria" "public"."m2_categoria_cliente") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_define_categoria_cliente"("p_cliente_id" "uuid", "p_categoria" "public"."m2_categoria_cliente") TO "authenticated";
GRANT ALL ON FUNCTION "public"."m2_define_categoria_cliente"("p_cliente_id" "uuid", "p_categoria" "public"."m2_categoria_cliente") TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_eh_admin"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_eh_admin"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."m2_eh_admin"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_enfileira_calibracao"("p_predio" "uuid", "p_token" "uuid", "p_max_conta_dia" integer, "p_recoleta_dias" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_enfileira_calibracao"("p_predio" "uuid", "p_token" "uuid", "p_max_conta_dia" integer, "p_recoleta_dias" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_entorno_predio"("p_predio_id" "uuid", "p_raio_m" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_entorno_predio"("p_predio_id" "uuid", "p_raio_m" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_entra_cliente"("p_sub" "text", "p_email" "text", "p_limite_novos_dia" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_entra_cliente"("p_sub" "text", "p_email" "text", "p_limite_novos_dia" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_fila_revisao"("bairro" integer, "motivo" "public"."m2_motivo_revisao", "janela_meses" integer, "limite" integer, "deslocamento" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_fila_revisao"("bairro" integer, "motivo" "public"."m2_motivo_revisao", "janela_meses" integer, "limite" integer, "deslocamento" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."m2_fila_revisao"("bairro" integer, "motivo" "public"."m2_motivo_revisao", "janela_meses" integer, "limite" integer, "deslocamento" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_itbi_reatribuir_bairros"("p_hashes" "text"[], "p_bairros" smallint[], "p_origens" "public"."m2_origem_bairro"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_itbi_reatribuir_bairros"("p_hashes" "text"[], "p_bairros" smallint[], "p_origens" "public"."m2_origem_bairro"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_itbi_substituir_ano"("ano" integer, "execucao_id" "uuid", "hashes" "text"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_itbi_substituir_ano"("ano" integer, "execucao_id" "uuid", "hashes" "text"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_ligar_predios_censo"("linhas" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_ligar_predios_censo"("linhas" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_ligar_transacoes_unidades"("p_desde" timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_ligar_transacoes_unidades"("p_desde" timestamp with time zone) TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_listar_predios"("bairro" integer, "selo" "public"."m2_selo_area", "so_revisao" boolean, "busca" "text", "janela_meses" integer, "limite" integer, "deslocamento" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_listar_predios"("bairro" integer, "selo" "public"."m2_selo_area", "so_revisao" boolean, "busca" "text", "janela_meses" integer, "limite" integer, "deslocamento" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."m2_listar_predios"("bairro" integer, "selo" "public"."m2_selo_area", "so_revisao" boolean, "busca" "text", "janela_meses" integer, "limite" integer, "deslocamento" integer) TO "service_role";



GRANT ALL ON TABLE "public"."m2_vendas_consolidadas" TO "service_role";
GRANT SELECT ON TABLE "public"."m2_vendas_consolidadas" TO "anon";
GRANT SELECT ON TABLE "public"."m2_vendas_consolidadas" TO "authenticated";



REVOKE ALL ON FUNCTION "public"."m2_marcar_outlier"("venda_id" "uuid", "fora_da_curva" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_marcar_outlier"("venda_id" "uuid", "fora_da_curva" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."m2_marcar_outlier"("venda_id" "uuid", "fora_da_curva" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_marcar_planta_especial"("planta_id" "uuid", "especial" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_marcar_planta_especial"("planta_id" "uuid", "especial" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."m2_marcar_planta_especial"("planta_id" "uuid", "especial" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_mediana_bairro"("bairro_slug" "text", "janela_meses" integer, "quartos" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_mediana_bairro"("bairro_slug" "text", "janela_meses" integer, "quartos" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_normalizar_endereco"("texto" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_normalizar_endereco"("texto" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."m2_normalizar_endereco"("texto" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_ocorrencias_predio"("p_predio_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_ocorrencias_predio"("p_predio_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_registra_calculo"("p_cliente_id" "uuid", "p_limite_basico" integer, "p_limite_pro" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_registra_calculo"("p_cliente_id" "uuid", "p_limite_basico" integer, "p_limite_pro" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_registra_checkout"("p_assinatura_id" "uuid", "p_checkout_id" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_registra_checkout"("p_assinatura_id" "uuid", "p_checkout_id" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_registra_cliente_oauth"("p_nome" "text", "p_redirect_uris" "text"[], "p_limite_hora" integer, "p_dias_sem_uso" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_registra_cliente_oauth"("p_nome" "text", "p_redirect_uris" "text"[], "p_limite_hora" integer, "p_dias_sem_uso" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_registra_teste_site"("p_ip_hash" "text", "p_predio_id" "uuid", "p_janela_dias" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_registra_teste_site"("p_ip_hash" "text", "p_predio_id" "uuid", "p_janela_dias" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_relatorio_por_codigo"("p_codigo" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_relatorio_por_codigo"("p_codigo" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_relatorios_do_cliente"("p_cliente_id" "uuid", "p_limite" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_relatorios_do_cliente"("p_cliente_id" "uuid", "p_limite" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_salva_corretor"("p_cliente_id" "uuid", "p_nome" "text", "p_creci" "text", "p_creci_uf" "text", "p_telefone" "text", "p_quer_premium" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_salva_corretor"("p_cliente_id" "uuid", "p_nome" "text", "p_creci" "text", "p_creci_uf" "text", "p_telefone" "text", "p_quer_premium" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_substituir_fatores_referencia"("linhas" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_substituir_fatores_referencia"("linhas" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_troca_codigo_oauth"("p_codigo_hash" "text", "p_oauth_cliente_id" "uuid", "p_redirect_uri" "text", "p_challenge_do_verifier" "text", "p_token_hash" "text", "p_token_prefixo" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_troca_codigo_oauth"("p_codigo_hash" "text", "p_oauth_cliente_id" "uuid", "p_redirect_uri" "text", "p_challenge_do_verifier" "text", "p_token_hash" "text", "p_token_prefixo" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_ultimas_execucoes"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_ultimas_execucoes"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."m2_ultimas_execucoes"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_unidades_por_sql"("sqls" "text"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_unidades_por_sql"("sqls" "text"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_usa_token_mcp"("p_hash" "text", "p_por_minuto_basico" integer, "p_por_dia_basico" integer, "p_por_minuto_pro" integer, "p_por_dia_pro" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_usa_token_mcp"("p_hash" "text", "p_por_minuto_basico" integer, "p_por_dia_basico" integer, "p_por_minuto_pro" integer, "p_por_dia_pro" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_vendas_remover_obsoletas"("manter" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_vendas_remover_obsoletas"("manter" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."m2_vizinhanca_predio"("p_predio_id" "uuid", "p_raio_escolas_m" integer, "p_raio_comercio_m" integer, "p_escolas_listadas" integer, "p_comercios_listados" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."m2_vizinhanca_predio"("p_predio_id" "uuid", "p_raio_escolas_m" integer, "p_raio_comercio_m" integer, "p_escolas_listadas" integer, "p_comercios_listados" integer) TO "service_role";



GRANT ALL ON TABLE "public"."m2_assinaturas" TO "service_role";



GRANT ALL ON TABLE "public"."m2_bairros" TO "service_role";
GRANT SELECT ON TABLE "public"."m2_bairros" TO "anon";
GRANT SELECT ON TABLE "public"."m2_bairros" TO "authenticated";



GRANT ALL ON SEQUENCE "public"."m2_bairros_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."m2_bairros_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."m2_bairros_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."m2_calculos" TO "service_role";



GRANT ALL ON TABLE "public"."m2_calibracoes" TO "service_role";
GRANT SELECT ON TABLE "public"."m2_calibracoes" TO "anon";
GRANT SELECT ON TABLE "public"."m2_calibracoes" TO "authenticated";



GRANT ALL ON TABLE "public"."m2_cargas_vizinhanca" TO "service_role";
GRANT SELECT ON TABLE "public"."m2_cargas_vizinhanca" TO "authenticated";



GRANT ALL ON TABLE "public"."m2_censo_setores" TO "service_role";
GRANT SELECT ON TABLE "public"."m2_censo_setores" TO "authenticated";



GRANT ALL ON TABLE "public"."m2_chaves_api" TO "service_role";
GRANT SELECT ON TABLE "public"."m2_chaves_api" TO "anon";
GRANT SELECT ON TABLE "public"."m2_chaves_api" TO "authenticated";



GRANT INSERT("nome") ON TABLE "public"."m2_chaves_api" TO "authenticated";



GRANT INSERT("prefixo") ON TABLE "public"."m2_chaves_api" TO "authenticated";



GRANT INSERT("hash_chave") ON TABLE "public"."m2_chaves_api" TO "authenticated";



GRANT UPDATE("ativa") ON TABLE "public"."m2_chaves_api" TO "authenticated";



GRANT INSERT("criada_por") ON TABLE "public"."m2_chaves_api" TO "authenticated";



GRANT ALL ON TABLE "public"."m2_clientes" TO "service_role";



GRANT ALL ON TABLE "public"."m2_cobertura_bairros" TO "service_role";
GRANT SELECT ON TABLE "public"."m2_cobertura_bairros" TO "anon";
GRANT SELECT ON TABLE "public"."m2_cobertura_bairros" TO "authenticated";



GRANT ALL ON TABLE "public"."m2_comercios" TO "service_role";
GRANT SELECT ON TABLE "public"."m2_comercios" TO "authenticated";



GRANT ALL ON TABLE "public"."m2_contas_internas" TO "service_role";



GRANT ALL ON TABLE "public"."m2_escolas" TO "service_role";
GRANT SELECT ON TABLE "public"."m2_escolas" TO "authenticated";



GRANT ALL ON TABLE "public"."m2_eventos_asaas" TO "service_role";



GRANT ALL ON TABLE "public"."m2_execucoes_ingestao" TO "service_role";
GRANT SELECT ON TABLE "public"."m2_execucoes_ingestao" TO "anon";
GRANT SELECT ON TABLE "public"."m2_execucoes_ingestao" TO "authenticated";



GRANT ALL ON TABLE "public"."m2_fatores_referencia" TO "service_role";
GRANT SELECT ON TABLE "public"."m2_fatores_referencia" TO "anon";
GRANT SELECT ON TABLE "public"."m2_fatores_referencia" TO "authenticated";



GRANT ALL ON TABLE "public"."m2_fila_calibracao" TO "service_role";
GRANT SELECT ON TABLE "public"."m2_fila_calibracao" TO "authenticated";



GRANT ALL ON TABLE "public"."m2_ipca" TO "service_role";
GRANT SELECT ON TABLE "public"."m2_ipca" TO "authenticated";



GRANT ALL ON TABLE "public"."m2_oauth_clientes" TO "service_role";



GRANT ALL ON TABLE "public"."m2_oauth_codigos" TO "service_role";



GRANT ALL ON TABLE "public"."m2_ocorrencias_predio" TO "service_role";
GRANT SELECT ON TABLE "public"."m2_ocorrencias_predio" TO "authenticated";



GRANT ALL ON TABLE "public"."m2_perfis" TO "service_role";
GRANT SELECT ON TABLE "public"."m2_perfis" TO "anon";
GRANT SELECT ON TABLE "public"."m2_perfis" TO "authenticated";



GRANT ALL ON TABLE "public"."m2_predios" TO "service_role";
GRANT SELECT ON TABLE "public"."m2_predios" TO "anon";
GRANT SELECT ON TABLE "public"."m2_predios" TO "authenticated";



GRANT ALL ON TABLE "public"."m2_predios_conferidos" TO "service_role";
GRANT SELECT ON TABLE "public"."m2_predios_conferidos" TO "authenticated";



GRANT ALL ON TABLE "public"."m2_relatorios" TO "service_role";



GRANT ALL ON TABLE "public"."m2_testes_site" TO "service_role";



GRANT ALL ON TABLE "public"."m2_tokens_mcp" TO "service_role";



GRANT ALL ON TABLE "public"."m2_tombamentos_predio" TO "service_role";
GRANT SELECT ON TABLE "public"."m2_tombamentos_predio" TO "authenticated";



GRANT ALL ON TABLE "public"."m2_transacoes" TO "service_role";
GRANT SELECT ON TABLE "public"."m2_transacoes" TO "anon";
GRANT SELECT ON TABLE "public"."m2_transacoes" TO "authenticated";



GRANT ALL ON TABLE "public"."m2_unidades" TO "service_role";
GRANT SELECT ON TABLE "public"."m2_unidades" TO "anon";
GRANT SELECT ON TABLE "public"."m2_unidades" TO "authenticated";



GRANT ALL ON TABLE "public"."m2_uso_bairros" TO "service_role";



GRANT ALL ON TABLE "public"."m2_uso_mcp" TO "service_role";



GRANT ALL ON TABLE "public"."m2_uso_resumo" TO "service_role";



GRANT ALL ON TABLE "public"."m2_vitrines_interessados" TO "service_role";



ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";







