-- BANCO BR · volta de MIGRATION_BR_scatpack_presidiario_compra_celsinho_1012.sql
begin;
update public.invoice_expenses e set amount_usd = nullif(split_part(f.old_value,'|',1),'')::numeric, paid_from = nullif(split_part(f.old_value,'|',2),''),
  paid_from_account = nullif(split_part(f.old_value,'|',3),''), payment_method = nullif(split_part(f.old_value,'|',4),''),
  payment_date = nullif(split_part(f.old_value,'|',5),'')::date, item = 'Charger ScatPack 2020 Purchase'
from public.data_fixes f where f.check_key = 'scatpack-presidiario-1012' and f.row_id = e.id::text;
delete from public.data_fixes where check_key = 'scatpack-presidiario-1012';
commit;
