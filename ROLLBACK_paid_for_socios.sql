alter table public.invoice_expenses drop column if exists paid_for;
alter table public.assets drop column if exists paid_for;
alter table public.assets_expenses drop column if exists paid_for;
alter table public.inputs drop column if exists paid_for;
alter table public.inventory drop column if exists paid_for;
alter table public.fixed_cost_expenses drop column if exists paid_for;
alter table public.staff_expenses drop column if exists paid_for;
