-- COBRAR VIA STRIPE, ajuste 28/11/2026: Pix só existe em BRL, e o Payment Link não deixa excluir os outros meios. O link do cliente passa a ser
-- do app (/ca/pay/<attempt>), que abre na hora uma Checkout Session SÓ Pix (excluded_payment_method_types + Adaptive Pricing). A linha do
-- link não tem mais payment_link_id: o check aceita link_scope. O link de teste que falhou ao nascer (pending:) fica VOID, sem id falso.
alter table payment_attempts drop constraint if exists payment_attempts_check;
alter table payment_attempts add constraint payment_attempts_check check (installment_id is not null or provider <> 'STRIPE' or payment_link_id is not null or link_scope is not null);
update payment_attempts set payment_link_id = null where payment_link_id like 'pending:%';
