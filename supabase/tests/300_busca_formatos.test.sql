-- Regra 11.5 (correção de 24/12/2026): a busca acha o prédio com o endereço do jeito que as pessoas digitam
-- no site: com apartamento, bloco ou CEP depois do número, e também pelo nome do prédio (nome do condomínio
-- dos anúncios casados). Antes, sem vírgula, o último número do texto virava o número do prédio
-- ("Ipiranga 200 apto 52" procurava o 52) e, com vírgula, o primeiro número depois dela ("1000, ap 41" → 41).
begin;
select plan(9);

insert into public.m2_execucoes_ingestao (id, fonte, rotina)
values ('00000000-0000-0000-0000-0000000030e1', 'anuncio', 'anuncios');
insert into public.m2_predios (id, chave_predio, setor, quadra, numero_condominio, bairro_id, logradouro, numero, cep, exercicio_iptu) values
  ('00000000-0000-0000-0000-0000000030d1', '006-030-01-1', '006', '030', '01-1',
   (select id from public.m2_bairros where slug = 'republica'), 'AVENIDA IPIRANGA', 200, '01046010', 2026);
insert into public.m2_anuncios (url, dominio, fonte, execucao_id, predio_id, nome_condominio) values
  ('https://exemplo.com/a1', 'exemplo.com', 'anuncio', '00000000-0000-0000-0000-0000000030e1', '00000000-0000-0000-0000-0000000030d1', 'Edifício Copan');

select is((select predio_id from public.m2_buscar_predio_por_endereco('Av Ipiranga 200 apto 52 bloco B') limit 1),
  '00000000-0000-0000-0000-0000000030d1'::uuid, 'apartamento e bloco depois do número, sem vírgula');
select is((select predio_id from public.m2_buscar_predio_por_endereco('Avenida Ipiranga, 200, ap 41') limit 1),
  '00000000-0000-0000-0000-0000000030d1'::uuid, 'apartamento depois da vírgula');
select is((select predio_id from public.m2_buscar_predio_por_endereco('Av Ipiranga 200, apto 41') limit 1),
  '00000000-0000-0000-0000-0000000030d1'::uuid, 'número antes da vírgula e apartamento depois');
select is((select predio_id from public.m2_buscar_predio_por_endereco('Av. Ipiranga 200 - República 01046-010') limit 1),
  '00000000-0000-0000-0000-0000000030d1'::uuid, 'CEP no fim, sem vírgula');
select is((select predio_id from public.m2_buscar_predio_por_endereco('Av. Ipiranga, 200 - República, São Paulo - SP, 01046-010') limit 1),
  '00000000-0000-0000-0000-0000000030d1'::uuid, 'formato do Google continua achando');
select is((select predio_id from public.m2_buscar_predio_por_endereco('Edifício Copan') limit 1),
  '00000000-0000-0000-0000-0000000030d1'::uuid, 'pelo nome do prédio, com "Edifício"');
select is((select predio_id from public.m2_buscar_predio_por_endereco('copan') limit 1),
  '00000000-0000-0000-0000-0000000030d1'::uuid, 'pelo nome do prédio, só o nome');
select is((select count(*)::int from public.m2_buscar_predio_por_endereco('Av Ipiranga 999 apto 52')), 0,
  'número que não existe continua sem resultado');
select is((select count(*)::int from public.m2_buscar_predio_por_endereco('Edifício Inexistente')), 0,
  'nome que não existe continua sem resultado');

select * from finish();
rollback;
