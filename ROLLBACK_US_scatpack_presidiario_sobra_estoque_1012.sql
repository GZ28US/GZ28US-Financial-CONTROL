-- BANCO US · volta de MIGRATION_US_scatpack_presidiario_sobra_estoque_1012.sql
begin;
delete from public.inventory where id = '5ca7a2c0-2020-4d0b-9a1c-1012b0b0b0b0';
delete from public.data_fixes where check_key = 'scatpack-presidiario-1012';
commit;
