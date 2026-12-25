-- =============================================================================
-- Fechou por Quanto — mais tipos de comércio e serviço perto do prédio (regra 11.27; épico 8.31).
-- O grupo do comércio ganha papelaria, banca de jornal, açougue, pet shop, veterinário, lavanderia, salão de
-- beleza, chaveiro, hospital, clínica, laboratório, posto de combustível e agência bancária (lista aprovada pelo
-- usuário, 25/12/2026; os CNAEs ficam em regras.ts). Creche fica de fora: já sai do Censo Escolar.
-- A consulta m2_vizinhanca_predio já agrupa por qualquer valor do enum, então não muda; os valores novos passam
-- a ter linhas na próxima carga da Receita.
-- =============================================================================

alter type public.m2_grupo_comercio add value if not exists 'papelaria';
alter type public.m2_grupo_comercio add value if not exists 'banca_jornal';
alter type public.m2_grupo_comercio add value if not exists 'acougue';
alter type public.m2_grupo_comercio add value if not exists 'pet_shop';
alter type public.m2_grupo_comercio add value if not exists 'veterinario';
alter type public.m2_grupo_comercio add value if not exists 'lavanderia';
alter type public.m2_grupo_comercio add value if not exists 'salao_beleza';
alter type public.m2_grupo_comercio add value if not exists 'chaveiro';
alter type public.m2_grupo_comercio add value if not exists 'hospital';
alter type public.m2_grupo_comercio add value if not exists 'clinica';
alter type public.m2_grupo_comercio add value if not exists 'laboratorio';
alter type public.m2_grupo_comercio add value if not exists 'posto_combustivel';
alter type public.m2_grupo_comercio add value if not exists 'banco';

comment on type public.m2_grupo_comercio is
  'Grupo do comércio pelo CNAE principal (regra 11.27): os 5 do 8.23 e os 13 do 8.31. CNAEs em regras.ts.';
