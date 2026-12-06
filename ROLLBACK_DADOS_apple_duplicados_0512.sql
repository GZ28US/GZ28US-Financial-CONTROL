-- volta do MIGRATION_DADOS_apple_duplicados_0512: recria as 2 linhas a partir de data_fixes e devolve o recibo da 16/03 ao que era.
set local gz28.porteiro = 'off';
insert into public.fixed_cost_expenses
select (jsonb_populate_record(null::public.fixed_cost_expenses, old_value::jsonb)).*
  from public.data_fixes where check_key = 'apple-dup-0512' and field = '*row';
update public.fixed_cost_expenses f set receipt_url = d.old_value
  from public.data_fixes d where d.check_key = 'apple-dup-0512' and d.field = 'receipt_url' and f.id::text = d.row_id;
