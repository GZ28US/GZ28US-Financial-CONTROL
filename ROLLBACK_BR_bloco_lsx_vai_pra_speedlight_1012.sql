-- BANCO BR · volta de MIGRATION_BR_bloco_lsx_vai_pra_speedlight_1012.sql (devolve o bloco ao estoque)
begin;
delete from public.invoice_expenses where id = 'b10c0157-0512-4c7a-9e10-1012b10c0157';
insert into public.inventory (id, description, category, quantity, unit_price, amount_usd, purchase_date, payment_date, payment_method, paid_from,
  paid_from_account, source_type, nature, in_legacy, in_br, notes)
select 'b10c0157-0000-4c7a-9e10-1012b10c0157', 'Bloco LSx', 'STOCK', 1, 5003.50, 1000, '2026-04-10', '2026-04-10', 'CASH', 'GZ28US', 'GZ28US', 'PURCHASED', 'PART', true, false,
       'ESTOQUE GZ28BR. Bloco de motor LSx (restaurado pelo rollback).'
where not exists (select 1 from public.inventory where id = 'b10c0157-0000-4c7a-9e10-1012b10c0157');
delete from public.data_fixes where check_key = 'bloco-lsx-speedlight-1012';
commit;
