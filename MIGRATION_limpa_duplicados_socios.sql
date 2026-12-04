-- 04/12/2026 · CAMPOS DUPLICADOS FORA (Márcio: «vc fez este recurso novo sem criar nenhum campo duplicado? … LIMPE TODOS OS CAMPOS DUPLICADOS»)
-- 1) staff.is_partner      = o POSITION já dizia «… - Owner» (3 de 3). Sócio agora = POSITION com Owner (lib/partners isOwnerPosition).
-- 2) staff_expenses.paid_for = origin PERSONAL + season do sócio já diziam (42 de 42 linhas PAID FOR DEMA = PERSONAL na season do Márcio).
-- 3) staff_expenses.paid_via = payment_method de novo (o formulário gravava o mesmo valor nos dois; onde divergem, o payment_method é o certo).
-- Antes de cair, todo valor preenchido vai para data_fixes (trilha limpa-duplicados-socios-0412). Rodar DEPOIS do deploy do código (FIN 0.20.3).
begin;
insert into data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'limpa-duplicados-socios-0412', 'staff', id::text, 'is_partner', 'true', null, 'campo duplicado (POSITION Owner)' from staff where is_partner;
insert into data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'limpa-duplicados-socios-0412', 'staff_expenses', id::text, 'paid_for', paid_for, null, 'campo duplicado (origin PERSONAL + season)' from staff_expenses where paid_for is not null;
insert into data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'limpa-duplicados-socios-0412', 'staff_expenses', id::text, 'paid_via', paid_via, payment_method, 'campo duplicado (payment_method)' from staff_expenses where paid_via is not null;
drop index if exists staff_partner_nickname_uidx;
alter table public.staff drop column is_partner;
create unique index if not exists staff_nickname_uidx on public.staff (upper(nickname)) where nickname is not null;
alter table public.staff_expenses drop column paid_for;
alter table public.staff_expenses drop column paid_via;
commit;
