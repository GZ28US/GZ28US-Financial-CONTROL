-- Desfaz a varredura de 03/12/2026 pela trilha (check_key conta-corrente-socios-0312).
begin;
delete from assets where id::text in (select row_id from data_fixes where check_key = 'conta-corrente-socios-0312' and table_name = 'assets' and field = 'INSERT');
delete from fixed_cost_expenses where id::text in (select row_id from data_fixes where check_key = 'conta-corrente-socios-0312' and table_name = 'fixed_cost_expenses' and field = 'INSERT');
update fixed_cost_expenses x set paid_from = d.old_value from data_fixes d where d.check_key = 'conta-corrente-socios-0312' and d.table_name = 'fixed_cost_expenses' and d.field = 'paid_from' and x.id::text = d.row_id;
update fixed_cost_expenses x set source = d.old_value from data_fixes d where d.check_key = 'conta-corrente-socios-0312' and d.table_name = 'fixed_cost_expenses' and d.field = 'source' and x.id::text = d.row_id;
update staff_expenses x set origin = d.old_value from data_fixes d where d.check_key = 'conta-corrente-socios-0312' and d.table_name = 'staff_expenses' and d.field = 'origin' and x.id::text = d.row_id;
update staff_expenses x set paid_for = null from data_fixes d where d.check_key = 'conta-corrente-socios-0312' and d.table_name = 'staff_expenses' and d.field = 'paid_for' and x.id::text = d.row_id;
update invoice_expenses x set paid_for = null from data_fixes d where d.check_key = 'conta-corrente-socios-0312' and d.table_name = 'invoice_expenses' and d.field = 'paid_for' and x.id::text = d.row_id;
delete from data_fixes where check_key = 'conta-corrente-socios-0312';
commit;
