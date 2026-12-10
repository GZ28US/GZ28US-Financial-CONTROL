-- BANCO BR · HellPanther BR.532.1: desbloqueio da ECU feito pelo Ruben (tuner), US$ 250 em cash, 05/05/2026, pago com o dinheiro do BR
-- guardado no US (planilha Cash Celsinho, «desbloqueio ECU HellPanther»). Prova: WhatsApp 23/04 (ECU veio com o Rafa) e 06/05 ao Ruben
-- («the ECU you unlocked yesterday… My boy gave you the USD 250»). Márcio 10/12/2026: «foi feito com o Ruben». Câmbio 5,0035 → R$ 1.250,88.
-- Efeito: BR deve ao US +250. Volta: ROLLBACK_BR_hellpanther_desbloqueio_ecu_ruben_1012.sql.
begin;
insert into public.invoice_expenses (id, invoice_id, supplier, item, price, quantity, tax, extra, amount_usd, paid_from, paid_from_account, paid_to, source,
  payment_method, expense_date, payment_date, nature, in_legacy, in_br, us_markup_pct, item_discount)
select 'ec0b5320-0250-4c0b-9a1c-1012ec0b5320', '806f445f-5696-45db-8d83-7039f19d056f', 'Ruben (tuner)',
       'Desbloqueio da ECU da HellPanther — feito pelo Ruben em 05/05/2026 (a ECU veio do BR com o Rafa). Pago em cash com o dinheiro do BR guardado no US (planilha Cash Celsinho). Márcio 10/12/2026.',
       1250.88, 1, 0, 0, 250, 'GZ28US', 'GZ28US', 'GZ28US', 'GZ28US', 'CASH', '2026-05-05', '2026-05-05', 'SERVICE', true, false, 0, 0
where not exists (select 1 from public.invoice_expenses where id = 'ec0b5320-0250-4c0b-9a1c-1012ec0b5320');
insert into public.data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
values ('hellpanther-ecu-ruben-1012', 'invoice_expenses', 'ec0b5320-0250-4c0b-9a1c-1012ec0b5320', '*ROW_CREATED*', null, '250 USD',
        'BR.532.1 HellPanther: desbloqueio da ECU pelo Ruben, dinheiro do Celsinho');
commit;
