-- BANCO BR · volta de MIGRATION_BR_estoque_c7_queimado_3250_1012.sql
begin;
update public.inventory i set amount_usd = split_part(f.old_value,'|',1)::numeric, unit_price = split_part(f.old_value,'|',2)::numeric,
  supplier = nullif(split_part(f.old_value,'|',3),''), purchase_date = split_part(f.old_value,'|',4)::date, payment_date = split_part(f.old_value,'|',5)::date
from public.data_fixes f where f.check_key = 'estoque-c7-3250-1012' and f.row_id = i.id::text;
delete from public.data_fixes where check_key = 'estoque-c7-3250-1012';
commit;
