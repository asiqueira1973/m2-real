-- =============================================================================
-- Fechou por Quanto — segunda busca pelo nome do condomínio (épico 8.16; regra 11.13).
-- busca_nome_em: quando a coleta de anúncios fez a busca dirigida pelo nome do condomínio de um
-- prédio com planta indicativa (só uma evidência). A busca roda uma única vez por prédio: nula = ainda
-- não feita. Escrita só pela rotina (service role); a leitura segue as políticas já existentes de m2_predios.
-- =============================================================================
alter table public.m2_predios add column if not exists busca_nome_em timestamptz;

comment on column public.m2_predios.busca_nome_em is
  'Épico 8.16 / regra 11.13: quando a coleta fez a busca pelo nome do condomínio (uma vez por prédio com planta indicativa).';
