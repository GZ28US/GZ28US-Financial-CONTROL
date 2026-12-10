-- BANCO BR · «PowerTrain Corvette C7 queimado»: valor e compra pelas SMS (Márcio 10/12/2026: «3250»). Vendedor particular Joey (Jupiter FL),
-- acordo de US$ 3.250 em 18/04/2026 e pagamento em cash na retirada, 02/05/2026. A planilha Cash Celsinho dizia 3.300.
-- R$ 16.261,38 (câmbio 5,0035, o mesmo do dinheiro do Celsinho). Efeito: o BR deve ao US 50 a menos.
-- Volta: ROLLBACK_BR_estoque_c7_queimado_3250_1012.sql.
begin;
insert into public.data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'estoque-c7-3250-1012', 'inventory', id::text, 'amount_usd|unit_price|supplier|purchase_date|payment_date',
       amount_usd||'|'||unit_price||'|'||coalesce(supplier,'')||'|'||purchase_date||'|'||payment_date, '3250|16261.38|Joey (Jupiter FL)|2026-05-02|2026-05-02',
       'C7 queimado: US$ 3.250 pagos ao Joey em 02/05/2026 (Márcio 10/12/2026)'
from public.inventory where id = 'c7b0e7d1-0000-4c7a-9e10-1012c7c7c7c7' and amount_usd = 3300;
update public.inventory set amount_usd = 3250, unit_price = 16261.38, supplier = 'Joey (Jupiter FL)', purchase_date = '2026-05-02', payment_date = '2026-05-02',
  notes = 'ESTOQUE GZ28BR. Powertrain completo de Corvette C7 Stingray 2015 manual, de carro queimado (compramos o carro inteiro para tirar o powertrain). Vendedor particular Joey, Jupiter FL: acordo de US$ 3.250 em 18/04/2026, pago em cash na retirada em 02/05/2026 (SMS). Pago com o dinheiro do BR guardado no caixa do GZ28US (planilha Cash Celsinho, «C7 burnt», lá 3.300). Márcio 10/12/2026: «3250».'
where id = 'c7b0e7d1-0000-4c7a-9e10-1012c7c7c7c7' and amount_usd = 3300;
commit;
