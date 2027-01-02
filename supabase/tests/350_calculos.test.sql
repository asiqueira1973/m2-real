-- Épico 8.38 (regra 11.34): cota da calculadora de venda por categoria, no mês de São Paulo, busca da rua e sem acesso pela API.
begin;
select plan(18);

insert into public.m2_clientes (id, google_sub, email, categoria) values
  ('00000000-0000-0000-0000-0000000035c1', 'sub-350-1', 'basico350@exemplo.com', 'basico'),
  ('00000000-0000-0000-0000-0000000035c2', 'sub-350-2', 'pro350@exemplo.com', 'pro'),
  ('00000000-0000-0000-0000-0000000035c3', 'sub-350-3', 'admin350@exemplo.com', 'admin');

select is((select usados || '/' || limite from public.m2_cota_calculo('00000000-0000-0000-0000-0000000035c1', 2, 30)), '0/2', 'Básico começa em zero');
select is((select permitido::text || '/' || usados || '/' || limite from public.m2_registra_calculo('00000000-0000-0000-0000-0000000035c1', 2, 30)), 'true/1/2', '1º cálculo registrado');
select is((select permitido::text || '/' || usados || '/' || limite from public.m2_registra_calculo('00000000-0000-0000-0000-0000000035c1', 2, 30)), 'true/2/2', '2º ainda cabe');
select is((select permitido::text || '/' || usados || '/' || limite from public.m2_registra_calculo('00000000-0000-0000-0000-0000000035c1', 2, 30)), 'false/2/2', '3º passa do limite');
select is((select count(*)::int from public.m2_calculos where cliente_id = '00000000-0000-0000-0000-0000000035c1'), 2, 'recusado não grava');

update public.m2_calculos set criado_em = now() - interval '40 days' where cliente_id = '00000000-0000-0000-0000-0000000035c1';
select is((select usados from public.m2_cota_calculo('00000000-0000-0000-0000-0000000035c1', 2, 30)), 0, 'mês anterior fora da conta');

select is((select limite from public.m2_cota_calculo('00000000-0000-0000-0000-0000000035c2', 2, 30)), 30, 'Pro tem o limite do Pro');
select is((select permitido::text || '/' || coalesce(limite::text, 'sem') from public.m2_registra_calculo('00000000-0000-0000-0000-0000000035c3', 0, 0)), 'true/sem', 'Admin não tem cota');
select throws_ok($$ select * from public.m2_registra_calculo('00000000-0000-0000-0000-0000000035ff', 2, 30) $$, 'P0001', 'conta_inexistente', 'conta inexistente é erro');

-- Busca da rua: bairros e prédios de teste com nomes que não existem na base.
insert into public.m2_bairros (nome, slug, prefixos_cep, padroes_nome) values
  ('Bairro Um 350', 'bairro-um-350', '{}', '{}'), ('Bairro Dois 350', 'bairro-dois-350', '{}', '{}');
insert into public.m2_predios (chave_predio, setor, quadra, numero_condominio, bairro_id, logradouro, numero, cep, exercicio_iptu)
select '935-' || x.q || '-' || x.c, '935', x.q, x.c, b.id, x.rua, x.n, '00000000', 2099
  from (values ('001', '01', 'RUA ZUMBALEIA', 10, 'bairro-um-350'), ('001', '02', 'RUA ZUMBALEIA', 20, 'bairro-um-350'),
               ('002', '01', 'RUA ZUMBALEIA', 900, 'bairro-dois-350'), ('003', '01', 'RUA ZUMBALEIRA', 5, 'bairro-um-350')) x(q, c, rua, n, slug)
  join public.m2_bairros b on b.slug = x.slug;
select results_eq($$ select logradouro, bairro_slug, predios from public.m2_buscar_rua('zumbaléia') $$,
  $$ values ('RUA ZUMBALEIA'::text, 'bairro-um-350'::text, 2), ('RUA ZUMBALEIA', 'bairro-dois-350', 1) $$, 'nome igual: uma linha por bairro, sem as parecidas');
select is((select count(*)::int from public.m2_buscar_rua('Rua Zumbaleia, 10 apto 32')), 2, 'número e complemento são ignorados');
select is((select string_agg(bairro_slug, ',') from public.m2_buscar_rua('Rua Zumbaleia', 'bairro-dois-350')), 'bairro-dois-350', 'bairro escolhido filtra');
select ok((select count(*) from public.m2_buscar_rua('Rua Zumbalea', 'bairro-um-350')) >= 1, 'erro de digitação acha as parecidas');
select is((select count(*)::int from public.m2_buscar_rua('')), 0, 'texto vazio não acha nada');
select is((select count(*)::int from public.m2_buscar_rua('xyzwqk')), 0, 'sem semelhança não acha nada');

set local role anon;
select throws_ok($$ select * from public.m2_buscar_rua('Rua Zumbaleia') $$, '42501', null, 'anon não busca rua');
select throws_ok($$ select * from public.m2_registra_calculo('00000000-0000-0000-0000-0000000035c1', 2, 30) $$, '42501', null, 'anon não registra');
select throws_ok($$ select * from public.m2_calculos $$, '42501', null, 'anon não lê');
reset role;

select * from finish();
rollback;
