-- BANCO US · volta de MIGRATION_extingue_espelho_etapa5.sql (devolve as 13 despesas e 13 itens-cópia e o casamento antigo das 6 linhas)
begin;
insert into public.invoice_expenses select (jsonb_populate_record(null::public.invoice_expenses, f.old_value::jsonb)).*
from public.data_fixes f where f.check_key = 'extingue-espelho-0912-e5' and f.table_name = 'invoice_expenses' and f.field = '*ROW_DELETED*'
on conflict (id) do nothing;
insert into public.invoice_items select (jsonb_populate_record(null::public.invoice_items, f.old_value::jsonb)).*
from public.data_fixes f where f.check_key = 'extingue-espelho-0912-e5' and f.table_name = 'invoice_items' and f.field = '*ROW_DELETED*'
on conflict (id) do nothing;
update public.bank_transactions b set
  matched_table = (f.old_value::jsonb->>'matched_table'),
  matched_id = nullif(f.old_value::jsonb->>'matched_id', ''),
  matched_members = case when jsonb_typeof(f.old_value::jsonb->'matched_members') = 'null' then null else f.old_value::jsonb->'matched_members' end,
  matched_note = f.old_value::jsonb->>'matched_note',
  match_engine = f.old_value::jsonb->>'match_engine'
from public.data_fixes f
where f.check_key = 'extingue-espelho-0912-e5' and f.table_name = 'bank_transactions' and f.row_id = b.id::text;
delete from public.data_fixes where check_key = 'extingue-espelho-0912-e5';
commit;
