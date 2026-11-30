-- Épico 8.16 (regra 11.13): m2_predios.busca_nome_em marca a busca pelo nome do condomínio, feita uma
-- vez por prédio com planta indicativa. Coluna nula por padrão; a RLS da tabela continua só de admin.
begin;
select plan(4);
select has_column('public', 'm2_predios', 'busca_nome_em', 'coluna busca_nome_em existe (8.16)');
select col_type_is('public', 'm2_predios', 'busca_nome_em', 'timestamp with time zone', 'busca_nome_em é timestamptz');
select col_is_null('public', 'm2_predios', 'busca_nome_em', 'busca_nome_em aceita nulo (ainda não buscado)');
select policies_are('public', 'm2_predios', array['m2_predios_leitura_admin'], 'RLS de m2_predios inalterada');
select * from finish();
rollback;
