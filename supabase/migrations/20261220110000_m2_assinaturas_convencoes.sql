-- =============================================================================
-- Fechou por Quanto — convenções da seção 7 nas tabelas da assinatura (épico 8.27).
-- Corrige a migration m2_assinaturas, já aplicada (migration aplicada não se edita):
--   1. m2_assinaturas tem atualizado_em, mas faltava o trigger m2_assinaturas_atualizado_em (7.4);
--   2. m2_eventos_asaas usava recebido_em; toda tabela m2_ tem criado_em (seção 7).
-- Nenhum código lê recebido_em, então a troca de nome não muda o comportamento.
-- =============================================================================

-- Mantém atualizado_em em todo update da assinatura (convenção 7.4).
create trigger m2_assinaturas_atualizado_em
  before update on public.m2_assinaturas
  for each row execute function public.m2_atualizar_atualizado_em();

-- Quando o evento do Asaas chegou: criado_em, como em toda tabela m2_ (seção 7).
alter table public.m2_eventos_asaas rename column recebido_em to criado_em;
