-- Desfaz MIGRATION_DADOS_chefe_paid_for_abate.sql pela trilha chefe-paid-for-0412.
begin;
update invoice_expenses set paid_for = null where id in ('14dfb6c1-429b-4d73-9a18-1cc96a76e837','a1a725f1-f5fd-4320-a768-b71df804c2d8','f2c473d1-26d8-4367-abde-7ebe05301b9e');
insert into invoice_incomes select * from jsonb_populate_recordset(null::invoice_incomes,
  (select jsonb_agg(old_value::jsonb) from data_fixes where check_key = 'chefe-paid-for-0412' and table_name = 'invoice_incomes'));
insert into invoice_items select * from jsonb_populate_recordset(null::invoice_items,
  (select jsonb_agg(old_value::jsonb) from data_fixes where check_key = 'chefe-paid-for-0412' and table_name = 'invoice_items'));
delete from data_fixes where check_key = 'chefe-paid-for-0412';
commit;
