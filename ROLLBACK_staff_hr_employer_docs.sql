-- desfaz MIGRATION_staff_hr_employer_docs.sql (os arquivos no bucket staff-docs ficam; só as colunas saem)
alter table public.staff_hr drop column if exists employer_docs;
alter table public.staff_hr drop column if exists i9_examined_at;
alter table public.staff_hr drop column if exists i9_examined_by;
