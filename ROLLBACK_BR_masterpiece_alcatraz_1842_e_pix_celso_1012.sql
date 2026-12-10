-- BANCO BR · volta de MIGRATION_BR_masterpiece_alcatraz_1842_e_pix_celso_1012.sql (o PDF no storage fica)
begin;
delete from public.invoice_expenses where id = 'a1ca72a2-1842-4c0b-9a1c-1012a1ca7a2a';
delete from public.invoice_payments where id = 'a1ca72a2-9500-4c0b-9a1c-1012c0e1c0e1';
delete from public.data_fixes where check_key = 'masterpiece-alcatraz-1842-1012';
commit;
