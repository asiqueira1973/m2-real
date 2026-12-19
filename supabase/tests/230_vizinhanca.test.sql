-- Épico 8.23 (regra 11.27): escolas e comércio perto do prédio, com troca de carga ativa.
-- m2_ativar_carga_vizinhanca só troca para uma carga com linhas; m2_apagar_cargas_inativas apaga em lotes
-- o que não é da carga ativa; m2_vizinhanca_predio lê só a carga ativa, nos dois raios.
begin;
select plan(27);

-- Isola o teste de uma carga real já gravada no banco local (desfeito no rollback).
delete from public.m2_cargas_vizinhanca;
delete from public.m2_escolas;
delete from public.m2_comercios;

select has_table('public', 'm2_escolas', '8.23: tabela das escolas existe');
select has_table('public', 'm2_comercios', '8.23: tabela do comércio existe');
select hasnt_column('public', 'm2_comercios', 'cnpj', '11.27: o comércio não guarda CNPJ (princípio 4)');
select has_column('public', 'm2_comercios', 'nome', '8.25: o comércio guarda o nome fantasia (decisão do usuário, 18/12/2026)');
select hasnt_column('public', 'm2_comercios', 'razao_social', '8.25: nem a razão social (princípio 4)');

-- Prédio em (-23.5, -46.7); um segundo prédio sem coordenadas.
insert into public.m2_censo_setores (cd_setor, latitude, longitude) values ('999999900000101', -23.5, -46.7);
insert into public.m2_predios (id, chave_predio, setor, quadra, numero_condominio, bairro_id, logradouro, numero, cep, exercicio_iptu, censo_setor, censo_metodo, latitude, longitude) values
  ('00000000-0000-0000-0000-0000000023a1', '999-923-01-1', '999', '923', '01-1', (select id from public.m2_bairros where slug = 'pinheiros'), 'RUA VIZINHA', 1, '05415011', 2099, '999999900000101', 'endereco', -23.5, -46.7),
  ('00000000-0000-0000-0000-0000000023a2', '999-923-02-1', '999', '923', '02-1', (select id from public.m2_bairros where slug = 'pinheiros'), 'RUA VIZINHA', 2, '05415011', 2099, null, null, null, null);

-- Sem carga ativa: referência nula e nada contado.
select is(public.m2_vizinhanca_predio('00000000-0000-0000-0000-0000000023a1', 1000, 500, 5) ->> 'escolas_referencia', null,
  '11.27: sem carga, a fonte vem sem referência');
select is(public.m2_vizinhanca_predio('00000000-0000-0000-0000-0000000023a2', 1000, 500, 5), null,
  '11.27: prédio sem coordenadas não tem vizinhança');

select throws_ok($$select public.m2_ativar_carga_vizinhanca('escolas', '00000000-0000-0000-0000-00000000c001', 'Censo Escolar 2099')$$, 'P0001', null,
  '11.27: carga vazia não vira carga ativa');

-- Carga 1 das escolas: a 0 m (particular), ~300 m (municipal), ~900 m (estadual), ~2 km (fora do raio).
insert into public.m2_escolas (carga, co_entidade, nome, rede, infantil, fundamental, medio, latitude, longitude, metodo) values
  ('00000000-0000-0000-0000-00000000c001', 1, 'ESCOLA PERTO', 'particular', true, true, false, -23.500000, -46.700000, 'endereco'),
  ('00000000-0000-0000-0000-00000000c001', 2, 'EMEI MEIO', 'municipal', true, false, false, -23.497305, -46.700000, 'numero_vizinho'),
  ('00000000-0000-0000-0000-00000000c001', 3, 'EE LONGE', 'estadual', false, true, true, -23.491915, -46.700000, 'cep'),
  ('00000000-0000-0000-0000-00000000c001', 4, 'FORA DO RAIO', 'particular', false, true, false, -23.482000, -46.700000, 'endereco');
select is(public.m2_ativar_carga_vizinhanca('escolas', '00000000-0000-0000-0000-00000000c001', 'Censo Escolar 2099'), 4,
  '11.27: ativa a carga com as linhas gravadas');

select is((public.m2_vizinhanca_predio('00000000-0000-0000-0000-0000000023a1', 1000, 500, 5) ->> 'escolas_total')::int, 3,
  '11.27: conta as escolas a até 1 km');
select is((public.m2_vizinhanca_predio('00000000-0000-0000-0000-0000000023a1', 1000, 500, 5) ->> 'escolas_publicas')::int, 2,
  '11.27: públicas = federal, estadual e municipal');
select is((public.m2_vizinhanca_predio('00000000-0000-0000-0000-0000000023a1', 1000, 500, 5) ->> 'escolas_particulares')::int, 1,
  '11.27: particulares');
select is(jsonb_array_length(public.m2_vizinhanca_predio('00000000-0000-0000-0000-0000000023a1', 1000, 500, 2) -> 'escolas'), 2,
  '11.27: lista só as N mais próximas');
select is(public.m2_vizinhanca_predio('00000000-0000-0000-0000-0000000023a1', 1000, 500, 5) -> 'escolas' -> 1 ->> 'nome', 'EMEI MEIO',
  '11.27: em ordem de distância');
