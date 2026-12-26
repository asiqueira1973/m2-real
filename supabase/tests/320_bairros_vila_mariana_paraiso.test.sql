-- Épico 8.32: Vila Mariana e Paraíso (tabela 11.2; regra 11.2, passo 1 "campo").
-- Decisões do usuário (26/12/2026): Chácara Klabin e Jardim Vila Mariana entram como Vila Mariana.
-- Prefixos medidos no IPTU 2026 (plans/8.32-vila-mariana-paraiso.md): Vila Clementino, Aclimação, Saúde e o
-- "Paraíso" do lado da Paulista ficam fora pelo prefixo; os dois bairros dividem prefixos, e o nome decide.
-- Simula o passo 1: o campo casa com um padrão de nome de um bairro cujo prefixo de CEP casa com o CEP.
begin;
select plan(5);

create temp table casos (nome text, cep text, esperado text[]) on commit drop;
insert into casos values
  ('VILA MARIANA',        '04011000', array['vila-mariana']),
  ('VL MARIANA',          '04116000', array['vila-mariana']),
  ('VL. MARIANA',         '04110000', array['vila-mariana']),
  ('V MARIANA',           '04012000', array['vila-mariana']),
  ('VMARIANA',            '04014000', array['vila-mariana']),
  ('JARDIM VILA MARIANA', '04115000', array['vila-mariana']),
  ('JD VL MARIANA',       '04116000', array['vila-mariana']),
  ('CHACARA KLABIN',      '04116000', array['vila-mariana']),
  ('VILA MARIANA',        '04003000', array['vila-mariana']),   -- prefixo dividido com o Paraíso: o nome decide
  ('VILA MARIANA',        '04025000', array[]::text[]),         -- Vila Clementino: fora
  ('VILA MARIANA',        '04105000', array[]::text[]),         -- Aclimação: fora
  ('PARAISO',             '04004000', array['paraiso']),
  ('PARAIZO',             '04004000', array['paraiso']),
  ('PARAISO',             '04104000', array['paraiso']),
  ('PARAISO',             '01321000', array[]::text[]),         -- lado da Bela Vista: fora
  ('PARAISOPOLIS',        '05659000', array[]::text[]),
  ('JD PARAISO',          '04004000', array[]::text[]),
  ('PARAISO DO MORUMBI',  '04004000', array[]::text[]),
  ('MOEMA',               '04077000', array['moema']);          -- vizinho continua igual

create temp view achados as
  select c.nome, c.cep, c.esperado,
         coalesce((select array_agg(b.slug order by b.slug) from public.m2_bairros b
                    where exists (select 1 from unnest(b.prefixos_cep) p where c.cep like p || '%')
                      and exists (select 1 from unnest(b.padroes_nome) r where c.nome ~ r)), array[]::text[]) as obtido
    from casos c;

select is((select count(*)::int from achados where obtido <> esperado), 0,
  '8.32: grafias do IPTU casam com o bairro esperado (e só com ele)');
select is((select string_agg(nome || '/' || cep || '→' || array_to_string(obtido, ','), '; ') from achados where obtido <> esperado), null,
  '8.32: nenhum caso divergente (lista os que divergem)');
select ok(not exists (select 1 from public.m2_bairros a join public.m2_bairros b on a.slug in ('vila-mariana', 'paraiso')
                         and b.slug not in ('vila-mariana', 'paraiso'), unnest(a.prefixos_cep) pa, unnest(b.prefixos_cep) pb
                       where pa like pb || '%' or pb like pa || '%'),
  '8.32: nenhum prefixo novo coincide com o de um bairro já coberto');
select is((select nome from public.m2_bairros where slug = 'vila-mariana'), 'Vila Mariana', '8.32: nome de exibição');
select is((select nome from public.m2_bairros where slug = 'paraiso'), 'Paraíso', '8.32: nome de exibição com acento');

select * from finish();
rollback;
