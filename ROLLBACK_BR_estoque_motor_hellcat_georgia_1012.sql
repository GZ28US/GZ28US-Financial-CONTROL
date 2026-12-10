-- BANCO BR · volta de MIGRATION_BR_estoque_motor_hellcat_georgia_1012.sql
begin;
delete from public.inventory where id in ('4e11ca70-4500-4c7a-9e10-1012ca70a500', '4e11ca70-0109-4c7a-9e10-1012ca70a109');
delete from public.data_fixes where check_key = 'motor-hellcat-georgia-1012';
commit;
