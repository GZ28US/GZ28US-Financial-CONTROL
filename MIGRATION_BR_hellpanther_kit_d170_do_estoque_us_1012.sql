-- BANCO BR · HellPanther BR.532.1: kit supercharger OEM Demon 170 completo (supercharger, fuel rails, bicos) comprado do ESTOQUE do GZ28US
-- por US$ 7.000, pago com o dinheiro do BR guardado no US (planilha «Cash Celsinho», linha «kit D170») — Márcio, 10/12/2026: «HellPanther» ·
-- «Era estoque do US, o BR comprou, pro HellPanther» · «foi um supercharger de Demon170 completo, com tudo, até bicos».
-- Mesmo formato dos outros gastos do Celsinho (PAID FROM GZ28US, CASH, livro LEGACY). Data = 10/04/2026, entrada do dinheiro do Celsinho
-- (o dia exato da venda não está registrado). Câmbio do dia no livro BR: 5,0035 → R$ 35.024,50.
-- Efeito: BR deve ao US +7.000 → saldo 102.501,82 → 109.501,82 (os 41.000 do Celsinho contam a favor do BR; cada gasto do BR pago com eles
-- devolve o valor ao US). A ponta do US (venda do estoque) é MIGRATION_US_hellpanther_kit_d170_venda_estoque_1012.sql.
-- Volta: ROLLBACK_BR_hellpanther_kit_d170_do_estoque_us_1012.sql.
begin;
insert into public.invoice_expenses (id, invoice_id, supplier, item, price, quantity, tax, extra, amount_usd, paid_from, paid_from_account, paid_to, source,
  payment_method, expense_date, payment_date, nature, in_legacy, in_br, us_markup_pct, item_discount)
select 'd1700c17-4b2a-4e70-9c8a-0532d1701012', i.id, 'GZ28 V8 SpeedShop USA LLC (estoque)',
       'Kit supercharger OEM Demon 170 COMPLETO (supercharger 3.0L, fuel rails e bicos injetores) — comprado do estoque do GZ28US por US$ 7.000, pago com o dinheiro do BR guardado no US (planilha Cash Celsinho, «kit D170»). Márcio 10/12/2026.',
       35024.50, 1, 0, 0, 7000, 'GZ28US', 'GZ28US', 'GZ28US', 'GZ28US', 'CASH', '2026-04-10', '2026-04-10', 'PART', true, false, 0, 0
from public.invoices i where i.invoice_code = 'BR.532.1'
  and not exists (select 1 from public.invoice_expenses where id = 'd1700c17-4b2a-4e70-9c8a-0532d1701012');
insert into public.data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
values ('hellpanther-kit-d170-1012', 'invoice_expenses', 'd1700c17-4b2a-4e70-9c8a-0532d1701012', '*ROW_CREATED*', null, '7000 USD',
        'BR.532.1 HellPanther: kit supercharger Demon 170 do estoque do US, dinheiro do Celsinho (Márcio 10/12/2026)');
do $$ begin
  if (select count(*) from public.invoice_expenses where id = 'd1700c17-4b2a-4e70-9c8a-0532d1701012') <> 1 then raise exception 'kit D170 não gravou'; end if;
end $$;
commit;
