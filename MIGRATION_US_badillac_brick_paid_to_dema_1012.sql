-- BANCO US · Badillac US.033.1: «brick Badillac» US$ 550 (planilha Cash Celsinho), comprado no Facebook Marketplace, pago em cash com o
-- dinheiro do BR guardado no US. Márcio 10/12/2026: «foi pro badillac, carro do US, paid for Dema, despesa minha, entra na minha conta-corrente».
-- PAID BY GZ28LEGACY (o dinheiro era do BR) · PAID TO DEMA (débito na conta-corrente do Dema). Data = 10/04/2026, entrada do dinheiro do
-- Celsinho; dia exato da compra não registrado (Marketplace não dá recibo). Volta: ROLLBACK_US_badillac_brick_paid_to_dema_1012.sql.
begin;
insert into public.invoice_expenses (id, invoice_id, expense_date, payment_date, supplier, item, price, quantity, tax, extra, item_discount,
  source, payment_method, paid_from, paid_to, nature)
select 'bad1ac00-0550-4c0b-9a1c-1012b41c0550', 'c36af1b3-2e23-45ef-ab72-fadf1d870b6d', '2026-04-10', '2026-04-10', 'Facebook Marketplace (vendedor particular)',
       'Brick — Badillac. Pago em cash com o dinheiro do BR guardado no US (planilha Cash Celsinho, «brick Badillac»). Despesa do Dema: entra na conta-corrente dele. Data = entrada do dinheiro do Celsinho; dia da compra não registrado. Márcio 10/12/2026.',
       550, 1, 0, 0, 0, 'GZ28LEGACY', 'Cash (dinheiro) — entregue em mãos ao vendedor', 'GZ28LEGACY', 'DEMA', 'PART'
where not exists (select 1 from public.invoice_expenses where id = 'bad1ac00-0550-4c0b-9a1c-1012b41c0550');
insert into public.data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
values ('badillac-brick-dema-1012', 'invoice_expenses', 'bad1ac00-0550-4c0b-9a1c-1012b41c0550', '*ROW_CREATED*', null, '550 USD',
        'US.033.1 Badillac: brick do Marketplace, dinheiro do Celsinho, PAID TO DEMA');
commit;
