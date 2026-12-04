-- Devolve as 3 colunas e os valores pela trilha limpa-duplicados-socios-0412.
begin;
alter table public.staff add column if not exists is_partner boolean not null default false;
alter table public.staff_expenses add column if not exists paid_for text;
alter table public.staff_expenses add column if not exists paid_via text;
update staff s set is_partner = true from data_fixes f where f.check_key='limpa-duplicados-socios-0412' and f.table_name='staff' and f.row_id = s.id::text;
update staff_expenses e set paid_for = f.old_value from data_fixes f where f.check_key='limpa-duplicados-socios-0412' and f.field='paid_for' and f.row_id = e.id::text;
update staff_expenses e set paid_via = f.old_value from data_fixes f where f.check_key='limpa-duplicados-socios-0412' and f.field='paid_via' and f.row_id = e.id::text;
drop index if exists staff_nickname_uidx;
create unique index if not exists staff_partner_nickname_uidx on public.staff (upper(nickname)) where is_partner and nickname is not null;
commit;
