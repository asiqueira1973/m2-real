-- Épico 8.27 (regra 11.30): assinatura Premium pelo Asaas. Categoria efetiva, eventos sem repetir,
-- carência, cancelamento até o fim do mês pago, Admin e Pro do admin intocados, nenhum acesso pela API.
begin;
select plan(24);

insert into public.m2_clientes (id, google_sub, email, categoria) values
  ('00000000-0000-0000-0000-0000000027c1', 'sub-270-1', 'corretor@exemplo.com', 'basico'),
  ('00000000-0000-0000-0000-0000000027c2', 'sub-270-2', 'pro-admin@exemplo.com', 'pro'),
  ('00000000-0000-0000-0000-0000000027c3', 'sub-270-3', 'admin@exemplo.com', 'admin');

-- Quem pode abrir assinatura
select throws_ok($$ select public.m2_cria_assinatura('00000000-0000-0000-0000-0000000027c3', 50) $$, 'P0001', 'conta_admin', 'Admin não assina');
select throws_ok($$ select public.m2_cria_assinatura('00000000-0000-0000-0000-0000000027c2', 50) $$, 'P0001', 'ja_pro', 'Pro do admin não assina');

create temporary table t_ids (nome text primary key, id uuid);
insert into t_ids values ('a1', public.m2_cria_assinatura('00000000-0000-0000-0000-0000000027c1', 50));
select is((select situacao::text from public.m2_assinaturas where id = (select id from t_ids where nome = 'a1')), 'aguardando', 'nasce aguardando');
select is(public.m2_categoria_efetiva('00000000-0000-0000-0000-0000000027c1')::text, 'basico', 'aguardando não dá Pro');

select lives_ok($$ select public.m2_registra_checkout((select id from t_ids where nome = 'a1'), 'chk_1') $$, 'guarda o checkout');

-- Checkout pago, achado pelo checkout; ids do Asaas ligados
select is(public.m2_aplica_evento_asaas('evt_1', 'CHECKOUT_PAID', 'chk_1', null, 'cus_1', null, null, 3), 'aplicado', 'aplica o checkout pago');
select is(public.m2_aplica_evento_asaas('evt_1', 'CHECKOUT_PAID', 'chk_1', null, 'cus_1', null, null, 3), 'repetido', 'o mesmo evento não aplica de novo');
select is((select situacao::text from public.m2_assinaturas where id = (select id from t_ids where nome = 'a1')), 'ativa', 'ativa depois do pagamento');
select is(public.m2_categoria_efetiva('00000000-0000-0000-0000-0000000027c1')::text, 'pro', 'conta vira Pro');
select is((select limite from public.m2_cota_relatorio('00000000-0000-0000-0000-0000000027c1', 3, 30)), 30, 'cota de Pro');

-- Assinatura criada no Asaas: achada pelo cliente do Asaas, ganha o id
select is(public.m2_aplica_evento_asaas('evt_2', 'SUBSCRIPTION_CREATED', null, 'sub_1', 'cus_1', null, null, 3), 'ignorado', 'criação só liga os ids');
select is((select asaas_assinatura_id from public.m2_assinaturas where id = (select id from t_ids where nome = 'a1')), 'sub_1', 'id da assinatura ligado');

-- Não dá para abrir outra enquanto ativa
select throws_ok($$ select public.m2_cria_assinatura('00000000-0000-0000-0000-0000000027c1', 50) $$, 'P0001', 'ja_assinante', 'não abre segunda assinatura');

-- Renovação paga: um mês a partir do vencimento, Pro até o fim da carência
select is(public.m2_aplica_evento_asaas('evt_3', 'PAYMENT_CONFIRMED', null, 'sub_1', 'cus_1', null, current_date + 5, 3), 'aplicado', 'renovação aplicada');
select is((select pago_ate from public.m2_assinaturas where id = (select id from t_ids where nome = 'a1')),
  (current_date + 5 + interval '1 month')::date, 'pago até o vencimento + 1 mês');
select is((select pro_ate from public.m2_assinaturas where id = (select id from t_ids where nome = 'a1')),
  (((current_date + 5 + interval '1 month')::date + 4)::timestamp at time zone 'America/Sao_Paulo'), 'Pro até o fim do dia pago + 3 dias de carência');

-- Atraso: continua Pro dentro da carência
select is(public.m2_aplica_evento_asaas('evt_4', 'PAYMENT_OVERDUE', null, 'sub_1', null, null, null, 3), 'aplicado', 'atraso aplicado');
select is((select situacao::text from public.m2_assinaturas where id = (select id from t_ids where nome = 'a1')), 'atrasada', 'atrasada');
select is(public.m2_categoria_efetiva('00000000-0000-0000-0000-0000000027c1')::text, 'pro', 'ainda Pro na carência');

-- Carência vencida: volta ao Básico sozinha
update public.m2_assinaturas set pro_ate = now() - interval '1 minute' where id = (select id from t_ids where nome = 'a1');
select is(public.m2_categoria_efetiva('00000000-0000-0000-0000-0000000027c1')::text, 'basico', 'carência vencida volta ao Básico');

-- Cancelada: Pro até o fim do mês pago, sem carência
update public.m2_assinaturas set pago_ate = current_date + 10, pro_ate = now() + interval '13 days', situacao = 'ativa'
 where id = (select id from t_ids where nome = 'a1');
select is(public.m2_aplica_evento_asaas('evt_5', 'SUBSCRIPTION_DELETED', null, 'sub_1', null, null, null, 3), 'aplicado', 'cancelamento aplicado');
select is((select pro_ate from public.m2_assinaturas where id = (select id from t_ids where nome = 'a1')),
  ((current_date + 11)::timestamp at time zone 'America/Sao_Paulo'), 'cancelada: Pro só até o fim do dia pago');

-- Evento sem assinatura conhecida fica registrado
select is(public.m2_aplica_evento_asaas('evt_6', 'PAYMENT_CONFIRMED', null, 'sub_x', 'cus_x', null, null, 3), 'sem_assinatura', 'evento sem assinatura não quebra');

-- Nenhum acesso pela API
set local role anon;
select throws_ok($$ select * from public.m2_assinaturas $$, '42501', null, 'anon não lê assinaturas');
reset role;

select * from finish();
rollback;
