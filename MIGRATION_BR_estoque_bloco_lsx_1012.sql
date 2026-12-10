-- BANCO BR · ESTOQUE do BR: «Bloco LSx», US$ 1.000 pagos com o dinheiro do BR guardado no US (planilha Cash Celsinho, «bloco LSx»).
-- Márcio 10/12/2026: «estoque do BR». Data = 10/04/2026, entrada do dinheiro do Celsinho (dia da compra e vendedor não registrados).
-- Câmbio 5,0035 → R$ 5.003,50. Efeito: BR deve ao US +1.000. Volta: ROLLBACK_BR_estoque_bloco_lsx_1012.sql.
begin;
insert into public.inventory (id, description, category, quantity, unit_price, amount_usd, purchase_date, payment_date, payment_method, paid_from,
  paid_from_account, source_type, nature, in_legacy, in_br, notes)
select 'b10c0157-0000-4c7a-9e10-1012b10c0157', 'Bloco LSx', 'STOCK', 1, 5003.50, 1000, '2026-04-10', '2026-04-10', 'CASH', 'GZ28US',
       'GZ28US', 'PURCHASED', 'PART', true, false,
       'ESTOQUE GZ28BR. Bloco de motor LSx. US$ 1.000 pagos com o dinheiro do BR guardado no caixa do GZ28US (planilha Cash Celsinho, «bloco LSx»). Data = entrada do dinheiro do Celsinho (10/04/2026); dia exato da compra e vendedor não registrados. Márcio 10/12/2026.'
where not exists (select 1 from public.inventory where id = 'b10c0157-0000-4c7a-9e10-1012b10c0157');
insert into public.data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
values ('estoque-bloco-lsx-1012', 'inventory', 'b10c0157-0000-4c7a-9e10-1012b10c0157', '*ROW_CREATED*', null, '1000 USD',
        'Estoque BR: Bloco LSx, dinheiro do Celsinho (Márcio 10/12/2026)');
commit;
