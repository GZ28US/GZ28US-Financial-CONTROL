-- BANCO BR · volta de MIGRATION_BR_estoque_bloco_lsx_1012.sql
begin;
delete from public.inventory where id = 'b10c0157-0000-4c7a-9e10-1012b10c0157';
delete from public.data_fixes where check_key = 'estoque-bloco-lsx-1012';
commit;
