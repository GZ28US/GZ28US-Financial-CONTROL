-- BANCO US · volta de MIGRATION_US_badillac_brick_paid_to_dema_1012.sql
begin;
delete from public.invoice_expenses where id = 'bad1ac00-0550-4c0b-9a1c-1012b41c0550';
delete from public.data_fixes where check_key = 'badillac-brick-dema-1012';
commit;
