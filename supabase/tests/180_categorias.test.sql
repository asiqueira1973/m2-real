-- Épico 8.18: categorias de conta do MCP (seção 5; regra 11.22).
-- Básico (padrão) e Pro têm teto por dia; Admin não tem limite, mas o uso continua registrado.
-- Só o admin do painel troca Básico/Pro; ninguém vira admin nem deixa de ser pelo painel.
begin;
select plan(14);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000018a1', 'admin-cat@m2.test'),
  ('00000000-0000-0000-0000-0000000018a2', 'leitor-cat@m2.test');
insert into public.m2_perfis (id, email, papel, ativo) values
  ('00000000-0000-0000-0000-0000000018a1', 'admin-cat@m2.test', 'admin', true);

insert into public.m2_clientes (id, google_sub, email) values
  ('00000000-0000-0000-0000-0000000018c1', 'sub-cat-b', 'basico@m2.test'),
  ('00000000-0000-0000-0000-0000000018c2', 'sub-cat-p', 'pro@m2.test'),
  ('00000000-0000-0000-0000-0000000018c3', 'sub-cat-a', 'admin@m2.test');

select is((select categoria::text from public.m2_clientes where id = '00000000-0000-0000-0000-0000000018c1'), 'basico',
  '8.18: conta nova nasce Básico');

update public.m2_clientes set categoria = 'pro' where id = '00000000-0000-0000-0000-0000000018c2';
update public.m2_clientes set categoria = 'admin' where id = '00000000-0000-0000-0000-0000000018c3';

insert into public.m2_tokens_mcp (id, cliente_id, prefixo, hash_token) values
  ('00000000-0000-0000-0000-0000000018d1', '00000000-0000-0000-0000-0000000018c1', 'fpq_mcp_b', 'tok-cat-b'),
  ('00000000-0000-0000-0000-0000000018d2', '00000000-0000-0000-0000-0000000018c2', 'fpq_mcp_p', 'tok-cat-p'),
  ('00000000-0000-0000-0000-0000000018d3', '00000000-0000-0000-0000-0000000018c3', 'fpq_mcp_a', 'tok-cat-a');

-- Uso anterior, uma hora atrás (dentro das 24 h, fora do minuto corrente).
insert into public.m2_uso_mcp (token_id, janela, chamadas) values
  ('00000000-0000-0000-0000-0000000018d1', date_trunc('minute', now() - interval '1 hour'), 59),
  ('00000000-0000-0000-0000-0000000018d2', date_trunc('minute', now() - interval '1 hour'), 599),
  ('00000000-0000-0000-0000-0000000018d3', date_trunc('minute', now() - interval '1 hour'), 100000),
  ('00000000-0000-0000-0000-0000000018d3', date_trunc('minute', now()), 5000);

-- Limites: Básico 30/min e 60/dia; Pro 30/min e 600/dia (os valores de regras.ts).
-- ---------------------------------------------------------------- Básico
select is((select permitido from public.m2_usa_token_mcp('tok-cat-b', 30, 60, 30, 600)), true, '11.22: Básico, a 60ª chamada do dia passa');
select is((select permitido from public.m2_usa_token_mcp('tok-cat-b', 30, 60, 30, 600)), false, '11.22: Básico, a 61ª é recusada');

-- ---------------------------------------------------------------- Pro
select is((select permitido from public.m2_usa_token_mcp('tok-cat-p', 30, 60, 30, 600)), true, '8.18: Pro passa da 61ª (600ª chamada do dia)');
select is((select permitido from public.m2_usa_token_mcp('tok-cat-p', 30, 60, 30, 600)), false, '8.18: Pro, a 601ª é recusada');

-- ---------------------------------------------------------------- Admin
select is((select permitido from public.m2_usa_token_mcp('tok-cat-a', 30, 60, 30, 600)), true, '8.18: Admin não tem limite (nem por dia, nem por minuto)');
select is((select chamadas from public.m2_uso_mcp where token_id = '00000000-0000-0000-0000-0000000018d3' and janela = date_trunc('minute', now())),
  5001, '8.18: a chamada do Admin continua registrada');

-- ---------------------------------------------------------------- troca de categoria pelo painel
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000018a2","role":"authenticated"}', true);
select throws_ok($$select public.m2_define_categoria_cliente('00000000-0000-0000-0000-0000000018c1', 'pro')$$,
  'acesso_negado', '8.18: só o admin do painel troca a categoria');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000018a1","role":"authenticated"}', true);
select lives_ok($$select public.m2_define_categoria_cliente('00000000-0000-0000-0000-0000000018c1', 'pro')$$,
  '8.18: admin troca Básico para Pro');
select is((select categoria::text from public.m2_clientes_mcp(100, 0) where id = '00000000-0000-0000-0000-0000000018c1'), 'pro',
  '8.18: Contas conectadas mostram a categoria');
select throws_ok($$select public.m2_define_categoria_cliente('00000000-0000-0000-0000-0000000018c1', 'admin')$$,
  'categoria_invalida', '8.18: pelo painel ninguém vira Admin');
select throws_ok($$select public.m2_define_categoria_cliente('00000000-0000-0000-0000-0000000018c3', 'basico')$$,
  'conta_admin', '8.18: pelo painel a conta Admin não muda');
reset role;

-- ---------------------------------------------------------------- 6.4 e assinatura
select ok(not has_function_privilege('authenticated', 'public.m2_usa_token_mcp(text,integer,integer,integer,integer)', 'execute')
      and not has_function_privilege('anon', 'public.m2_define_categoria_cliente(uuid,public.m2_categoria_cliente)', 'execute'),
  '6.4: uso do token só para o servidor; troca de categoria fora do anon');
select hasnt_function('public', 'm2_usa_token_mcp', array['text', 'integer', 'integer'], '8.18: a assinatura antiga (limite único) foi removida');

select * from finish();
rollback;