select ok((public.m2_vizinhanca_predio('00000000-0000-0000-0000-0000000023a1', 1000, 500, 5) -> 'escolas' -> 1 ->> 'distancia_m')::int between 290 and 310,
  '11.27: distância em metros, por haversine');

-- Carga 2 (nova) ainda não ativa: a consulta continua na carga 1.
insert into public.m2_escolas (carga, co_entidade, nome, rede, infantil, fundamental, medio, latitude, longitude, metodo) values
  ('00000000-0000-0000-0000-00000000c002', 1, 'ESCOLA PERTO', 'particular', true, true, false, -23.500000, -46.700000, 'endereco');
select is((public.m2_vizinhanca_predio('00000000-0000-0000-0000-0000000023a1', 1000, 500, 5) ->> 'escolas_total')::int, 3,
  '11.27: carga em andamento não aparece');
select is(public.m2_ativar_carga_vizinhanca('escolas', '00000000-0000-0000-0000-00000000c002', 'Censo Escolar 2100'), 1,
  '11.27: troca para a carga nova');
select is(public.m2_apagar_cargas_inativas('escolas', 2), 2, '11.27: apaga a carga velha em lotes');
select is(public.m2_apagar_cargas_inativas('escolas', 1000), 2, '11.27: até acabar');
select is(public.m2_apagar_cargas_inativas('escolas', 1000), 0, '11.27: e para quando não sobra nada');

-- Comércio: 2 padarias a ~100 m, 1 farmácia a ~400 m, 1 mercado a ~900 m (fora dos 500 m).
insert into public.m2_comercios (carga, grupo, latitude, longitude, metodo) values
  ('00000000-0000-0000-0000-00000000d001', 'padaria', -23.499100, -46.700000, 'endereco'),
  ('00000000-0000-0000-0000-00000000d001', 'padaria', -23.499100, -46.700100, 'endereco'),
  ('00000000-0000-0000-0000-00000000d001', 'farmacia', -23.496400, -46.700000, 'logradouro'),
  ('00000000-0000-0000-0000-00000000d001', 'mercado', -23.491915, -46.700000, 'cep');
select is(public.m2_ativar_carga_vizinhanca('comercios', '00000000-0000-0000-0000-00000000d001', 'CNPJ 2099-12'), 4, '11.27: ativa o comércio');
select is(public.m2_vizinhanca_predio('00000000-0000-0000-0000-0000000023a1', 1000, 500, 5) -> 'comercio', '{"padaria": 2, "farmacia": 1}'::jsonb,
  '11.27: conta o comércio por grupo a até 500 m');

-- 8.25: nomes por grupo, os mais próximos primeiro, sem os sem nome e só até N por grupo; raio de 300 m.
insert into public.m2_comercios (carga, grupo, nome, latitude, longitude, metodo) values
  ('00000000-0000-0000-0000-00000000d002', 'padaria', 'PADARIA LONGE', -23.497800, -46.700000, 'endereco'),
  ('00000000-0000-0000-0000-00000000d002', 'padaria', 'PADARIA PERTO', -23.499500, -46.700000, 'endereco'),
  ('00000000-0000-0000-0000-00000000d002', 'padaria', null, -23.499900, -46.700000, 'endereco'),
  ('00000000-0000-0000-0000-00000000d002', 'padaria', 'PADARIA MEIO', -23.499000, -46.700000, 'endereco'),
  ('00000000-0000-0000-0000-00000000d002', 'farmacia', 'FARMACIA A 400 M', -23.496400, -46.700000, 'endereco');
select is(public.m2_ativar_carga_vizinhanca('comercios', '00000000-0000-0000-0000-00000000d002', 'CNPJ 2100-01'), 5, '8.25: ativa o comércio com nomes');
select is(public.m2_vizinhanca_predio('00000000-0000-0000-0000-0000000023a1', 1000, 300, 5, 2) -> 'comercio', '{"padaria": 4}'::jsonb,
  '8.25: a até 300 m conta também os sem nome, e a farmácia a 400 m fica fora');
select is(public.m2_vizinhanca_predio('00000000-0000-0000-0000-0000000023a1', 1000, 300, 5, 2) -> 'comercio_proximos' -> 'padaria',
  '[{"nome": "PADARIA PERTO", "distancia_m": 56}, {"nome": "PADARIA MEIO", "distancia_m": 111}]'::jsonb,
  '8.25: os N mais próximos com nome, por grupo, com a distância');
select is(public.m2_vizinhanca_predio('00000000-0000-0000-0000-0000000023a1', 1000, 300, 5) -> 'comercio_proximos', '{}'::jsonb,
  '8.25: a chamada antiga, sem o último argumento, não lista nomes');

-- Usuário comum (não admin) não lê as tabelas nem chama a função.
set local role authenticated;
select throws_ok($$select public.m2_vizinhanca_predio('00000000-0000-0000-0000-0000000023a1', 1000, 500, 5)$$, '42501', null,
  '11.27: só o servidor consulta a vizinhança');
reset role;

select * from finish();
rollback;
