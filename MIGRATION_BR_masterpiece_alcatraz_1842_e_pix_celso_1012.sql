-- BANCO BR · BR.529.2 (MasterPiece): duas linhas (Márcio 10/12/2026: «ok, entendi, lance as duas»).
-- 1) SAÍDA: US$ 1.842 do dinheiro da venda (wire Elite 41.000, guardado no US) pagaram a conta da Alcatraz no US (US.015.2): molas Eibach
--    US$ 1.000 (13/04) + kit de engate Mopar US$ 842 (14/04). Planilha Cash Celsinho: «saldo Celsinho BR 1842». PAID FROM GZ28US → o BR deve
--    ao US +1.842. Câmbio 5,0035 (o do dinheiro do Celsinho) → R$ 9.216,45.
-- 2) RENDA: o Celso repôs ao GZ28BR em reais: PIX de R$ 9.500,00 Caixa → GZ28 Comércio (C6), 29/04/2026 13:20 (Brasília), comprovante
--    enviado no WhatsApp naquele dia. Recebido pelo GZ28LEGACY: não cruza com o US.
-- Volta: ROLLBACK_BR_masterpiece_alcatraz_1842_e_pix_celso_1012.sql.
begin;
insert into public.invoice_expenses (id, invoice_id, supplier, item, price, quantity, tax, extra, amount_usd, paid_from, paid_from_account, paid_to, source,
  payment_method, expense_date, payment_date, nature, in_legacy, in_br, us_markup_pct, item_discount)
select 'a1ca72a2-1842-4c0b-9a1c-1012a1ca7a2a', 'bfe2a5ab-251e-4f78-8d4d-8d1796aec4b5', 'GZ28 V8 SpeedShop USA LLC',
       'US$ 1.842 do dinheiro da venda (wire Elite 41.000, guardado no US) usados na conta do Celso no US: Alcatraz US.015.2, molas Eibach US$ 1.000 + kit de engate Mopar US$ 842 (planilha Cash Celsinho, «saldo Celsinho BR 1842»). O Celso repôs em reais ao GZ28BR: PIX R$ 9.500 de 29/04/2026, renda nesta invoice. Márcio 10/12/2026.',
       9216.45, 1, 0, 0, 1842, 'GZ28US', 'GZ28US', 'GZ28US', 'GZ28US', 'TRANSFER', '2026-04-14', '2026-04-14', 'MONEY', true, false, 0, 0
where not exists (select 1 from public.invoice_expenses where id = 'a1ca72a2-1842-4c0b-9a1c-1012a1ca7a2a');
insert into public.invoice_payments (id, invoice_id, amount, payment_date, paid_at, source, paid_to, paid_from, description, receipt_url, in_legacy, in_br)
select 'a1ca72a2-9500-4c0b-9a1c-1012c0e1c0e1', 'bfe2a5ab-251e-4f78-8d4d-8d1796aec4b5', 9500, '2026-04-29', '2026-04-29T16:20:33+00', 'PIX', 'GZ28LEGACY', 'Celso Pimentel Ésper',
       'PIX Celso Pimentel Ésper (Caixa) → GZ28 Comércio (C6) R$ 9.500,00 em 29/04/2026 13:20 — reposição dos US$ 1.842 do dinheiro da MasterPiece usados na Alcatraz (molas + engate) no US. Comprovante do WhatsApp de 29/04.',
       '["https://saaowriaptbvfoqoykrh.supabase.co/storage/v1/object/public/expense-receipts/bfe2a5ab-251e-4f78-8d4d-8d1796aec4b5/incomes/pix-celso-9500-2026-04-29.pdf"]',
       true, false
where not exists (select 1 from public.invoice_payments where id = 'a1ca72a2-9500-4c0b-9a1c-1012c0e1c0e1');
insert into public.data_fixes (check_key, table_name, row_id, field, old_value, new_value, label) values
 ('masterpiece-alcatraz-1842-1012', 'invoice_expenses', 'a1ca72a2-1842-4c0b-9a1c-1012a1ca7a2a', '*ROW_CREATED*', null, '1842 USD', 'BR.529.2: 1.842 do dinheiro do Celsinho na Alcatraz (US)'),
 ('masterpiece-alcatraz-1842-1012', 'invoice_payments', 'a1ca72a2-9500-4c0b-9a1c-1012c0e1c0e1', '*ROW_CREATED*', null, '9500 BRL', 'BR.529.2: PIX do Celso R$ 9.500 de 29/04/2026');
commit;
