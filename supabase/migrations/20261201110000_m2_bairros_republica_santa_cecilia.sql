-- =============================================================================
-- Fechou por Quanto — épico 8.19: República e Santa Cecília (tabela 11.2; regra 11.2).
-- Decisões do usuário (30/11/2026): Vila Buarque entra como República e Campos Elíseos como Santa Cecília;
-- "CENTRO" (grafia de quase todo o centro no IPTU) conta como República só nos CEPs em que os nomes
-- República/Vila Buarque superam os da Sé, Luz e Santa Efigênia; os CEPs da Sé ficam fora pelo prefixo.
-- Prefixos de 5 dígitos medidos no IPTU 2026 (plans/8.19-republica-santa-cecilia.md): cobrem 90% dos
-- imóveis com nome de República/Vila Buarque e 97% dos de Santa Cecília/Campos Elíseos. O prefixo só
-- filtra; o bairro de cada prédio/guia sai da regra 11.2. Idempotente (o mesmo insert está no seed.sql).
-- =============================================================================
insert into public.m2_bairros (nome, slug, prefixos_cep, padroes_nome) values
  ('República', 'republica', array['01035', '01037', '01038', '01041', '01042', '01043', '01044', '01045', '01046', '01047', '01048', '01219', '01220', '01221', '01222', '01223', '01224', '01225', '01226'], array['^(REPUBLICA|(VILA|VL\.?) BUARQUE|CENTRO)$']),
  ('Santa Cecília', 'santa-cecilia', array['01150', '01201', '01202', '01203', '01204', '01205', '01206', '01211', '01214', '01215', '01216', '01217', '01218', '01219', '01221', '01222', '01223', '01224', '01225', '01226', '01227', '01228', '01229', '01230', '01231', '01232', '01233', '01238'], array['^((SANTA|STA\.?) CECILIA|CAMPOS EL[IY]S[EI]OS)$'])
on conflict (slug) do update
  set nome = excluded.nome,
      prefixos_cep = excluded.prefixos_cep,
      padroes_nome = excluded.padroes_nome;
