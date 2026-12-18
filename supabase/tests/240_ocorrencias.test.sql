-- Épico 8.24 (regra 11.28): ocorrências registradas perto do prédio, só a contagem por prédio.
-- A carga usa a troca de carga ativa do 8.23 (fonte 'ocorrencias', com os boletins em `registros`);
-- m2_ocorrencias_predio lê só a carga ativa e devolve a mediana dos prédios do mesmo bairro.
begin;
select plan(17);

delete from public.m2_cargas_vizinhanca where fonte = 'ocorrencias';
delete from public.m2_ocorrencias_predio;

select has_table('public', 'm2_ocorrencias_predio', '8.24: tabela das contagens existe');
select hasnt_column('public', 'm2_ocorrencias_predio', 'latitude', '11.28: não guarda o ponto da ocorrência (princípio 4)');
select hasnt_column('public', 'm2_ocorrencias_predio', 'num_bo', '11.28: não guarda o número do boletim');

-- Três prédios em Pinheiros e um em Perdizes.
-- Coordenadas exigem o setor do Censo (m2_predios_censo_completo).
insert into public.m2_censo_setores (cd_setor, latitude, longitude) values ('999999900000241', -23.5, -46.7);
insert into public.m2_predios (id, chave_predio, setor, quadra, numero_condominio, bairro_id, logradouro, numero, cep, exercicio_iptu, censo_setor, censo_metodo, latitude, longitude) values
  ('00000000-0000-0000-0000-0000000024a1', '999-924-01-1', '999', '924', '01-1', (select id from public.m2_bairros where slug = 'pinheiros'), 'RUA A', 1, '05415011', 2099, '999999900000241', 'endereco', -23.5, -46.7),
  ('00000000-0000-0000-0000-0000000024a2', '999-924-02-1', '999', '924', '02-1', (select id from public.m2_bairros where slug = 'pinheiros'), 'RUA A', 2, '05415011', 2099, '999999900000241', 'endereco', -23.5, -46.7),
  ('00000000-0000-0000-0000-0000000024a3', '999-924-03-1', '999', '924', '03-1', (select id from public.m2_bairros where slug = 'pinheiros'), 'RUA A', 3, '05415011', 2099, '999999900000241', 'endereco', -23.5, -46.7),
  ('00000000-0000-0000-0000-0000000024a4', '999-924-04-1', '999', '924', '04-1', (select id from public.m2_bairros where slug = 'perdizes'), 'RUA B', 1, '05015011', 2099, '999999900000241', 'endereco', -23.53, -46.68);

-- Sem carga: nada.
select is(public.m2_ocorrencias_predio('00000000-0000-0000-0000-0000000024a1'), null, '11.28: sem carga ativa, não há ocorrências');

select throws_ok($$select public.m2_ativar_carga_vizinhanca('ocorrencias', '00000000-0000-0000-0000-00000000c241', 'SSP-SP', 10)$$, 'P0001', null,
  '11.28: carga vazia não vira carga ativa');

-- Carga 1: três prédios de Pinheiros e um de Perdizes.
insert into public.m2_ocorrencias_predio (carga, predio_id, roubos, furtos, roubos_veiculo, furtos_veiculo, roubos_celular, furtos_celular) values
  ('00000000-0000-0000-0000-00000000c241', '00000000-0000-0000-0000-0000000024a1', 10, 100, 1, 5, 8, 40),
  ('00000000-0000-0000-0000-00000000c241', '00000000-0000-0000-0000-0000000024a2', 20, 200, 2, 6, 9, 50),
  ('00000000-0000-0000-0000-00000000c241', '00000000-0000-0000-0000-0000000024a3', 30, 300, 3, 7, 10, 60),
  ('00000000-0000-0000-0000-00000000c241', '00000000-0000-0000-0000-0000000024a4', 999, 999, 99, 99, 99, 99);
select is(public.m2_ativar_carga_vizinhanca('ocorrencias', '00000000-0000-0000-0000-00000000c241', 'SSP-SP, nov/2025 a out/2026', 1234), 4,
  '11.28: ativa a carga com as contagens');
select is((select registros from public.m2_cargas_vizinhanca where fonte = 'ocorrencias'), 1234, '8.24: a carga guarda os boletins usados');

select is((public.m2_ocorrencias_predio('00000000-0000-0000-0000-0000000024a1') ->> 'roubos')::int, 10, '11.28: roubos do prédio');
select is((public.m2_ocorrencias_predio('00000000-0000-0000-0000-0000000024a1') ->> 'furtos_celular')::int, 40, '11.28: furtos de celular do prédio');
select is(public.m2_ocorrencias_predio('00000000-0000-0000-0000-0000000024a1') ->> 'referencia', 'SSP-SP, nov/2025 a out/2026', '11.28: cita a fonte e o período');
select is((public.m2_ocorrencias_predio('00000000-0000-0000-0000-0000000024a1') ->> 'predios_bairro')::int, 3, '11.28: compara só com os prédios do mesmo bairro');
select is((public.m2_ocorrencias_predio('00000000-0000-0000-0000-0000000024a1') -> 'mediana_bairro' ->> 'roubos')::int, 20, '11.28: mediana dos roubos do bairro');
select is(public.m2_ocorrencias_predio('00000000-0000-0000-0000-0000000024a1') ->> 'bairro', 'Pinheiros', '11.28: nome do bairro da comparação');

-- Carga 2, só com um prédio: a troca é inteira, e a carga velha some depois da limpeza.
insert into public.m2_ocorrencias_predio (carga, predio_id, roubos, furtos, roubos_veiculo, furtos_veiculo, roubos_celular, furtos_celular) values
  ('00000000-0000-0000-0000-00000000c242', '00000000-0000-0000-0000-0000000024a1', 11, 101, 1, 5, 8, 41);
select is((public.m2_ocorrencias_predio('00000000-0000-0000-0000-0000000024a1') ->> 'roubos')::int, 10, '11.28: carga nova só vale depois de ativada');
select public.m2_ativar_carga_vizinhanca('ocorrencias', '00000000-0000-0000-0000-00000000c242', 'SSP-SP, dez/2025 a nov/2026', 1300);
select is(public.m2_ocorrencias_predio('00000000-0000-0000-0000-0000000024a2'), null, '11.28: prédio fora da carga ativa fica sem ocorrências');
select is(public.m2_apagar_cargas_inativas('ocorrencias', 1000), 4, '11.28: apaga as contagens da carga anterior');

-- Usuário comum não lê.
set local role authenticated;
select throws_ok($$select public.m2_ocorrencias_predio('00000000-0000-0000-0000-0000000024a1')$$, '42501', null, '11.28: usuário comum não executa a leitura');
reset role;

select * from finish();
rollback;
