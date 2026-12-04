-- 04/12/2026 · passo 2 do PAID FOR = PAID TO: a coluna paid_for cai das 6 tabelas de gasto (os valores já estão no paid_to e na
-- trilha paid-for-vira-paid-to-0412). Rodar DEPOIS do deploy do FIN 0.20.4 (que não lê mais paid_for).
alter table public.invoice_expenses drop column if exists paid_for;
alter table public.assets drop column if exists paid_for;
alter table public.assets_expenses drop column if exists paid_for;
alter table public.inputs drop column if exists paid_for;
alter table public.inventory drop column if exists paid_for;
alter table public.fixed_cost_expenses drop column if exists paid_for;
