-- BANCO BR · WorkTruck WV.014.1: a compra da Mirna (US$ 2.200 em cash, 01/02/2026) foi paga pelo próprio BR, não pelo GZ28US
-- (Márcio, 10/12/2026: «quem pagou o carro na época foi o BR, os 2200, não foi o US não»). Pagador GZ28US → GZ28LEGACY (o livro é o LEGACY).
-- Efeito: sai da conta corrente BR↔US (era BR_OWES 2.200) → saldo BR deve ao US 104.701,82 → 102.501,82. Nenhuma linha da Regions casada.
-- Volta: ROLLBACK_BR_worktruck_compra_paga_pelo_br_1012.sql.
begin;
insert into public.data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'worktruck-compra-br-1012', 'invoice_expenses', id::text, 'paid_from+item', jsonb_build_object('paid_from', paid_from, 'item', item)::text, 'GZ28LEGACY',
       'WV.014.1 compra da Mirna US$ 2.200: paga pelo BR, não pelo US (Márcio 10/12/2026)'
from public.invoice_expenses where id = '00070718-2ca4-4e8c-876b-1743dce1dc07' and paid_from = 'GZ28US';
update public.invoice_expenses
   set paid_from = 'GZ28LEGACY',
       item = replace(item, 'Compra do GZ28BR, PAID FROM GZ28US.', 'Compra do GZ28BR, paga pelo próprio BR (Márcio 10/12/2026: «quem pagou o carro na época foi o BR»).')
 where id = '00070718-2ca4-4e8c-876b-1743dce1dc07' and paid_from = 'GZ28US';
commit;
