-- BANCO BR · MODELO ÚNICO US × BR/LEGACY (Márcio, 09/12/2026: «faça o certo, o que tem que ser feito pra ficar tudo perfeito»).
-- Três despesas do livro BR pagas pelo GZ28US ainda levavam os +10% que a ANISTIA de 18/10/2026 tirou das demais
-- (docs/ANISTIA-10PCT-CAMBIO-BR-PAGO-PELO-US-2026-10-18.json): o US$ da linha passa a ser o que a Regions pagou, igual à cópia do US.
-- Efeito no saldo BR deve ao US: −74,77 (−39,00 −1,17 −34,60). Volta: ROLLBACK_BR_anistia_10pct_resto_0912.sql.
begin;
insert into public.data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'anistia-10pct-resto-0912', 'fixed_cost_expenses', id::text, 'amount_usd', amount_usd::text, '390', 'UltraMsg API 19/06 — sem os +10% (anistia 18/10), = o que a Regions pagou' from public.fixed_cost_expenses where id = '0dd5599c-355d-434a-b9e2-4f4398d02055' and amount_usd = 429;
update public.fixed_cost_expenses set amount_usd = 390 where id = '0dd5599c-355d-434a-b9e2-4f4398d02055' and amount_usd = 429;
insert into public.data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'anistia-10pct-resto-0912', 'fixed_cost_expenses', id::text, 'amount_usd', amount_usd::text, '11.70', 'UltraMsg 3% International Service Assessment 22/06 — sem os +10% (anistia 18/10)' from public.fixed_cost_expenses where id = 'a58c66f8-f10a-4d71-a7c5-b1b28b5f2188' and amount_usd = 12.87;
update public.fixed_cost_expenses set amount_usd = 11.70 where id = 'a58c66f8-f10a-4d71-a7c5-b1b28b5f2188' and amount_usd = 12.87;
insert into public.data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'anistia-10pct-resto-0912', 'invoice_expenses', id::text, 'amount_usd', amount_usd::text, '345.95', 'TSP 000522194 2× Cometic MLX 19/05 — sem os +10% (anistia 18/10)' from public.invoice_expenses where id = 'cc91c5f8-275c-433f-bf92-10a973698f46' and amount_usd = 380.55;
update public.invoice_expenses set amount_usd = 345.95 where id = 'cc91c5f8-275c-433f-bf92-10a973698f46' and amount_usd = 380.55;
commit;
