-- 03/12/2026 · CONTA-CORRENTE DOS SÓCIOS, passo 2: PAID FOR em toda tabela de gasto (Márcio)
-- NULL = a conta é da empresa; DEMA / CHEFE / BETO = conta pessoal do sócio (débito na conta-corrente dele, fora do DRE).
-- Sem CHECK, como o paid_from: a régua mora em lib/partners.ts.
alter table public.invoice_expenses add column if not exists paid_for text;
alter table public.assets add column if not exists paid_for text;
alter table public.assets_expenses add column if not exists paid_for text;
alter table public.inputs add column if not exists paid_for text;
alter table public.inventory add column if not exists paid_for text;
alter table public.fixed_cost_expenses add column if not exists paid_for text;
alter table public.staff_expenses add column if not exists paid_for text;
