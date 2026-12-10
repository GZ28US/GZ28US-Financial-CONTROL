-- BANCO BR · volta de MIGRATION_BR_estoque_powertrain_c7_queimado_1012.sql
begin;
delete from public.inventory where id = 'c7b0e7d1-0000-4c7a-9e10-1012c7c7c7c7';
delete from public.data_fixes where check_key = 'estoque-c7-queimado-1012';
commit;
