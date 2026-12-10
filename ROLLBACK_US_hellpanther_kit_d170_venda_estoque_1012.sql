-- BANCO US · volta de MIGRATION_US_hellpanther_kit_d170_venda_estoque_1012.sql
begin;
delete from public.inventory_sales where payment_reference = 'celsinho:BR.532.1:d1700c17-4b2a-4e70-9c8a-0532d1701012';
update public.inventory i set quantity = f.old_value::numeric from public.data_fixes f
 where f.check_key = 'hellpanther-kit-d170-1012' and f.table_name = 'inventory' and f.row_id = i.id::text;
delete from public.data_fixes where check_key = 'hellpanther-kit-d170-1012';
commit;
