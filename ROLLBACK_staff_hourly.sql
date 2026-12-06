-- desfaz MIGRATION_staff_hourly.sql (as linhas HOURLY de staff_expenses ficam; só perdem as colunas de horas)
drop table if exists public.staff_hour_adjustments;
alter table public.staff_expenses drop column if exists hours_frozen_at;
alter table public.staff_expenses drop column if exists hours_detail;
alter table public.staff_expenses drop column if exists hours;
