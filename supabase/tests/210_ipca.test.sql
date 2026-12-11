-- Épico 8.21 (regra 11.25): tabela m2_ipca, com o mês no primeiro dia, índice positivo e leitura só de admin.
begin;
select plan(7);

select has_table('public', 'm2_ipca', '8.21: tabela do IPCA existe');
select col_is_pk('public', 'm2_ipca', 'mes', '8.21: um registro por mês');

insert into public.m2_ipca (mes, variacao_pct, indice) values ('2099-01-01', 0.5, 100.5);
select throws_ok($$insert into public.m2_ipca (mes, variacao_pct, indice) values ('2099-02-15', 0.5, 101)$$, '23514', null,
  '8.21: mês sempre no primeiro dia');
select throws_ok($$insert into public.m2_ipca (mes, variacao_pct, indice) values ('2099-03-01', 0.5, 0)$$, '23514', null,
  '8.21: índice positivo');

set local role anon;
select throws_ok($$select * from public.m2_ipca$$, '42501', null, '3.5: anon não lê o IPCA');
reset role;

set local role authenticated;
select is_empty($$select * from public.m2_ipca$$, '6.4: logado sem admin não vê linhas');
select throws_ok($$insert into public.m2_ipca (mes, variacao_pct, indice) values ('2099-04-01', 0.5, 101)$$, '42501', null,
  '6.4: logado não grava o IPCA (só o service role)');
reset role;

select * from finish();
rollback;
