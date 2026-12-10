-- BANCO BR · part-out PO.002.1 (Charger ScatPack 2020, «Presidiário»): a compra de US$ 3.000 foi paga com o dinheiro do BR guardado no US
-- (planilha Cash Celsinho, «ScatPack Presidiário»). WhatsApp (backup do iPhone): oferta de 3.000 em cash em 01/04/2026, aceita em
-- 24/04 («I told him ur offer 3000 he said ok»), pagamento combinado em 26/04. Márcio 10/12/2026: «sim, lance as duas».
-- Linha b1a17250 ganha amount_usd 3000, pagador GZ28US e data 26/04/2026. A outra ponta (a sobra do carro no estoque do US) é
-- MIGRATION_US_scatpack_presidiario_sobra_estoque_1012.sql. Volta: ROLLBACK_BR_scatpack_presidiario_compra_celsinho_1012.sql.
begin;
insert into public.data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'scatpack-presidiario-1012', 'invoice_expenses', id::text, 'amount_usd|paid_from|paid_from_account|payment_method|payment_date',
       coalesce(amount_usd::text,'')||'|'||coalesce(paid_from,'')||'|'||coalesce(paid_from_account,'')||'|'||coalesce(payment_method,'')||'|'||coalesce(payment_date::text,''),
       '3000|GZ28US|GZ28US|CASH|2026-04-26', 'PO.002.1 ScatPack Presidiário: compra paga com o dinheiro do Celsinho (Márcio 10/12/2026)'
from public.invoice_expenses where id = 'b1a17250-07ab-4d8c-8713-5155ef0e6cf2' and amount_usd is null;
update public.invoice_expenses set amount_usd = 3000, paid_from = 'GZ28US', paid_from_account = 'GZ28US', payment_method = 'CASH', payment_date = '2026-04-26',
  item = 'Charger ScatPack 2020 Purchase — «Presidiário», 28 mil milhas, sem chave e sem título; US$ 3.000 em cash pagos com o dinheiro do BR guardado no US (Cash Celsinho). Acordo 24/04/2026, pagamento 26/04. O que sobrou do carro ficou com o GZ28US como estoque (US$ 3.000).'
where id = 'b1a17250-07ab-4d8c-8713-5155ef0e6cf2' and amount_usd is null;
commit;
