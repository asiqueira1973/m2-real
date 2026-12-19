-- Regra 11.5 (correção de 19/12/2026): a busca acha o prédio também pelo endereço com que as vendas do ITBI
-- foram declaradas, quando ele é diferente do endereço do IPTU (prédio de esquina ou com mais de uma entrada).
-- Caso real: o Conjunto Nacional está no IPTU como RUA AUGUSTA, 1819, e as vendas vêm como AV PAULISTA, 2073.
begin;
select plan(6);

insert into public.m2_execucoes_ingestao (id, fonte, rotina)
values ('00000000-0000-0000-0000-0000000025e1', 'itbi', 'itbi');
insert into public.m2_predios (id, chave_predio, setor, quadra, numero_condominio, bairro_id, logradouro, numero, cep, exercicio_iptu) values
  ('00000000-0000-0000-0000-0000000025d1', '010-068-01-9', '010', '068', '01-9',
   (select id from public.m2_bairros where slug = 'jardins'), 'RUA AUGUSTA', 1819, '01413000', 2026);

-- Duas vendas declaradas pela Paulista, uma só pela Alameda Santos (abaixo do mínimo) e uma sem prédio ligado.
insert into public.m2_transacoes (hash_linha, execucao_id, sql, predio_id, bairro_id, origem_bairro,
  logradouro, numero, natureza, eh_compra_venda, data_transacao, mes_referencia, valor_declarado) values
  ('h250-1', '00000000-0000-0000-0000-0000000025e1', '01006800011', '00000000-0000-0000-0000-0000000025d1',
   (select id from public.m2_bairros where slug = 'jardins'), 'campo', 'AV PAULISTA', 2073, '1.Compra e venda', true, '2025-03-10', '2025-03-01', 900000),
  ('h250-2', '00000000-0000-0000-0000-0000000025e1', '01006800021', '00000000-0000-0000-0000-0000000025d1',
   (select id from public.m2_bairros where slug = 'jardins'), 'campo', 'AV PAULISTA', 2073, '1.Compra e venda', true, '2025-06-10', '2025-06-01', 950000),
  ('h250-3', '00000000-0000-0000-0000-0000000025e1', '01006800031', '00000000-0000-0000-0000-0000000025d1',
   (select id from public.m2_bairros where slug = 'jardins'), 'campo', 'AL SANTOS', 2101, '1.Compra e venda', true, '2025-07-10', '2025-07-01', 800000),
  ('h250-4', '00000000-0000-0000-0000-0000000025e1', '01006900011', null,
   (select id from public.m2_bairros where slug = 'jardins'), 'campo', 'AV PAULISTA', 2001, '1.Compra e venda', true, '2025-07-10', '2025-07-01', 800000),
  ('h250-5', '00000000-0000-0000-0000-0000000025e1', '01006900021', null,
   (select id from public.m2_bairros where slug = 'jardins'), 'campo', 'AV PAULISTA', 2001, '1.Compra e venda', true, '2025-08-10', '2025-08-01', 800000);

select is((select predio_id from public.m2_buscar_predio_por_endereco('Av. Paulista, 2073') limit 1),
  '00000000-0000-0000-0000-0000000025d1'::uuid, 'acha o prédio pelo endereço das vendas (Paulista, 2073 → Rua Augusta, 1819)');
select is((select endereco_vendas from public.m2_buscar_predio_por_endereco('avenida paulista 2073') limit 1),
  'AVENIDA PAULISTA, 2073', 'diz por qual endereço das vendas o prédio foi achado');
select is((select endereco_vendas from public.m2_buscar_predio_por_endereco('Rua Augusta, 1819') limit 1),
  null, 'pelo endereço do IPTU, sem endereço das vendas');
select is((select count(*)::int from public.m2_buscar_predio_por_endereco('Alameda Santos, 2101')), 0,
  'endereço de uma venda só não basta (mínimo de 2)');
select is((select count(*)::int from public.m2_buscar_predio_por_endereco('Av Paulista, 2001')), 0,
  'venda sem prédio ligado não vira endereço');
select is((select count(*)::int from public.m2_buscar_predio_por_endereco('avenida paulista', 0.4, 50)), 0,
  'sem número, só o endereço do IPTU conta');

select * from finish();
rollback;
