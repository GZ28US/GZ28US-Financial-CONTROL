-- desfaz MIGRATION_staff_hr_hire_date.sql
alter table public.staff_hr drop column if exists new_hire_reported_at;
alter table public.staff_hr drop column if exists hire_date;
