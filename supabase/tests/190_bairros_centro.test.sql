-- Épico 8.19: República e Santa Cecília (tabela 11.2; regra 11.2, passo 1 "campo").
-- Decisões do usuário (30/11/2026): Vila Buarque entra como República; Campos Elíseos como Santa Cecília;
-- "CENTRO" conta como República só nos CEPs da República (os da Sé ficam fora pelo prefixo).
-- Simula o passo 1: o campo casa com um padrão de nome de um bairro cujo prefixo de CEP casa com o CEP.
begin;
select plan(4);

create temp table casos (nome text, cep text, esperado text[]) on commit drop;
insert into casos values
  ('REPUBLICA',       '01046000', array['republica']),
  ('CENTRO',          '01046000', array['republica']),
  ('CENTRO',          '01001000', array[]::text[]),          -- Sé: fora
  ('CENTRO',          '01031000', array[]::text[]),          -- Sé: fora
  ('VILA BUARQUE',    '01221000', array['republica']),
  ('VL BUARQUE',      '01220000', array['republica']),
  ('VL. BUARQUE',     '01223000', array['republica']),
  ('SANTA CECILIA',   '01230000', array['santa-cecilia']),
  ('STA CECILIA',     '01226000', array['santa-cecilia']),
  ('CAMPOS ELISEOS',  '01218000', array['santa-cecilia']),
  ('CAMPOS ELISIOS',  '01202000', array['santa-cecilia']),
  ('TA CECILIA',      '04832000', array[]::text[]),          -- grafia truncada de outro lugar (zona sul)
  ('SANTA CECILIA',   '04832000', array[]::text[]),          -- nome certo, CEP fora
  ('HIGIENOPOLIS',    '01238000', array['higienopolis']);    -- vizinho continua igual

create temp view achados as
  select c.nome, c.cep, c.esperado,
         coalesce((select array_agg(b.slug order by b.slug) from public.m2_bairros b
                    where exists (select 1 from unnest(b.prefixos_cep) p where c.cep like p || '%')
                      and exists (select 1 from unnest(b.padroes_nome) r where c.nome ~ r)), array[]::text[]) as obtido
    from casos c;

select is((select count(*)::int from achados where obtido <> esperado), 0,
  '8.19: grafias do IPTU casam com o bairro esperado (e só com ele)');
select is((select string_agg(nome || '/' || cep || '→' || array_to_string(obtido, ','), '; ') from achados where obtido <> esperado), null,
  '8.19: nenhum caso divergente (lista os que divergem)');
select ok(not exists (select 1 from public.m2_bairros b, unnest(b.prefixos_cep) p
                       where b.slug = 'republica' and (p like '0100%' or p like '0101%' or p like '0102%' or p like '0103%' and p < '01035')),
  '8.19: prefixos da República não incluem CEPs da Sé (0100x a 01034)');
select is((select nome from public.m2_bairros where slug = 'santa-cecilia'), 'Santa Cecília', '8.19: nome de exibição com acento');

select * from finish();
rollback;
