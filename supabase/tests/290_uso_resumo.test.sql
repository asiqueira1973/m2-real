-- Resumo de uso (24/12/2026): as contas de m2_contas_internas ficam fora das contagens, e ninguém
-- lê as views nem a tabela pela API.
begin;
select plan(8);

insert into public.m2_clientes (id, google_sub, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'sub-a1', 'interna@exemplo.com'),
  ('00000000-0000-0000-0000-0000000000a2', 'sub-a2', 'externa@exemplo.com');
insert into public.m2_contas_internas (cliente_id) values ('00000000-0000-0000-0000-0000000000a1');

select is((select contas from public.m2_uso_resumo),
  (select count(*) from public.m2_clientes c where not exists (select 1 from public.m2_contas_internas i where i.cliente_id = c.id)),
  'contas conta só as externas');
select ok((select contas from public.m2_uso_resumo) >= 1, 'a conta externa entra');
select is((select count(*)::int from public.m2_uso_resumo), 1, 'o resumo tem uma linha');
select throws_ok($$ insert into public.m2_contas_internas (cliente_id, motivo) values ('00000000-0000-0000-0000-0000000000a2', '') $$,
  '23514', null, 'recusa motivo vazio');
select is((select relrowsecurity from pg_class where oid = 'public.m2_contas_internas'::regclass), true, 'RLS ligado');
select ok(not has_table_privilege('anon', 'public.m2_contas_internas', 'select'), 'anon não lê as contas internas');
select ok(not has_table_privilege('anon', 'public.m2_uso_resumo', 'select'), 'anon não lê o resumo');
select ok(not has_table_privilege('authenticated', 'public.m2_uso_bairros', 'select'), 'authenticated não lê os bairros');

select * from finish();
rollback;
