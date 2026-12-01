-- VOLTA de MIGRATION_bank_link_inventory_sales.sql (apaga a referência de pagamento das vendas do estoque; o repasse volta a «não resolvido»)
begin;
update public.stripe_payouts set members = '[]'::jsonb, members_net = 0, unresolved_amount = 522.72, balance_transactions = jsonb_set(balance_transactions, '{0,ours}', 'false'::jsonb) where id = 'po_1UcwRDQfkHanzl7dgXzMVXVQ' and bank_transaction_id is null;
drop index if exists public.inventory_sales_payment_reference_idx;
alter table public.inventory_sales drop column if exists payment_reference;
commit;
