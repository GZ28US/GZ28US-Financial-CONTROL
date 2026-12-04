-- Volta o texto anterior pela trilha chefe-hpt-equalizer-0412.
begin;
update invoice_expenses e set item = f.old_value from data_fixes f
where f.check_key = 'chefe-hpt-equalizer-0412' and f.row_id = e.id::text and f.field = 'item';
commit;
