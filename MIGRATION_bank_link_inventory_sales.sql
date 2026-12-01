-- BANK LINK × VENDA AVULSA DO ESTOQUE (01/12/2026, pedido da sessão US — Márcio: «case os 5 depósitos antigos da Stripe»).
-- inventory_sales ganha payment_reference ('stripe:<pi_ ou ch_>'), para o repasse da Stripe reconhecer a cobrança de uma venda do estoque.
-- A venda dos catalisadores OEM Demon 170 ao Robin Blomberg (14/11) recebe a referência nas duas pernas (venda e tarifa), e o repasse
-- po_1UcwRDQfkHanzl7dgXzMVXVQ (US$ 522,72, Regions 18/11) fica resolvido: 547,09 − 24,37 = 522,72. O sync refaz a mesma conta.
begin;
alter table public.inventory_sales add column if not exists payment_reference text;
create index if not exists inventory_sales_payment_reference_idx on public.inventory_sales (payment_reference) where payment_reference is not null;
update public.inventory_sales set payment_reference = 'stripe:pi_3UbivvQfkHanzl7d1t2sCIbg' where id in ('4ee9ad37-77a2-4f2f-b81c-4428fb169016', '73514dcb-b876-4016-ba53-d148a224eef8') and payment_reference is null;
update public.stripe_payouts set members = '[{"table":"inventory_sales","id":"4ee9ad37-77a2-4f2f-b81c-4428fb169016"},{"table":"inventory_sales","id":"73514dcb-b876-4016-ba53-d148a224eef8"}]'::jsonb, members_net = 522.72, unresolved_amount = 0,
  balance_transactions = jsonb_set(balance_transactions, '{0,ours}', 'true'::jsonb)
 where id = 'po_1UcwRDQfkHanzl7dgXzMVXVQ' and unresolved_amount = 522.72 and bank_transaction_id is null;
commit;
