-- BANCO BR · volta de MIGRATION_BR_hellpanther_kit_d170_do_estoque_us_1012.sql (apaga a linha criada)
begin;
delete from public.invoice_expenses where id = 'd1700c17-4b2a-4e70-9c8a-0532d1701012';
delete from public.data_fixes where check_key = 'hellpanther-kit-d170-1012';
commit;
