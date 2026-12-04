-- Volta pela trilha paid-for-vira-paid-to-0412 (rodar ANTES do drop da coluna paid_for, ou recriá-la primeiro).
begin;
insert into invoices select * from jsonb_populate_recordset(null::invoices, (select jsonb_agg(old_value::jsonb) from data_fixes where check_key='paid-for-vira-paid-to-0412' and table_name='invoices' and field='*row'));
insert into invoice_services select * from jsonb_populate_recordset(null::invoice_services, (select jsonb_agg(old_value::jsonb) from data_fixes where check_key='paid-for-vira-paid-to-0412' and table_name='invoice_services' and field='*row'));
insert into invoice_expenses select * from jsonb_populate_recordset(null::invoice_expenses, (select jsonb_agg(old_value::jsonb) from data_fixes where check_key='paid-for-vira-paid-to-0412' and table_name='invoice_expenses' and field='*row'));
update invoice_expenses e set paid_to = f.old_value from data_fixes f where f.check_key='paid-for-vira-paid-to-0412' and f.table_name='invoice_expenses' and f.field='paid_to' and f.row_id = e.id::text;
commit;
