-- BANCO BR · volta de MIGRATION_BR_worktruck_compra_paga_pelo_br_1012.sql
begin;
update public.invoice_expenses e
   set paid_from = f.old_value::jsonb->>'paid_from', item = f.old_value::jsonb->>'item'
  from public.data_fixes f
 where f.check_key = 'worktruck-compra-br-1012' and f.row_id = e.id::text;
delete from public.data_fixes where check_key = 'worktruck-compra-br-1012';
commit;
