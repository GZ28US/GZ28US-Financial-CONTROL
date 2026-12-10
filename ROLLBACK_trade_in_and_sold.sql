-- desfaz MIGRATION_trade_in_and_sold.sql (perde o elo e a data de venda gravados)
drop index if exists public.invoice_expenses_trade_income_idx;
alter table public.invoice_expenses drop column if exists trade_income_id;
alter table public.rides drop column if exists sold_at;
alter table public.rides drop column if exists sold_to;
