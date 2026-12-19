-- Épico 8.26 (regra 11.29): relatório do imóvel. Perfil do corretor, cota do mês por categoria, foto gravada,
-- leitura pelo código, apagar e nenhum acesso pela API.
begin;
select plan(19);

insert into public.m2_clientes (id, google_sub, email, categoria) values
  ('00000000-0000-0000-0000-0000000026c1', 'sub-260-1', 'basico@exemplo.com', 'basico'),
  ('00000000-0000-0000-0000-0000000026c2', 'sub-260-2', 'pro@exemplo.com', 'pro'),
  ('00000000-0000-0000-0000-0000000026c3', 'sub-260-3', 'admin@exemplo.com', 'admin');
insert into public.m2_predios (id, chave_predio, setor, quadra, numero_condominio, bairro_id, logradouro, numero, cep, exercicio_iptu) values
  ('00000000-0000-0000-0000-0000000026d1', '041-001-01-1', '041', '001', '01-1',
   (select id from public.m2_bairros where slug = 'moema'), 'AL JAUAPERI', 185, '04523010', 2026);

-- Perfil do corretor
select lives_ok($$ select public.m2_salva_corretor('00000000-0000-0000-0000-0000000026c1', 'Ana Souza', '123456-F', 'SP', '11987654321', true) $$,
  'grava o perfil do corretor');
select is((select creci || '/' || creci_uf || '/' || telefone from public.m2_clientes where id = '00000000-0000-0000-0000-0000000026c1'),
  '123456-F/SP/11987654321', 'CRECI, UF e telefone gravados');
select isnt((select quer_premium_em from public.m2_clientes where id = '00000000-0000-0000-0000-0000000026c1'), null,
  'entrou na lista de espera do Premium');
select throws_ok($$ select public.m2_salva_corretor('00000000-0000-0000-0000-0000000026c1', 'Ana', 'ABC', 'SP', '11987654321', false) $$,
  '23514', null, 'CRECI fora do formato é recusado');
select throws_ok($$ select public.m2_salva_corretor('00000000-0000-0000-0000-0000000026c1', 'Ana', '123', 'SP', '(11) 9876', false) $$,
  '23514', null, 'telefone fora do formato é recusado');

-- Cota do Básico: 3 por mês (limites vêm do servidor; aqui 3 e 30)
select is((select permitido from public.m2_cria_relatorio('00000000-0000-0000-0000-0000000026c1', 'aaaaaaaaaaaaaaaaaaaaa1', '00000000-0000-0000-0000-0000000026d1',
  null, '52', 'comprador', 1500000, 'Marina', '{"nome":"Ana Souza"}', '{"imovel":{"endereco":"ALAMEDA JAUAPERI, 185"}}', 3, 30)), true, '1º relatório do mês gravado');
select is((select usados from public.m2_cria_relatorio('00000000-0000-0000-0000-0000000026c1', 'aaaaaaaaaaaaaaaaaaaaa2', '00000000-0000-0000-0000-0000000026d1',
  null, null, 'proprietario', null, null, '{}', '{}', 3, 30)), 2, 'conta o que já foi usado no mês');
select is((select permitido from public.m2_cria_relatorio('00000000-0000-0000-0000-0000000026c1', 'aaaaaaaaaaaaaaaaaaaaa3', '00000000-0000-0000-0000-0000000026d1',
  null, null, 'comprador', null, null, '{}', '{}', 3, 30)), true, '3º relatório ainda cabe');
select is((select permitido::text || '/' || usados || '/' || limite from public.m2_cria_relatorio('00000000-0000-0000-0000-0000000026c1', 'aaaaaaaaaaaaaaaaaaaaa4', '00000000-0000-0000-0000-0000000026d1',
  null, null, 'comprador', null, null, '{}', '{}', 3, 30)), 'false/3/3', '4º passa do limite e não grava');
select is((select count(*)::int from public.m2_relatorios where cliente_id = '00000000-0000-0000-0000-0000000026c1'), 3, 'só 3 gravados');

-- Relatório do mês passado não conta
update public.m2_relatorios set criado_em = now() - interval '40 days' where codigo = 'aaaaaaaaaaaaaaaaaaaaa3';
select is((select usados from public.m2_cota_relatorio('00000000-0000-0000-0000-0000000026c1', 3, 30)), 2, 'mês anterior fora da conta');

-- Pro e Admin
select is((select limite from public.m2_cota_relatorio('00000000-0000-0000-0000-0000000026c2', 3, 30)), 30, 'Pro tem 30 por mês');
select is((select limite from public.m2_cota_relatorio('00000000-0000-0000-0000-0000000026c3', 3, 30)), null, 'Admin não tem cota');

-- Leitura pelo código e apagar
select is((select dados #>> '{imovel,endereco}' from public.m2_relatorio_por_codigo('aaaaaaaaaaaaaaaaaaaaa1')), 'ALAMEDA JAUAPERI, 185', 'lê a foto pelo código');
select is(public.m2_apaga_relatorio('00000000-0000-0000-0000-0000000026c2', 'aaaaaaaaaaaaaaaaaaaaa1'), false, 'outra conta não apaga');
select is(public.m2_apaga_relatorio('00000000-0000-0000-0000-0000000026c1', 'aaaaaaaaaaaaaaaaaaaaa1'), true, 'a dona apaga');
select is((select count(*)::int from public.m2_relatorio_por_codigo('aaaaaaaaaaaaaaaaaaaaa1')), 0, 'apagado não abre mais');
select is((select usados from public.m2_cota_relatorio('00000000-0000-0000-0000-0000000026c1', 3, 30)), 2, 'apagar não devolve a cota do mês');

-- Nenhum acesso pela API
set local role anon;
select throws_ok($$ select * from public.m2_relatorio_por_codigo('aaaaaaaaaaaaaaaaaaaaa2') $$, '42501', null, 'anon não lê relatório');
reset role;

select * from finish();
rollback;
