-- BANCO BR · volta de MIGRATION_BR_anistia_10pct_resto_0912.sql
begin;
update public.fixed_cost_expenses set amount_usd = 429 where id = '0dd5599c-355d-434a-b9e2-4f4398d02055' and amount_usd = 390;
update public.fixed_cost_expenses set amount_usd = 12.87 where id = 'a58c66f8-f10a-4d71-a7c5-b1b28b5f2188' and amount_usd = 11.70;
update public.invoice_expenses set amount_usd = 380.55 where id = 'cc91c5f8-275c-433f-bf92-10a973698f46' and amount_usd = 345.95;
commit;
