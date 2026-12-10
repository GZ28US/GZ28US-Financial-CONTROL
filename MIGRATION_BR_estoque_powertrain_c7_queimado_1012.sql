-- BANCO BR · ESTOQUE do BR: «PowerTrain Corvette C7 queimado» (C7 manual), comprado por US$ 3.300 com o dinheiro do BR guardado no US
-- (planilha «Cash Celsinho», linha «C7 burnt») — Márcio, 10/12/2026: «isso é estoque do BR, foi pra lá» · «foi um powertrain completo de
-- Corvette C7 manual queimado que compramos» · «PowerTrain Corvette C7 queimado, chame assim».
-- Mesmo formato dos gastos do Celsinho (PAID FROM GZ28US, CASH, livro LEGACY). Data = 10/04/2026, entrada do dinheiro do Celsinho (a conversa
-- da compra não foi achada no WhatsApp). Câmbio do dia no livro BR: 5,0035 → R$ 16.511,55.
-- Efeito: BR deve ao US +3.300 (o crédito do Celsinho já gasto deixa de contar). Volta: ROLLBACK_BR_estoque_powertrain_c7_queimado_1012.sql.
begin;
insert into public.inventory (id, description, category, quantity, unit_price, amount_usd, purchase_date, payment_date, payment_method, paid_from,
  paid_from_account, source_type, nature, in_legacy, in_br, notes)
select 'c7b0e7d1-0000-4c7a-9e10-1012c7c7c7c7', 'PowerTrain Corvette C7 queimado', 'STOCK', 1, 16511.55, 3300, '2026-04-10', '2026-04-10', 'CASH', 'GZ28US',
       'GZ28US', 'PURCHASED', 'PART', true, false,
       'ESTOQUE GZ28BR. Powertrain completo de Corvette C7 manual, de carro queimado. US$ 3.300 pagos com o dinheiro do BR guardado no caixa do GZ28US (planilha Cash Celsinho, «C7 burnt»). Data = entrada do dinheiro do Celsinho (10/04/2026); dia exato da compra e vendedor não registrados. Márcio 10/12/2026.'
where not exists (select 1 from public.inventory where id = 'c7b0e7d1-0000-4c7a-9e10-1012c7c7c7c7');
insert into public.data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
values ('estoque-c7-queimado-1012', 'inventory', 'c7b0e7d1-0000-4c7a-9e10-1012c7c7c7c7', '*ROW_CREATED*', null, '3300 USD',
        'Estoque BR: PowerTrain Corvette C7 queimado, dinheiro do Celsinho (Márcio 10/12/2026)');
commit;
