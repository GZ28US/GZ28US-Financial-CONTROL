-- BANCO BR · ESTOQUE do GZ28BR: motor de HellCat 6.2 completo buscado na Geórgia (28/02–02/03/2026), US$ 4.500, pago pelo US
-- (US$ 3.500 do caixa do US + US$ 1.000 que era do GZ28BR, mas guardado no US). Prova: WhatsApp «GZ28US - $ Control» 21/02 («Mandei 4.5k no motor
-- de HellCat completo») e 02/03 («Usei os últimos USD 3.5k pra comprar o motor do HellCat neste fds…»). Márcio 10/12/2026: «sim, pode lançar».
-- + hotel da viagem, Quality Inn Albany GA, US$ 109,40, cartão Regions 7666, 02/03 (linha Regions d82e140e), mesmo purchase_group.
-- Câmbio = bid de 02/03/2026 (fx_usd_brl_daily) 5,1704 → R$ 23.266,80 e R$ 565,64. PAID FROM GZ28US → o BR deve ao US +4.609,40.
-- NÃO lançado aqui (falta prova): a reposição de US$ 5.000 pelo cartão Global (crédito do BR) e os US$ 500 cash de 04/03.
-- Volta: ROLLBACK_BR_estoque_motor_hellcat_georgia_1012.sql.
begin;
insert into public.inventory (id, description, category, quantity, unit_price, amount_usd, purchase_date, payment_date, payment_method, paid_from,
  paid_from_account, source_type, nature, in_legacy, in_br, purchase_group, notes)
select '4e11ca70-4500-4c7a-9e10-1012ca70a500', 'Motor HellCat 6.2 completo (buscado na Geórgia)', 'STOCK', 1, 23266.80, 4500, '2026-03-02', '2026-03-02', 'CASH',
       'GZ28US', 'GZ28US', 'PURCHASED', 'PART', true, false, '4e11ca70-0302-4c7a-9e10-1012ca70c0de',
       'ESTOQUE GZ28BR. Motor de HellCat 6.2 completo, buscado na Geórgia de 28/02 a 02/03/2026. US$ 4.500 pagos pelo US (3.500 do caixa do US + 1.000 que era do GZ28BR). Reposição pelo cartão Global e US$ 500 de despesas da viagem: ver o grupo $ Control (02/03 e 04/03). Márcio 10/12/2026.'
where not exists (select 1 from public.inventory where id = '4e11ca70-4500-4c7a-9e10-1012ca70a500');
insert into public.inventory (id, description, category, quantity, unit_price, amount_usd, purchase_date, payment_date, payment_method, paid_from,
  paid_from_account, source_type, nature, in_legacy, in_br, purchase_group, supplier, notes)
select '4e11ca70-0109-4c7a-9e10-1012ca70a109', 'Hotel da busca do motor HellCat — Quality Inn Albany GA', 'STOCK', 1, 565.64, 109.40, '2026-03-02', '2026-03-02', 'CARD',
       'GZ28US', 'GZ28US', 'PURCHASED', 'SERVICE', true, false, '4e11ca70-0302-4c7a-9e10-1012ca70c0de', 'Quality Inn Albany',
       'Custo da viagem de busca do motor HellCat (estoque GZ28BR): hotel em Albany GA, cartão Regions 7666, 02/03/2026 (linha Regions d82e140e). Dentro dos US$ 500 de despesas da viagem. Márcio 10/12/2026.'
where not exists (select 1 from public.inventory where id = '4e11ca70-0109-4c7a-9e10-1012ca70a109');
insert into public.data_fixes (check_key, table_name, row_id, field, old_value, new_value, label) values
 ('motor-hellcat-georgia-1012', 'inventory', '4e11ca70-4500-4c7a-9e10-1012ca70a500', '*ROW_CREATED*', null, '4500 USD', 'Estoque BR: motor HellCat da Geórgia, pago pelo US'),
 ('motor-hellcat-georgia-1012', 'inventory', '4e11ca70-0109-4c7a-9e10-1012ca70a109', '*ROW_CREATED*', null, '109.40 USD', 'Estoque BR: hotel Albany da busca do motor HellCat');
commit;
