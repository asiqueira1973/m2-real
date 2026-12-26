-- =============================================================================
-- Fechou por Quanto — primeiros prédios conferidos (regra 11.32; épico 8.35).
-- Nome, autoria e anos da obra pela lista do usuário (26/12/2026), fonte: os livros "Prédios de São Paulo".
-- Ligados pela chave do IPTU conferida no banco (endereço e números do imóvel). Idempotente: num banco sem
-- esses prédios (teste local), não insere nada; rodar de novo atualiza os campos.
-- Fora por enquanto: o Louvre (Av. São Luís, 192), que não está na base (fora dos bairros cobertos).
-- O Esther entra pela Praça da República, 64/76/80: a camada de bens tombados do GeoSampa dá esse endereço
-- ao condomínio 006-006-01 (conferido em 26/12/2026).
-- =============================================================================
insert into public.m2_predios_conferidos (predio_id, nome, autoria, ano_inicio, ano_fim, fonte)
select p.id, c.nome, c.autoria, c.ano_inicio, c.ano_fim, 'Prédios de São Paulo (livros)'
  from (values
    ('006-064-06-1', 'Edifício Copan',                 'Oscar Niemeyer',                        1951, 1966),
    ('020-095-07-8', 'Edifício Parque das Hortênsias', 'João Artacho Jurado',                   1957, null),
    ('009-046-02-7', 'Edifício Saint Honoré',          'João Artacho Jurado',                   1955, 1962),
    ('020-094-07-8', 'Edifício Bretagne',              'João Artacho Jurado',                   1952, 1959),
    ('010-003-02-7', 'Edifício Lausanne',              'Adolf Franz Heep',                      1953, 1958),
    ('007-085-02-7', 'Edifício Eiffel',                'Oscar Niemeyer',                        1953, 1956),
    ('006-006-01-9', 'Edifício Esther',                'Álvaro Vital Brazil e Adhemar Marinho', 1934, 1938),
    ('007-055-04-3', 'Edifício Domus',                 'Maria Bardelli e Ermanno Siffredi',     1958, null),
    ('010-005-13-2', 'Edifício Piauí',                 'João Artacho Jurado',                   1952, null)
  ) as c (chave_predio, nome, autoria, ano_inicio, ano_fim)
  join public.m2_predios p on p.chave_predio = c.chave_predio
on conflict (predio_id) do update
  set nome = excluded.nome, autoria = excluded.autoria, ano_inicio = excluded.ano_inicio, ano_fim = excluded.ano_fim, fonte = excluded.fonte;
