-- VOLTA de MIGRATION_income_charge_stripe.sql. Só roda limpo se nenhum attempt estiver em LINK_ACTIVE/LINK_VOID nem SUCCEEDED sem parcela
-- (senão os checks antigos recusam: aí resolva essas linhas antes). As colunas novas ficam (sem perda de dado); tire-as à mão se quiser.
drop trigger if exists trg_income_charge_stale on invoice_incomes;
drop function if exists trg_income_charge_stale_fn();
drop function if exists book_income_charge(uuid, jsonb, text);
drop function if exists attach_paid_income_charge(uuid, jsonb, text);
drop index if exists payment_attempts_payment_link_idx;
drop index if exists payment_attempts_income_idx;
alter table payment_attempts drop constraint if exists payment_attempts_status_check;
alter table payment_attempts add constraint payment_attempts_status_check check (status = any (array['OPEN','PROCESSING','SUCCEEDED','SUCCEEDED_UNBOOKED',
  'FAILED','EXPIRED','REFUNDED','PARTIALLY_REFUNDED','DISPUTED','VOIDED_TEST']));
alter table payment_attempts drop constraint if exists payment_attempts_check;
alter table payment_attempts add constraint payment_attempts_check check (installment_id is not null or provider <> 'STRIPE');
