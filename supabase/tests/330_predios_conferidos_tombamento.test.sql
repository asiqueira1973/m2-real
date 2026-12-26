-- Épico 8.35 (regras 11.31 e 11.32): prédios com nome, autoria e ano conferidos, e o tombamento pela camada
-- de bens tombados do GeoSampa, com a mesma troca de carga ativa do 8.23 (fonte 'tombamento').
begin;
select plan(14);

delete from public.m2_cargas_vizinhanca where fonte::text = 'tombamento';

select has_table('public', 'm2_predios_conferidos', '8.35: tabela dos prédios conferidos existe');
select has_table('public', 'm2_tombamentos_predio', '8.35: tabela do tombamento por prédio existe');
select col_is_pk('public', 'm2_predios_conferidos', 'predio_id', '11.31: um registro conferido por prédio');

insert into public.m2_predios (id, chave_predio, setor, quadra, numero_condominio, bairro_id, logradouro, numero, cep, exercicio_iptu) values
  ('00000000-0000-0000-0000-0000000035a1', '999-935-01-1', '999', '935', '01-1', (select id from public.m2_bairros where slug = 'higienopolis'), 'AVENIDA HIGIENOPOLIS', 938, '01238000', 2099),
  ('00000000-0000-0000-0000-0000000035a2', '999-935-02-1', '999', '935', '02-1', (select id from public.m2_bairros where slug = 'higienopolis'), 'RUA PIAUI', 428, '01241000', 2099);

-- Conferido: obra de vários anos e de um ano só; fim antes do início e autoria vazia são recusados.
insert into public.m2_predios_conferidos (predio_id, nome, autoria, ano_inicio, ano_fim, fonte) values
  ('00000000-0000-0000-0000-0000000035a1', 'Edifício Bretagne', 'João Artacho Jurado', 1952, 1959, 'Prédios de São Paulo (livros)');
select lives_ok($$insert into public.m2_predios_conferidos (predio_id, nome, autoria, ano_inicio, ano_fim, fonte)
  values ('00000000-0000-0000-0000-0000000035a2', 'Edifício Piauí', 'João Artacho Jurado', 1952, null, 'Prédios de São Paulo (livros)')$$, '11.31: obra de um ano só');
select throws_ok($$update public.m2_predios_conferidos set ano_fim = 1950 where predio_id = '00000000-0000-0000-0000-0000000035a1'$$, '23514', null, '11.31: o fim da obra não vem antes do início');
select throws_ok($$update public.m2_predios_conferidos set autoria = ' ' where predio_id = '00000000-0000-0000-0000-0000000035a1'$$, '23514', null, '11.31: autoria não fica em branco');

-- Tombamento: carga vazia não vira ativa; a carga nova só vale depois de ativada; a velha é apagada.
select throws_ok($$select public.m2_ativar_carga_vizinhanca('tombamento', '00000000-0000-0000-0000-00000000c351', 'GeoSampa', 10)$$, 'P0001', null,
  '11.32: carga vazia não vira carga ativa');
insert into public.m2_tombamentos_predio (carga, predio_id, identificador, situacao, conpresp_resolucao, conpresp_ano, condephaat_resolucao, condephaat_ano, link) values
  ('00000000-0000-0000-0000-00000000c351', '00000000-0000-0000-0000-0000000035a1', 101, 'TOMBADO', 'RES. 03/95', 1995, 'RES SC 49/19', 2019, 'https://exemplo/bretagne.pdf');
select is(public.m2_ativar_carga_vizinhanca('tombamento', '00000000-0000-0000-0000-00000000c351', 'GeoSampa, camada de bens tombados (dados de 14/12/2026)', 6410), 1,
  '11.32: ativa a carga com os prédios tombados');
select throws_ok($$insert into public.m2_tombamentos_predio (carga, predio_id, identificador, situacao) values
  ('00000000-0000-0000-0000-00000000c352', '00000000-0000-0000-0000-0000000035a2', 102, 'DEMOLIDO')$$, '23514', null, '11.32: só as situações da camada');
insert into public.m2_tombamentos_predio (carga, predio_id, identificador, situacao, conpresp_resolucao, conpresp_ano) values
  ('00000000-0000-0000-0000-00000000c352', '00000000-0000-0000-0000-0000000035a1', 101, 'TOMBADO', 'RES. 03/95', 1995);
select is(public.m2_apagar_cargas_inativas('tombamento', 1000), 1, '11.32: antes da troca, apaga só o que não é da carga ativa');
insert into public.m2_tombamentos_predio (carga, predio_id, identificador, situacao, conpresp_resolucao, conpresp_ano) values
  ('00000000-0000-0000-0000-00000000c352', '00000000-0000-0000-0000-0000000035a1', 101, 'TOMBADO', 'RES. 03/95', 1995);
select public.m2_ativar_carga_vizinhanca('tombamento', '00000000-0000-0000-0000-00000000c352', 'GeoSampa, camada de bens tombados (dados de 14/01/2027)', 6411);
select is(public.m2_apagar_cargas_inativas('tombamento', 1000), 1, '11.32: depois da troca, apaga a carga anterior');
select is((select count(*)::int from public.m2_tombamentos_predio where carga = '00000000-0000-0000-0000-00000000c352'), 1, '11.32: fica só a carga ativa');

-- RLS: usuário comum não lê nenhuma das duas tabelas.
set local role authenticated;
select is((select count(*)::int from public.m2_predios_conferidos), 0, '11.31: usuário comum não lê os conferidos');
select is((select count(*)::int from public.m2_tombamentos_predio), 0, '11.32: usuário comum não lê o tombamento');
reset role;

select * from finish();
rollback;
