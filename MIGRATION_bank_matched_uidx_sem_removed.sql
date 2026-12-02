-- AUTO-BOOK em ERROR (02/12/2026, pedido da sessão US): linha que o Plaid tirou (pending -> posted, status REMOVED) guarda o
-- casamento antigo para auditoria, mas o índice único ainda a contava. A linha nova (a posted) casava com o MESMO registro e
-- batia no bank_transactions_matched_uidx: «EXACT 2026-10-26 · Temu · 36.76: duplicate key». Cinco linhas presas assim
-- (Temu 36,76 e 6,23; Amazon 6,91; Anthropic 200; HP Tuners 200). O pool do motor já ignora REMOVED; o índice passa a ignorar também.
-- Nenhum dado muda.
begin;
drop index if exists public.bank_transactions_matched_uidx;
create unique index bank_transactions_matched_uidx on public.bank_transactions (matched_table, matched_id)
  where matched_id is not null and match_status <> 'REMOVED';
commit;
