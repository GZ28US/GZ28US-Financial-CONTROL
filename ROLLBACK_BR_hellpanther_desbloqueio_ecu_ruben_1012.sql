-- BANCO BR · volta de MIGRATION_BR_hellpanther_desbloqueio_ecu_ruben_1012.sql
begin;
delete from public.invoice_expenses where id = 'ec0b5320-0250-4c0b-9a1c-1012ec0b5320';
delete from public.data_fixes where check_key = 'hellpanther-ecu-ruben-1012';
commit;
