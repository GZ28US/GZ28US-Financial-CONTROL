-- BANCO BR · o «Bloco LSx» (US$ 1.000, dinheiro do Celsinho) NÃO é estoque: é da SpeedLight BR.512.1 (Márcio 10/12/2026: «sim, mude pra BR.512.1»).
-- Prova (WhatsApp, ADMINISTRAÇÃO 03/05/2026): bloco GM Performance 6-Bolt LSx «que era o que faltava pra fecharmos o nosso motor pica da SpeedLight»,
-- buscado em Tampa em 02/05/2026 e deixado na PowerTrade. Sai a linha de estoque b10c0157…, entra despesa na BR.512.1. Saldo BR↔US igual.
-- Volta: ROLLBACK_BR_bloco_lsx_vai_pra_speedlight_1012.sql.
begin;
insert into public.invoice_expenses (id, invoice_id, supplier, item, price, quantity, tax, extra, amount_usd, paid_from, paid_from_account, paid_to, source,
  payment_method, expense_date, payment_date, nature, in_legacy, in_br, us_markup_pct, item_discount)
select 'b10c0157-0512-4c7a-9e10-1012b10c0157', '972e123e-06eb-41f5-a6bd-451bbe061f2c', 'Vendedor particular (Tampa FL)',
       'Bloco GM Performance 6-Bolt LSx — o que faltava pro motor da SpeedLight; buscado em Tampa em 02/05/2026 e deixado na PowerTrade (foi de avião). Pago em cash com o dinheiro do BR guardado no US (planilha Cash Celsinho, «bloco LSx»). Márcio 10/12/2026.',
       5003.50, 1, 0, 0, 1000, 'GZ28US', 'GZ28US', 'GZ28US', 'GZ28US', 'CASH', '2026-05-02', '2026-05-02', 'PART', true, false, 0, 0
where not exists (select 1 from public.invoice_expenses where id = 'b10c0157-0512-4c7a-9e10-1012b10c0157');
delete from public.inventory where id = 'b10c0157-0000-4c7a-9e10-1012b10c0157';
insert into public.data_fixes (check_key, table_name, row_id, field, old_value, new_value, label) values
 ('bloco-lsx-speedlight-1012', 'inventory', 'b10c0157-0000-4c7a-9e10-1012b10c0157', '*ROW_DELETED*', 'Bloco LSx 1000 USD estoque', null, 'Bloco LSx sai do estoque BR'),
 ('bloco-lsx-speedlight-1012', 'invoice_expenses', 'b10c0157-0512-4c7a-9e10-1012b10c0157', '*ROW_CREATED*', null, '1000 USD BR.512.1', 'Bloco LSx vai pra SpeedLight BR.512.1');
commit;
