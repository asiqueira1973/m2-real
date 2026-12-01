-- Bug (30/11/2026, produção): logo depois da recarga do IPTU 2026 (+35 mil unidades), a ligação
-- incremental (8.17) pegou todas as unidades novas de uma vez e estourou os 8 s do PostgREST.
-- A ligação tardia (seção 9.2) passa a andar em lotes de unidades, com cursor (criado_em, id).
begin;
select plan(20);
select has_function('public', 'm2_ligar_transacoes_unidades_lote',
  array['integer', 'timestamp with time zone', 'timestamp with time zone', 'uuid'], '9.2: ligação em lotes existe');
select ok(not has_function_privilege('anon', 'public.m2_ligar_transacoes_unidades_lote(integer, timestamptz, timestamptz, uuid)', 'execute'),
  'anon não executa a ligação em lotes');
select ok(not has_function_privilege('authenticated', 'public.m2_ligar_transacoes_unidades_lote(integer, timestamptz, timestamptz, uuid)', 'execute'),
  'authenticated não executa a ligação em lotes');
select ok(has_function_privilege('service_role', 'public.m2_ligar_transacoes_unidades_lote(integer, timestamptz, timestamptz, uuid)', 'execute'),
  'service_role (calibração) executa a ligação em lotes');

-- Fixtures: uma unidade antiga (há 10 dias) e três novas com o MESMO criado_em (um lote do IPTU
-- nasce com o mesmo now()); uma guia sem unidade para cada.
insert into public.m2_execucoes_ingestao (id, fonte, rotina, referencia, status) values
  ('00000000-0000-0000-0000-0000000020e1', 'itbi', 'ingestao-itbi', '2099', 'concluida');
insert into public.m2_predios (id, chave_predio, setor, quadra, numero_condominio, bairro_id, logradouro, numero, cep, exercicio_iptu)
values ('00000000-0000-0000-0000-0000000020d1', '997-997-97-7', '997', '997', '97-7',
        (select id from public.m2_bairros where slug = 'pinheiros'), 'RUA TESTE', 1, '05415011', 2099);
insert into public.m2_unidades (id, sql, predio_id, tipo_unidade, uso_iptu, area_construida, criado_em) values
  ('00000000-0000-0000-0000-0000000020b0', '99799799700', '00000000-0000-0000-0000-0000000020d1', 'apartamento', 'Apartamento em condomínio', 100, '2099-01-01 00:00:00+00'),
  ('00000000-0000-0000-0000-0000000020b1', '99799799701', '00000000-0000-0000-0000-0000000020d1', 'apartamento', 'Apartamento em condomínio', 100, '2099-01-11 00:00:00.123456+00'),
  ('00000000-0000-0000-0000-0000000020b2', '99799799702', '00000000-0000-0000-0000-0000000020d1', 'apartamento', 'Apartamento em condomínio', 100, '2099-01-11 00:00:00.123456+00'),
  ('00000000-0000-0000-0000-0000000020b3', '99799799703', '00000000-0000-0000-0000-0000000020d1', 'apartamento', 'Apartamento em condomínio', 100, '2099-01-11 00:00:00.123456+00');
insert into public.m2_transacoes (id, hash_linha, execucao_id, sql, bairro_id, origem_bairro, logradouro, natureza, eh_compra_venda, data_transacao, mes_referencia, valor_declarado)
select ('00000000-0000-0000-0000-00000000207' || n)::uuid, 'h-lote-' || n, '00000000-0000-0000-0000-0000000020e1', '9979979970' || n,
       (select id from public.m2_bairros where slug = 'pinheiros'), 'campo', 'R TESTE', '1.Compra e venda', true, '2099-01-10', '2099-01-01', 100
  from generate_series(0, 3) n;

-- 1º lote: 2 das 3 unidades novas; o cursor é a 2ª, em ordem de (criado_em, id).
create temp table lote1 as
  select * from public.m2_ligar_transacoes_unidades_lote(2, '2099-01-10 00:00:00+00');
select is((select processadas from lote1), 2, '1º lote olha 2 unidades');
select is((select ligadas from lote1), 2, '1º lote liga as 2 guias');
select is((select cursor_id from lote1), '00000000-0000-0000-0000-0000000020b2'::uuid, 'cursor é a última unidade do lote');
select is((select cursor_criado_em from lote1), '2099-01-11 00:00:00.123456+00'::timestamptz, 'cursor guarda o criado_em com microssegundos');

-- 2º lote a partir do cursor: só a 3ª unidade, mesmo com o mesmo criado_em das anteriores.
create temp table lote2 as
  select * from public.m2_ligar_transacoes_unidades_lote(2, '2099-01-10 00:00:00+00',
    (select cursor_criado_em from lote1), (select cursor_id from lote1));
select is((select processadas from lote2), 1, '2º lote pega só a unidade que faltava (lote incompleto encerra)');
select is((select ligadas from lote2), 1, '2º lote liga a guia que faltava');
select is((select cursor_id from lote2), '00000000-0000-0000-0000-0000000020b3'::uuid, 'cursor do 2º lote é a 3ª unidade');
select is((select count(*)::int from public.m2_transacoes where hash_linha like 'h-lote-%' and unidade_id is not null and sql <> '99799799700'), 3,
  'as 3 guias das unidades novas foram ligadas, sem perder nenhuma entre lotes');
select is((select unidade_id from public.m2_transacoes where hash_linha = 'h-lote-0'), null, 'p_desde deixa a unidade antiga de fora');

-- Lote vazio: nada depois do último cursor.
create temp table lote3 as
  select * from public.m2_ligar_transacoes_unidades_lote(2, '2099-01-10 00:00:00+00',
    (select cursor_criado_em from lote2), (select cursor_id from lote2));
select is((select processadas from lote3), 0, 'depois do último cursor, o lote vem vazio');
select is((select cursor_id from lote3), null, 'lote vazio devolve cursor nulo');

-- Sem p_desde: varredura completa, também em lotes; liga a guia da unidade antiga.
create temp table lote4 as
  select * from public.m2_ligar_transacoes_unidades_lote(1000000);
select ok((select processadas from lote4) >= 4, 'sem p_desde, olha todas as unidades');
select is((select unidade_id from public.m2_transacoes where hash_linha = 'h-lote-0'),
  '00000000-0000-0000-0000-0000000020b0'::uuid, 'sem p_desde, liga a guia da unidade antiga');

select throws_ok($$select * from public.m2_ligar_transacoes_unidades_lote(0)$$, '22023', null, 'p_limite precisa ser positivo');
select throws_ok($$select * from public.m2_ligar_transacoes_unidades_lote(10, null, now(), null)$$, '22023', null, 'cursor pela metade é erro (só criado_em)');
select throws_ok($$select * from public.m2_ligar_transacoes_unidades_lote(10, null, null, gen_random_uuid())$$, '22023', null, 'cursor pela metade é erro (só id)');
select * from finish();
rollback;
