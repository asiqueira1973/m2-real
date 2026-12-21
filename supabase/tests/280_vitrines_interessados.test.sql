-- Épico 8.30 (regra 11.31): interessados da Vitrine IA. Aceita o envio válido, recusa o inválido e
-- ninguém lê nem grava pela API.
begin;
select plan(8);

select lives_ok($$ insert into public.m2_vitrines_interessados (perfil, nome, quantidade_imoveis, origem_catalogo, email, ip_hash)
  values ('corretor', 'Ana Souza', 'ate_30', 'planilha', 'ana@exemplo.com', 'h1') $$, 'aceita o envio mínimo');
select throws_ok($$ insert into public.m2_vitrines_interessados (perfil, nome, quantidade_imoveis, origem_catalogo, email, ip_hash)
  values ('portal', 'Ana', 'ate_30', 'planilha', 'ana@exemplo.com', 'h1') $$, '23514', null, 'recusa perfil desconhecido');
select throws_ok($$ insert into public.m2_vitrines_interessados (perfil, nome, quantidade_imoveis, origem_catalogo, email, ip_hash)
  values ('corretor', 'A', 'ate_30', 'planilha', 'ana@exemplo.com', 'h1') $$, '23514', null, 'recusa nome curto');
select throws_ok($$ insert into public.m2_vitrines_interessados (perfil, nome, quantidade_imoveis, origem_catalogo, email, ip_hash)
  values ('corretor', 'Ana', 'ate_30', 'planilha', 'sem-arroba', 'h1') $$, '23514', null, 'recusa e-mail inválido');
select throws_ok($$ insert into public.m2_vitrines_interessados (perfil, nome, quantidade_imoveis, origem_catalogo, email, ip_hash)
  values ('imobiliaria', 'Imob', 'mil', 'sistema', 'a@b.com', 'h1') $$, '23514', null, 'recusa quantidade fora da lista');
select is((select relrowsecurity from pg_class where oid = 'public.m2_vitrines_interessados'::regclass), true, 'RLS ligado');
select ok(not has_table_privilege('anon', 'public.m2_vitrines_interessados', 'select'), 'anon não lê');
select ok(not has_table_privilege('authenticated', 'public.m2_vitrines_interessados', 'insert'), 'authenticated não grava');

select * from finish();
rollback;
