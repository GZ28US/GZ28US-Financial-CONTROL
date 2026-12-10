-- BANCO US · a ponta do US da venda do kit supercharger OEM Demon 170 ao BR (HellPanther BR.532.1) por US$ 7.000, pago com o dinheiro do BR
-- guardado no US (planilha Cash Celsinho) — Márcio, 10/12/2026: «foi um supercharger de Demon170 completo, com tudo, até bicos».
-- Saem do estoque as três peças de 25/03 (doadas): supercharger sem tampa (101abde4, já em 0), bicos (bb51bdf9, já em 0) e fuel rails
-- (fe619350, 1 → 0). Uma venda (inventory_sales INCOME) de US$ 7.000 no supercharger, data 10/04/2026. A compra do BR é
-- MIGRATION_BR_hellpanther_kit_d170_do_estoque_us_1012.sql. Volta: ROLLBACK_US_hellpanther_kit_d170_venda_estoque_1012.sql.
begin;
insert into public.data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'hellpanther-kit-d170-1012', 'inventory', id::text, 'quantity', quantity::text, '0', 'fuel rails OEM Demon 170 vendidos ao BR no kit da HellPanther (Márcio 10/12/2026)'
from public.inventory where id::text like 'fe619350%' and quantity = 1;
update public.inventory set quantity = 0 where id::text like 'fe619350%' and quantity = 1;
insert into public.inventory_sales (inventory_id, kind, amount, entry_date, description, payment_reference)
select id, 'INCOME', 7000, '2026-04-10',
       'VENDA ao GZ28BR do kit supercharger OEM Demon 170 COMPLETO (supercharger 3.0L sem tampa + fuel rails fe619350 + bicos injetores bb51bdf9) para a HellPanther (BR.532.1) — US$ 7.000 pagos com o dinheiro do BR guardado no US (planilha Cash Celsinho, «kit D170»). Márcio 10/12/2026.',
       'celsinho:BR.532.1:d1700c17-4b2a-4e70-9c8a-0532d1701012'
from public.inventory where id::text like '101abde4%'
  and not exists (select 1 from public.inventory_sales where payment_reference = 'celsinho:BR.532.1:d1700c17-4b2a-4e70-9c8a-0532d1701012');
do $$ begin
  if (select count(*) from public.inventory_sales where payment_reference = 'celsinho:BR.532.1:d1700c17-4b2a-4e70-9c8a-0532d1701012') <> 1 then raise exception 'venda do kit não gravou'; end if;
end $$;
commit;
