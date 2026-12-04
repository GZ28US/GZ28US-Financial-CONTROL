drop index if exists public.staff_partner_nickname_uidx;
alter table public.staff drop column if exists nickname;
alter table public.staff drop column if exists is_partner;
