-- BANCO BR · volta de MIGRATION_BR_kong_hulk_para_hellkong_1012.sql
begin;
update public.invoice_expenses e set invoice_id = f.old_value::uuid
  from public.data_fixes f
 where f.check_key = 'kong-hulk-para-hellkong-1012' and f.row_id = e.id::text;
delete from public.data_fixes where check_key = 'kong-hulk-para-hellkong-1012';
commit;
