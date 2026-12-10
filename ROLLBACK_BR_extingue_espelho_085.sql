-- BANCO BR · volta de MIGRATION_BR_extingue_espelho_085.sql (devolve as 756 despesas, 756 itens e 78 rendas das 085.N)
begin;
insert into public.invoice_payments select (jsonb_populate_record(null::public.invoice_payments, f.old_value::jsonb)).*
from public.data_fixes f where f.check_key = 'extingue-espelho-085-0912' and f.table_name = 'invoice_payments' and f.field = '*ROW_DELETED*'
on conflict (id) do nothing;
insert into public.invoice_expenses select (jsonb_populate_record(null::public.invoice_expenses, f.old_value::jsonb)).*
from public.data_fixes f where f.check_key = 'extingue-espelho-085-0912' and f.table_name = 'invoice_expenses' and f.field = '*ROW_DELETED*'
on conflict (id) do nothing;
-- invoice_parts.total é coluna gerada: entra tudo menos ela
insert into public.invoice_parts (id, invoice_id, description, unit_price, quantity, created_at, updated_at, position, payment_date, unit_price_usd, source_item, kit_group, kit_name, paid_from, mirror_expense_id, mirror_src, in_legacy, in_br)
select r.id, r.invoice_id, r.description, r.unit_price, r.quantity, r.created_at, r.updated_at, r.position, r.payment_date, r.unit_price_usd, r.source_item, r.kit_group, r.kit_name, r.paid_from, r.mirror_expense_id, r.mirror_src, r.in_legacy, r.in_br
from public.data_fixes f, jsonb_populate_record(null::public.invoice_parts, f.old_value::jsonb) r where f.check_key = 'extingue-espelho-085-0912' and f.table_name = 'invoice_parts' and f.field = '*ROW_DELETED*'
on conflict (id) do nothing;
delete from public.data_fixes where check_key = 'extingue-espelho-085-0912';
commit;
