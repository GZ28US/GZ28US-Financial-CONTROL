-- Desfaz MIGRATION_br_forwarder_victoria.sql (banco BR). As 3 linhas do DarkHorse voltam a via_powertrade = false.
begin;
drop trigger if exists trg_forwarder_sync on public.invoice_expenses;
drop function if exists public.trg_forwarder_sync();
update public.invoice_expenses set via_powertrade = false
 where id in ('57d1b929-aebc-4d69-bf4f-b631e446d3b4', 'e93bb89e-d27d-450d-b3e8-c47558805c20', 'b038ca8e-7e5d-4bc1-8d86-0f8b2e60f167');
alter table public.invoice_expenses drop constraint if exists invoice_expenses_forwarder_chk;
alter table public.invoice_expenses drop column if exists forwarder;
commit;
