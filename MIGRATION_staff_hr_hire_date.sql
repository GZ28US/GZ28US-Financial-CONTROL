-- Data de contratação + Florida New Hire Report (empregado W-2 novo: reportar em até 20 dias da contratação).
-- Pedido da Processos & Legais 2, 06/12/2026. Só ACRESCENTA colunas; nada muda no que já existe.
alter table public.staff_hr add column if not exists hire_date date;
alter table public.staff_hr add column if not exists new_hire_reported_at date;
