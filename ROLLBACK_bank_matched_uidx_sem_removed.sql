-- Desfaz MIGRATION_bank_matched_uidx_sem_removed.sql. Falha (de propósito) se uma linha nova já casou com o registro de uma REMOVED:
-- nesse caso solte o casamento antigo da REMOVED antes.
begin;
drop index if exists public.bank_transactions_matched_uidx;
create unique index bank_transactions_matched_uidx on public.bank_transactions (matched_table, matched_id) where matched_id is not null;
commit;
