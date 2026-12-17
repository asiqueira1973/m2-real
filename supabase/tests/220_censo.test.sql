-- Épico 8.22 (regra 11.26): setores do Censo 2022, ligação dos prédios e entorno num raio.
-- m2_ligar_predios_censo grava setor, método e coordenadas em lote (e desfaz com setor nulo);
-- m2_entorno_predio soma os setores do raio e os da cidade, sem os valores protegidos por sigilo.
begin;
select plan(20);

select has_table('public', 'm2_censo_setores', '8.22: tabela dos setores existe');
select col_is_pk('public', 'm2_censo_setores', 'cd_setor', '8.22: um registro por setor');
select has_column('public', 'm2_predios', 'censo_metodo', '11.26: o prédio guarda o método da ligação (princípio 5)');

-- Setores: A no prédio, B a ~300 m, C a ~2 km (fora do raio), D a ~100 m com valores protegidos (nulos).
insert into public.m2_censo_setores (cd_setor, latitude, longitude, moradores, domicilios, domicilios_ocupados, apartamentos, moradores_ate_14, moradores_60_mais) values
  ('999999900000001', -23.500000, -46.700000, 600, 300, 250, 200, 60, 150),
  ('999999900000002', -23.497305, -46.700000, 500, 220, 200, 50, 100, 80),
  ('999999900000003', -23.482000, -46.700000, 900, 400, 380, 10, 200, 90),
  ('999999900000004', -23.500900, -46.700000, 40, 20, 18, null, null, null),
  ('999999900000005', null, null, 1000, 400, 380, 100, 100, 100);

select throws_ok($$insert into public.m2_censo_setores (cd_setor, latitude, longitude) values ('35503080400003P', -23.5, -46.7)$$, '23514', null,
  '11.26: código do setor com 15 dígitos, sem o sufixo');

select throws_ok($$insert into public.m2_censo_setores (cd_setor, latitude, longitude) values ('999999900000009', -23.5, null)$$, '23514', null,
  '11.26: centro com latitude e longitude, ou sem nenhuma');

insert into public.m2_predios (id, chave_predio, setor, quadra, numero_condominio, bairro_id, logradouro, numero, cep, exercicio_iptu) values
  ('00000000-0000-0000-0000-0000000022a1', '999-922-01-1', '999', '922', '01-1', (select id from public.m2_bairros where slug = 'pinheiros'), 'RUA CENSO', 1, '05415011', 2099),
  ('00000000-0000-0000-0000-0000000022a2', '999-922-02-1', '999', '922', '02-1', (select id from public.m2_bairros where slug = 'pinheiros'), 'RUA CENSO', 2, '05415011', 2099);

select is(public.m2_ligar_predios_censo('[{"id":"00000000-0000-0000-0000-0000000022a1","censo_setor":"999999900000001","censo_metodo":"endereco","latitude":-23.5,"longitude":-46.7}]'::jsonb), 1,
  '11.26: liga o prédio em lote');
select is((select censo_metodo::text from public.m2_predios where id = '00000000-0000-0000-0000-0000000022a1'), 'endereco',
  '11.26: grava o método');

select throws_ok($$update public.m2_predios set censo_setor = '999999900000001' where id = '00000000-0000-0000-0000-0000000022a2'$$, '23514', null,
  '11.26: setor sem método e coordenadas é recusado');

-- Entorno com raio de 500 m: A, B e D; C fica fora. D entra nas somas só onde tem valor.
select is((select setores from public.m2_entorno_predio('00000000-0000-0000-0000-0000000022a1', 500) where area = 'entorno'), 3,
  '11.26: soma os setores a até 500 m');
select is((select moradores from public.m2_entorno_predio('00000000-0000-0000-0000-0000000022a1', 500) where area = 'entorno'), 1140::bigint,
  '11.26: moradores do raio');
select is((select apartamentos from public.m2_entorno_predio('00000000-0000-0000-0000-0000000022a1', 500) where area = 'entorno'), 250::bigint,
  '11.26: apartamentos sem os valores protegidos');
select is((select ocupados_com_tipo from public.m2_entorno_predio('00000000-0000-0000-0000-0000000022a1', 500) where area = 'entorno'), 450::bigint,
  '11.26: o denominador dos apartamentos só conta setores com o tipo');
select is((select moradores_com_idade from public.m2_entorno_predio('00000000-0000-0000-0000-0000000022a1', 500) where area = 'entorno'), 1100::bigint,
  '11.26: o denominador das idades só conta setores com idade');
select is((select setores from public.m2_entorno_predio('00000000-0000-0000-0000-0000000022a1', 200) where area = 'entorno'), 2,
  '11.26: raio menor, menos setores');
select ok((select setores >= 4 from public.m2_entorno_predio('00000000-0000-0000-0000-0000000022a1', 500) where area = 'cidade'),
  '11.26: devolve a cidade para comparar');
select is((select count(*)::int from public.m2_entorno_predio('00000000-0000-0000-0000-0000000022a1', 50000) where area = 'entorno'), 1,
  '11.26: setor sem centro não entra em nenhum raio');
select ok((select moradores >= 3040 from public.m2_entorno_predio('00000000-0000-0000-0000-0000000022a1', 50000) where area = 'cidade'),
  '11.26: setor sem centro conta na cidade');
select is_empty($$select * from public.m2_entorno_predio('00000000-0000-0000-0000-0000000022a2', 500)$$,
  '11.26: prédio sem setor não tem entorno');

select is(public.m2_ligar_predios_censo('[{"id":"00000000-0000-0000-0000-0000000022a1","censo_setor":null,"censo_metodo":null,"latitude":null,"longitude":null}]'::jsonb), 1,
  '11.26: setor nulo desfaz a ligação (carga idempotente)');

set local role authenticated;
select throws_ok($$select * from public.m2_entorno_predio('00000000-0000-0000-0000-0000000022a1', 500)$$, '42501', null,
  '3.5: só o servidor calcula o entorno');
reset role;

select * from finish();
rollback;
