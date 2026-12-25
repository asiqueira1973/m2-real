-- Épico 8.31 (regra 11.27): os 13 grupos novos do comércio existem no enum e m2_vizinhanca_predio os conta e
-- lista com nome como os cinco do 8.23, sem mudar a função.
begin;
select plan(5);

delete from public.m2_cargas_vizinhanca;
delete from public.m2_escolas;
delete from public.m2_comercios;

select ok(
  enum_range(null::public.m2_grupo_comercio)::text[] @> array['papelaria', 'banca_jornal', 'acougue', 'pet_shop', 'veterinario', 'lavanderia', 'salao_beleza', 'chaveiro', 'hospital', 'clinica', 'laboratorio', 'posto_combustivel', 'banco'],
  '8.31: o grupo do comércio tem os 13 tipos novos');
select is(array_length(enum_range(null::public.m2_grupo_comercio), 1), 18, '8.31: 5 do 8.23 + 13 do 8.31');

insert into public.m2_censo_setores (cd_setor, latitude, longitude) values ('999999900000131', -23.5, -46.7);
insert into public.m2_predios (id, chave_predio, setor, quadra, numero_condominio, bairro_id, logradouro, numero, cep, exercicio_iptu, censo_setor, censo_metodo, latitude, longitude) values
  ('00000000-0000-0000-0000-0000000831a1', '999-931-01-1', '999', '931', '01-1', (select id from public.m2_bairros where slug = 'pinheiros'), 'RUA SERVICOS', 1, '05415011', 2099, '999999900000131', 'endereco', -23.5, -46.7);

-- Posto a ~900 m, papelaria a ~100 m (com nome) e outra papelaria sem nome (MEI) a ~200 m.
insert into public.m2_comercios (carga, grupo, latitude, longitude, metodo, nome) values
  ('00000000-0000-0000-0000-0000000831c1', 'posto_combustivel', -23.491915, -46.700000, 'endereco', 'POSTO TESTE'),
  ('00000000-0000-0000-0000-0000000831c1', 'papelaria', -23.499102, -46.700000, 'endereco', 'PAPELARIA TESTE'),
  ('00000000-0000-0000-0000-0000000831c1', 'papelaria', -23.498204, -46.700000, 'cep', null);
select is(public.m2_ativar_carga_vizinhanca('comercios', '00000000-0000-0000-0000-0000000831c1', 'CNPJ 2099-01'), 3,
  '8.31: a carga com os grupos novos vira carga ativa');

select is(public.m2_vizinhanca_predio('00000000-0000-0000-0000-0000000831a1', 0, 300, 0, 3) -> 'comercio',
  '{"papelaria": 2}'::jsonb, '8.31: a 300 m conta as duas papelarias e não o posto');
select is((public.m2_vizinhanca_predio('00000000-0000-0000-0000-0000000831a1', 0, 1000, 0, 3) -> 'comercio_proximos' -> 'posto_combustivel' -> 0 ->> 'nome'),
  'POSTO TESTE', '8.31: num raio maior acha o posto, com nome');

select * from finish();
rollback;
