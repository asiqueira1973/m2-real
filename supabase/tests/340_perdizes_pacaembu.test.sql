-- Épico 8.37: Rua Atibaia e vizinhas em Perdizes (tabela 11.2; regra 11.2, passo 1 "campo").
-- Medição no IPTU 2026 (plans/8.37-pacaembu.md): no CEP 01235 o campo diz PERDIZES 170, PACAEMBU 66, vazio 192;
-- os apartamentos estão na R. Traipu, R. Cons. Fernandes Torres e R. Atibaia. No 01236, R. Gustavo Teixeira.
-- Decisão do usuário (01/01/2027): os dois prefixos entram em Perdizes, em vez de um bairro Pacaembu
-- (o resto do Pacaembu é de casas). O nome "PACAEMBU" casa com Perdizes só nos prefixos de Perdizes.
begin;
select plan(3);

create temp table casos (nome text, cep text, esperado text[]) on commit drop;
insert into casos values
  ('PERDIZES',     '01235010', array['perdizes']),      -- R. Atibaia
  ('PACAEMBU',     '01235010', array['perdizes']),
  ('PACAEMBU',     '01236040', array['perdizes']),      -- R. Gustavo Teixeira
  ('PERDIZES',     '05010000', array['perdizes']),      -- Perdizes de sempre
  ('PACAEMBU',     '01233000', array[]::text[]),        -- R. Tupi: Santa Cecília domina, fica como está
  ('PACAEMBU',     '01246000', array[]::text[]),        -- Av. Dr. Arnaldo: fora
  ('HIGIENOPOLIS', '01235010', array['higienopolis']),  -- o 012 de Higienópolis continua valendo pelo nome
  ('HIGIENOPOLIS', '01241000', array['higienopolis']);

create temp view achados as
  select c.nome, c.cep, c.esperado,
         coalesce((select array_agg(b.slug order by b.slug) from public.m2_bairros b
                    where exists (select 1 from unnest(b.prefixos_cep) p where c.cep like p || '%')
                      and exists (select 1 from unnest(b.padroes_nome) r where c.nome ~ r)), array[]::text[]) as obtido
    from casos c;

select is((select string_agg(nome || '/' || cep || '→' || array_to_string(obtido, ','), '; ') from achados where obtido <> esperado), null,
  '8.37: grafias do IPTU no 01235 e 01236 casam com Perdizes (lista os que divergem)');
select is((select prefixos_cep from public.m2_bairros where slug = 'perdizes'), array['050', '0125', '01235', '01236'],
  '8.37: prefixos de Perdizes');
select is((select count(*)::int from public.m2_bairros where ativo), 18, '8.37: continua com 18 bairros');

select * from finish();
rollback;
