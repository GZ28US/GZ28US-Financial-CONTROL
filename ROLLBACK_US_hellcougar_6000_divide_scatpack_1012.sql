-- BANCO US · volta de MIGRATION_US_hellcougar_6000_divide_scatpack_1012.sql
begin;
delete from public.invoice_incomes where id = '5ca7a2c0-6000-4c0b-9a1c-1012c0c0c0c0';
update public.invoice_incomes p set amount = split_part(f.old_value,'|',1)::numeric, description = substr(f.old_value, position('|' in f.old_value)+1)
from public.data_fixes f where f.check_key = 'hellcougar-6000-scatpack-1012' and f.field = 'amount|description' and f.row_id = p.id::text;
delete from public.data_fixes where check_key = 'hellcougar-6000-scatpack-1012';
commit;
