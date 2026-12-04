-- 03/12/2026 · CONTA-CORRENTE DOS SÓCIOS, passo 1: o cadastro do staff sabe quem é sócio e o apelido (Márcio)
-- «ponha o campo apelido no cadastro dos sócios: eu, Dema, Heraldo, Chefe, Humberto, Beto»
alter table public.staff add column if not exists is_partner boolean not null default false;
alter table public.staff add column if not exists nickname text;
create unique index if not exists staff_partner_nickname_uidx on public.staff (upper(nickname)) where is_partner and nickname is not null;
update public.staff set is_partner = true, nickname = 'Dema'  where id = '507d328d-7305-4834-b8db-53efb0923fc9';
update public.staff set is_partner = true, nickname = 'Chefe' where id = '1239f0ec-3864-4db4-b78d-645d6fdb5b82';
update public.staff set is_partner = true, nickname = 'Beto'  where id = '35061c2a-cb8d-411a-bebb-b49f59208de3';
select name, nickname, is_partner from public.staff where is_partner order by staff_code;
