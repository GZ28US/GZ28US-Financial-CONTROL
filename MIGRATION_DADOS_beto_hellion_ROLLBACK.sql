update invoice_expenses e set price = (o->>'price')::numeric, quantity = (o->>'quantity')::numeric, extra = (o->>'extra')::numeric,
  amount_brl = (o->>'amount_brl')::numeric, item = o->>'item', paid_from = o->>'paid_from', paid_to = o->>'paid_to'
from (select row_id, old_value::jsonb o from data_fixes where check_key = 'beto-hellion-0412') f where e.id::text = f.row_id;
delete from data_fixes where check_key = 'beto-hellion-0412';
