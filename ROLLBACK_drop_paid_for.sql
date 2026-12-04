-- Recria paid_for e devolve os valores pela trilha (paid_for = o paid_to que a trilha gravou como new_value).
alter table public.invoice_expenses add column if not exists paid_for text;
alter table public.assets add column if not exists paid_for text;
alter table public.assets_expenses add column if not exists paid_for text;
alter table public.inputs add column if not exists paid_for text;
alter table public.inventory add column if not exists paid_for text;
alter table public.fixed_cost_expenses add column if not exists paid_for text;
update invoice_expenses e set paid_for = f.new_value from data_fixes f where f.check_key='paid-for-vira-paid-to-0412' and f.table_name='invoice_expenses' and f.field='paid_to' and f.row_id = e.id::text;
