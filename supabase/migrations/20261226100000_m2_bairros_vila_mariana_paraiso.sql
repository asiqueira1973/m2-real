-- =============================================================================
-- Fechou por Quanto — épico 8.32: Vila Mariana e Paraíso (tabela 11.2; regra 11.2).
-- Decisões do usuário (26/12/2026): Chácara Klabin e Jardim Vila Mariana entram como Vila Mariana.
-- Prefixos de 5 dígitos medidos no IPTU 2026 (plans/8.32-vila-mariana-paraiso.md): entra o prefixo em que
-- os nomes do bairro novo são >= 10 e não perdem para os de um vizinho não coberto (Vila Clementino,
-- Aclimação, Saúde, Bela Vista, Liberdade). Cobrem 88% dos imóveis com nome de Vila Mariana e 81% dos de
-- Paraíso. Os dois dividem prefixos (como Brooklin e Campo Belo): o campo de nome decide. O prefixo só
-- filtra; o bairro de cada prédio/guia sai da regra 11.2. Idempotente (o mesmo insert está no seed.sql).
-- =============================================================================
insert into public.m2_bairros (nome, slug, prefixos_cep, padroes_nome) values
  ('Vila Mariana', 'vila-mariana', array['04001', '04002', '04003', '04004', '04005', '04006', '04007', '04008', '04009', '04010', '04011', '04012', '04013', '04014', '04015', '04016', '04017', '04018', '04019', '04020', '04021', '04023', '04035', '04101', '04102', '04104', '04106', '04107', '04110', '04111', '04112', '04113', '04114', '04115', '04116', '04117', '04118', '04119', '04120', '04122', '04126', '04128'], array['^(((JARDIM|JD\.?) )?(VILA|VL\.?|V\.?) ?MARIANA|CHACARA KLABIN)$']),
  ('Paraíso', 'paraiso', array['04001', '04002', '04003', '04004', '04005', '04006', '04007', '04008', '04010', '04011', '04013', '04101', '04102', '04104'], array['^PARA[IY][SZ]O$'])
on conflict (slug) do update
  set nome = excluded.nome,
      prefixos_cep = excluded.prefixos_cep,
      padroes_nome = excluded.padroes_nome;
