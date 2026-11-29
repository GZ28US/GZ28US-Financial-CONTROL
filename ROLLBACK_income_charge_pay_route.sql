-- VOLTA de MIGRATION_income_charge_pay_route.sql (só roda se não houver link de renda sem payment_link_id)
alter table payment_attempts drop constraint if exists payment_attempts_check;
alter table payment_attempts add constraint payment_attempts_check check (installment_id is not null or provider <> 'STRIPE' or payment_link_id is not null);
