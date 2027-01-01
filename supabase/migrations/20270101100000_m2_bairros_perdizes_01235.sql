-- =============================================================================
-- Fechou por Quanto — épico 8.37: Rua Atibaia e vizinhas em Perdizes (tabela 11.2; regra 11.2).
-- A Rua Atibaia (Twice, nº 104; Maison Bruxelles, nº 136) tem CEP 01235-010, que os Correios dão como Pacaembu,
-- e não estava na base. Medição no IPTU 2026 (plans/8.37-pacaembu.md): no 01235 o campo diz PERDIZES 170,
-- PACAEMBU 66, vazio 192 (205 apartamentos: R. Traipu, R. Cons. Fernandes Torres, R. Atibaia); no 01236,
-- PACAEMBU 77 e vazio 124 (apartamentos na R. Gustavo Teixeira). O resto do Pacaembu é de casas.
-- Decisão do usuário (01/01/2027): os dois prefixos entram em Perdizes, e o nome PACAEMBU passa a casar com
-- Perdizes (só vale dentro dos prefixos de Perdizes). Idempotente (o mesmo valor está no seed.sql).
-- =============================================================================
update public.m2_bairros
   set prefixos_cep = array['050', '0125', '01235', '01236'],
       padroes_nome = array['^PERDIZES$', '^PACAEMBU$']
 where slug = 'perdizes';
