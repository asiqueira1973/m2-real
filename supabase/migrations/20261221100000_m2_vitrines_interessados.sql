-- =============================================================================
-- Fechou por Quanto — Vitrine IA: interessados da oferta (épico 8.30; regra 11.31).
-- Decisão do usuário (21/12/2026): lançar a Vitrine IA como oferta antes de construir. A página
-- /vitrine-ia tem um formulário de interesse; cada envio vira uma linha aqui e é avisado ao usuário
-- pela conferência diária. Guarda só o que a pessoa digitou, mais o HMAC do IP (para limitar envios
-- por dia), nunca o IP. Tudo só pelo servidor (service role): RLS ligado sem política.
-- =============================================================================

create table public.m2_vitrines_interessados (
  id uuid primary key default gen_random_uuid(),
  perfil text not null check (perfil in ('corretor', 'imobiliaria')),
  nome text not null check (char_length(nome) between 2 and 120),
  empresa_ou_creci text check (char_length(empresa_ou_creci) <= 120),
  cidade text check (char_length(cidade) <= 120),
  quantidade_imoveis text not null check (quantidade_imoveis in ('ate_30', '31_a_100', '101_a_500', 'mais_de_500')),
  origem_catalogo text not null check (origem_catalogo in ('sistema', 'planilha', 'portal', 'nenhum')),
  email text not null check (char_length(email) <= 200 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  whatsapp text check (char_length(whatsapp) <= 40),
  mensagem text check (char_length(mensagem) <= 600),
  ip_hash text not null,
  criado_em timestamptz not null default now()
);
create index m2_vitrines_interessados_ip_idx on public.m2_vitrines_interessados (ip_hash, criado_em desc);
create index m2_vitrines_interessados_criado_idx on public.m2_vitrines_interessados (criado_em desc);

alter table public.m2_vitrines_interessados enable row level security;
revoke all on public.m2_vitrines_interessados from anon, authenticated;

comment on table public.m2_vitrines_interessados is
  'Interessados na Vitrine IA (8.30; regra 11.31): o que a pessoa enviou no formulário de /vitrine-ia e o HMAC do IP (limite por dia). Só pelo servidor.';
