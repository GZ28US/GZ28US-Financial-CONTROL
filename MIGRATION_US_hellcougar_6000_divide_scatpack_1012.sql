-- BANCO US · US.013.3 (HellCougar): o recebimento de US$ 6.000 «CASH» de 27/04/2026 vira dois (Márcio 10/12/2026: «divida, 3k cash,
-- 3k com o ScatPack PO.XXX»). Entraram US$ 3.000 em cash; os outros US$ 3.000 o cliente pagou direto ao vendedor do Charger ScatPack 2020
-- «Presidiário», a part-out PO.002.1 do BR. O total da invoice não muda. Volta: ROLLBACK_US_hellcougar_6000_divide_scatpack_1012.sql.
begin;
insert into public.data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'hellcougar-6000-scatpack-1012', 'invoice_incomes', id::text, 'amount|description', amount||'|'||coalesce(description,''), '3000|Invoice Due — US$ 3.000 em cash',
       'US.013.3: 6.000 de 27/04 = 3.000 cash + 3.000 ScatPack PO.002.1 (Márcio 10/12/2026)'
from public.invoice_incomes where id = 'c2d0cbf7-d564-4aa4-9bfa-b95fb94af1a3' and amount = 6000;
update public.invoice_incomes set amount = 3000, description = 'Invoice Due — US$ 3.000 em cash (dos 6.000 de 27/04; os outros 3.000 foram o ScatPack PO.002.1)'
where id = 'c2d0cbf7-d564-4aa4-9bfa-b95fb94af1a3' and amount = 6000;
insert into public.invoice_incomes (id, invoice_id, amount, payment_date, paid_at, source, paid_to, description)
select '5ca7a2c0-6000-4c0b-9a1c-1012c0c0c0c0', 'de55a6c5-bf8e-4bdd-b600-b41bc4aa9b95', 3000, '2026-04-27', '2026-04-27T00:00:00+00', 'TRADE', 'GZ28US',
       'Invoice Due — US$ 3.000 pagos pelo cliente direto ao vendedor do Charger ScatPack 2020 (part-out PO.002.1), em vez de cash (dos 6.000 de 27/04)'
where exists (select 1 from public.invoice_incomes where id = 'c2d0cbf7-d564-4aa4-9bfa-b95fb94af1a3' and amount = 3000)
  and not exists (select 1 from public.invoice_incomes where id = '5ca7a2c0-6000-4c0b-9a1c-1012c0c0c0c0');
insert into public.data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
values ('hellcougar-6000-scatpack-1012', 'invoice_incomes', '5ca7a2c0-6000-4c0b-9a1c-1012c0c0c0c0', '*ROW_CREATED*', null, '3000 TRADE', 'US.013.3: 3.000 do ScatPack PO.002.1');
do $$ begin
  if (select sum(amount) from public.invoice_incomes where id in ('c2d0cbf7-d564-4aa4-9bfa-b95fb94af1a3','5ca7a2c0-6000-4c0b-9a1c-1012c0c0c0c0')) <> 6000 then raise exception 'soma não fecha 6000'; end if;
end $$;
commit;
