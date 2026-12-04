update fixed_cost_expenses e set paid_from = o->>'paid_from', description = o->>'description' from (select row_id, old_value::jsonb o from data_fixes where check_key = 'livro-c2b-0412' and table_name = 'fixed_cost_expenses') f where e.id::text = f.row_id;
update assets e set paid_from = o->>'paid_from', description = o->>'description' from (select row_id, old_value::jsonb o from data_fixes where check_key = 'livro-c2b-0412' and table_name = 'assets') f where e.id::text = f.row_id;
update financing e set lender = f.old_value from data_fixes f where f.check_key = 'livro-c2b-0412' and f.table_name = 'financing' and e.id::text = f.row_id;
delete from data_fixes where check_key = 'livro-c2b-0412';
