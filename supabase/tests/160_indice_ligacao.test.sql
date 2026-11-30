-- Bug (8.14, produção): m2_ligar_transacoes_unidades passava dos 8 s com ~92 mil guias sem unidade
-- (varredura do índice inteiro de sql). Precisa de índice parcial nas guias sem unidade (seção 9.2).
-- Bug (8.17, produção): mesmo com o índice, cruzar as ~92 mil guias com as ~403 mil unidades a cada
-- calibração estourava os 8 s. A ligação passa a ser incremental: só unidades criadas desde p_desde.
begin;
select plan(7);
select has_index('public', 'm2_transacoes', 'm2_transacoes_sql_sem_unidade_idx', 'índice parcial de sql nas guias sem unidade (9.2)');
select has_index('public', 'm2_unidades', 'm2_unidades_criado_em_idx', '8.17: índice de criado_em das unidades (ligação incremental)');
select has_function('public', 'm2_ligar_transacoes_unidades', array['timestamp with time zone'], '8.17: ligação recebe p_desde');

-- Fixtures: prédio, unidade antiga (criada há 10 dias) e unidade nova; uma guia sem unidade para cada.
insert into public.m2_execucoes_ingestao (id, fonte, rotina, referencia, status) values
  ('00000000-0000-0000-0000-0000000016e1', 'itbi', 'ingestao-itbi', '2099', 'concluida');
insert into public.m2_predios (id, chave_predio, setor, quadra, numero_condominio, bairro_id, logradouro, numero, cep, exercicio_iptu)
values ('00000000-0000-0000-0000-0000000016d1', '998-998-98-8', '998', '998', '98-8',
        (select id from public.m2_bairros where slug = 'pinheiros'), 'RUA TESTE', 1, '05415011', 2099);
insert into public.m2_unidades (id, sql, predio_id, tipo_unidade, uso_iptu, area_construida, criado_em) values
  ('00000000-0000-0000-0000-0000000016b1', '99899899801', '00000000-0000-0000-0000-0000000016d1', 'apartamento', 'Apartamento em condomínio', 100, now() - interval '10 days'),
  ('00000000-0000-0000-0000-0000000016b2', '99899899802', '00000000-0000-0000-0000-0000000016d1', 'apartamento', 'Apartamento em condomínio', 100, now());
insert into public.m2_transacoes (id, hash_linha, execucao_id, sql, bairro_id, origem_bairro, logradouro, natureza, eh_compra_venda, data_transacao, mes_referencia, valor_declarado) values
  ('00000000-0000-0000-0000-000000001671', 'h-antiga', '00000000-0000-0000-0000-0000000016e1', '99899899801', (select id from public.m2_bairros where slug = 'pinheiros'), 'campo', 'R TESTE', '1.Compra e venda', true, '2099-01-10', '2099-01-01', 100),
  ('00000000-0000-0000-0000-000000001672', 'h-nova', '00000000-0000-0000-0000-0000000016e1', '99899899802', (select id from public.m2_bairros where slug = 'pinheiros'), 'campo', 'R TESTE', '1.Compra e venda', true, '2099-01-10', '2099-01-01', 100);

select is(public.m2_ligar_transacoes_unidades(now() - interval '1 day'), 1, '8.17: com p_desde, liga só a guia da unidade nova');
select is((select unidade_id from public.m2_transacoes where id = '00000000-0000-0000-0000-000000001671'), null, '8.17: a guia da unidade antiga fica para a varredura completa');
-- Em comandos separados: dentro de um mesmo comando, a subconsulta não vê o que a função gravou.
select ok(public.m2_ligar_transacoes_unidades(null) >= 1, '8.17: com p_desde nulo, varredura completa (banco novo)');
select is((select unidade_id from public.m2_transacoes where id = '00000000-0000-0000-0000-000000001671'),
  '00000000-0000-0000-0000-0000000016b1'::uuid, '8.17: a varredura completa liga a guia da unidade antiga');
select * from finish();
rollback;
