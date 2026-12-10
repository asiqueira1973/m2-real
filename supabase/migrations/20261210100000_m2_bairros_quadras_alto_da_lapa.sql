-- =============================================================================
-- Fechou por Quanto — limites do Alto da Lapa (tabela 11.2; regra 11.2, passo 5). Decisão do usuário (10/12/2026).
-- 1) Nova coluna m2_bairros.quadras: quadras ("setor-quadra" do SQL) que pertencem ao bairro. É o último
--    recurso da regra 11.2: só decide quando o campo bairro e as votações por CEP e por quadra não decidem
--    (prédios e guias com o campo vazio ou com lixo, em quadras sem prédio conhecido para votar).
-- 2) Alto da Lapa passa a reconhecer as grafias de Vila Ipojuca, Bela Aliança e City Lapa ("LAPA" sozinho
--    continua ambíguo e não entra) e recebe as quadras medidas no IPTU 2026 e no ITBI 2021+:
--    setor 024 nos CEPs 05054–05061 (Vila Ipojuca; ficam fora as quadras da Vila Romana, CEPs 05044–05053)
--    e setor 080 (Alto da Lapa, Bela Aliança, City Lapa; ficam fora a Vila Leopoldina, CEP 05089, e a
--    Lapa da Dom João V / Domingos Rodrigues, CEPs 05073–05077). Caso que revelou: Edifício 360º (Camburiú 651).
-- =============================================================================
alter table public.m2_bairros add column if not exists quadras text[] not null default '{}';

comment on column public.m2_bairros.quadras is
  'Regra 11.2, passo 5: quadras ("setor-quadra", ex. 024-059) do bairro, usadas só quando campo e votos não decidem.';

update public.m2_bairros
   set padroes_nome = array['^ALT[OA] DA LAPA$', '^(VILA |VL\.? |V\.? )IPOJUCA( LAPA)?$', '^(BAIRRO )?BELA ALIANCA$', '^CITY LAPA$'],
       quadras = array['024-001', '024-004', '024-005', '024-006', '024-007', '024-008', '024-009', '024-010', '024-011', '024-012', '024-013', '024-014', '024-015', '024-016', '024-017', '024-021', '024-022', '024-023', '024-024', '024-025', '024-026', '024-027', '024-035', '024-037', '024-038', '024-039', '024-040', '024-041', '024-042', '024-043', '024-049', '024-051', '024-052', '024-054', '024-055', '024-056', '024-059', '024-060', '024-061', '024-062', '024-063', '024-064', '024-065', '024-066', '024-071', '024-072', '024-073', '080-003', '080-004', '080-005', '080-007', '080-008', '080-010', '080-019', '080-021', '080-022', '080-023', '080-024', '080-025', '080-026', '080-028', '080-029', '080-030', '080-032', '080-049', '080-051', '080-052', '080-054', '080-057', '080-058', '080-059', '080-064', '080-069', '080-072', '080-075', '080-076', '080-078', '080-084', '080-087', '080-088', '080-096', '080-097', '080-098', '080-100', '080-101', '080-102', '080-103', '080-106', '080-107', '080-108', '080-110', '080-111', '080-112', '080-113', '080-114', '080-115', '080-116', '080-117', '080-120', '080-121', '080-122', '080-123', '080-124', '080-126', '080-128', '080-129', '080-131', '080-132', '080-133', '080-134', '080-135', '080-136', '080-137', '080-138', '080-139', '080-142', '080-143', '080-151', '080-152']
 where slug = 'alto-da-lapa';
