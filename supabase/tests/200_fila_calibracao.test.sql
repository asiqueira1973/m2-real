-- Épico 8.20 (regra 11.24): fila de calibração sob demanda.
-- m2_enfileira_calibracao(prédio, token, máximo por conta em 24 h, dias de recoleta) põe o prédio na
-- fila uma vez só; não enfileira prédio coletado há pouco; respeita o limite por conta; sem token, não entra.
begin;
select plan(14);

insert into public.m2_predios (id, chave_predio, setor, quadra, numero_condominio, bairro_id, logradouro, numero, cep, exercicio_iptu, ultima_coleta_em) values
  ('00000000-0000-0000-0000-0000000020a1', '999-920-01-1', '999', '920', '01-1', (select id from public.m2_bairros where slug = 'pinheiros'), 'RUA FILA', 1, '05415011', 2099, null),
  ('00000000-0000-0000-0000-0000000020a2', '999-920-02-1', '999', '920', '02-1', (select id from public.m2_bairros where slug = 'pinheiros'), 'RUA FILA', 2, '05415011', 2099, null),
  ('00000000-0000-0000-0000-0000000020a3', '999-920-03-1', '999', '920', '03-1', (select id from public.m2_bairros where slug = 'pinheiros'), 'RUA FILA', 3, '05415011', 2099, now() - interval '10 days'),
  ('00000000-0000-0000-0000-0000000020a4', '999-920-04-1', '999', '920', '04-1', (select id from public.m2_bairros where slug = 'pinheiros'), 'RUA FILA', 4, '05415011', 2099, null);

insert into public.m2_clientes (id, google_sub, email) values
  ('00000000-0000-0000-0000-0000000020c1', 'sub-fila', 'fila@m2.test');
insert into public.m2_tokens_mcp (id, cliente_id, prefixo, hash_token) values
  ('00000000-0000-0000-0000-0000000020d1', '00000000-0000-0000-0000-0000000020c1', 'fpq_mcp_f', 'tok-fila');

select has_table('public', 'm2_fila_calibracao', '8.20: tabela da fila existe');
select has_column('public', 'm2_execucoes_ingestao', 'creditos_firecrawl', '8.20: execução guarda os créditos do Firecrawl');

select is(public.m2_enfileira_calibracao('00000000-0000-0000-0000-0000000020a1', '00000000-0000-0000-0000-0000000020d1', 2, 90), 'na_fila',
  '11.24: prédio novo entra na fila');
select is(public.m2_enfileira_calibracao('00000000-0000-0000-0000-0000000020a1', '00000000-0000-0000-0000-0000000020d1', 2, 90), 'na_fila',
  '11.24: consultar de novo não duplica');
select is((select count(*)::int from public.m2_fila_calibracao where predio_id = '00000000-0000-0000-0000-0000000020a1'), 1,
  '11.24: um registro por prédio');
select is((select cliente_id from public.m2_fila_calibracao where predio_id = '00000000-0000-0000-0000-0000000020a1'),
  '00000000-0000-0000-0000-0000000020c1'::uuid, '11.24: a fila guarda a conta de quem consultou');

select is(public.m2_enfileira_calibracao('00000000-0000-0000-0000-0000000020a3', '00000000-0000-0000-0000-0000000020d1', 2, 90), 'coletado',
  '11.24: prédio coletado há menos de 90 dias não entra');
select is(public.m2_enfileira_calibracao('00000000-0000-0000-0000-0000000020a2', null, 2, 90), 'sem_conta',
  '11.24: sem token (chave do painel), não entra');

select is(public.m2_enfileira_calibracao('00000000-0000-0000-0000-0000000020a2', '00000000-0000-0000-0000-0000000020d1', 2, 90), 'na_fila',
  '11.24: 2º prédio da conta entra');
select is(public.m2_enfileira_calibracao('00000000-0000-0000-0000-0000000020a4', '00000000-0000-0000-0000-0000000020d1', 2, 90), 'limite',
  '11.24: 3º prédio da conta em 24 h passa do limite');

update public.m2_fila_calibracao set status = 'coletado', coletado_em = now() - interval '100 days' where predio_id = '00000000-0000-0000-0000-0000000020a1';
select is(public.m2_enfileira_calibracao('00000000-0000-0000-0000-0000000020a1', '00000000-0000-0000-0000-0000000020d1', 5, 90), 'na_fila',
  '11.24: coletado há mais de 90 dias volta para a fila');

-- Leitura só do admin (6.4): usuário logado que não é admin não vê a fila (RLS); anon nem chega à tabela (grants).
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000020f9","role":"authenticated"}', true);
select is((select count(*)::int from public.m2_fila_calibracao), 0, '8.20: quem não é admin não lê a fila');
reset role;

set local role anon;
select throws_ok($$select count(*) from public.m2_fila_calibracao$$, '42501', null, '8.20: anon não lê a fila');
select throws_ok($$select public.m2_enfileira_calibracao('00000000-0000-0000-0000-0000000020a1', null, 2, 90)$$,
  '42501', null, '8.20: só o service role chama a função');

select * from finish();
rollback;
