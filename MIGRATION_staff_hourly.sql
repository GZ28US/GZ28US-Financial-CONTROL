-- STAFF POR HORA (Márcio 06/12/2026 via Processos & Legais 2: «Na season, vamos pôr o valor da hora… ele só vai receber pelo que ele
-- registrou nas duties. Sempre que o formato de recebimento do funcionário for por hora, será assim.»)
--   seasons.pay_type ganha 'HOURLY' (a coluna não tem CHECK; nada a mudar nela). pay_rate = US$/hora; pay_day = dia da semana do pagamento.
--   A linha da semana (staff_expenses, type 'HOURLY') guarda as HORAS e o EXTRATO por duty; congela quando a semana fecha.
--   staff_hour_adjustments: ajuste manual de tempo, só login de staff (não view-only), com trilha — nunca apagado, só anulado.
alter table public.staff_expenses add column if not exists hours numeric;
alter table public.staff_expenses add column if not exists hours_detail jsonb;
alter table public.staff_expenses add column if not exists hours_frozen_at timestamptz;

create table if not exists public.staff_hour_adjustments (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.staff(id) on delete cascade,
  work_date date not null,
  seconds integer not null check (seconds <> 0),
  reason text not null check (length(btrim(reason)) > 0),
  by_email text not null,
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by text,
  void_reason text
);
create index if not exists staff_hour_adjustments_staff_date on public.staff_hour_adjustments (staff_id, work_date);
alter table public.staff_hour_adjustments enable row level security;   -- sem policy: só o servidor (service role) lê e grava
grant select, insert, update, delete on public.staff_hour_adjustments to authenticated;  -- exigência do roda-sql; a RLS sem policy barra
grant select, insert, update, delete on public.staff_hour_adjustments to service_role;
