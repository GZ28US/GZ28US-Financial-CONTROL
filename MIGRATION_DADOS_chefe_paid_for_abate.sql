-- CHEFE: as 2 compras abatidas do crédito dele passam a PAID FOR CHEFE (Márcio 04/12/2026: «sim, marque as duas como PAID FOR CHEFE»).
-- Antes: invoices de projeto do cliente Heraldo (031.1 créditos HP Tuners 149,97 · 031.3 Amazon relógios 254,54 + mala 83,07) com uma
-- RENDA "paga com o crédito do Heraldo na LLC". Com PAID FOR a conta é pessoal dele e vira DÉBITO na conta-corrente; a renda
-- fictícia (não entrou dinheiro) e o item de venda da 031.1 sairiam como receita sem custo — saem, com a linha inteira na trilha.
-- Trilha: data_fixes check_key chefe-paid-for-0412. ROLLBACK: ROLLBACK_DADOS_chefe_paid_for_abate.sql
begin;
insert into data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'chefe-paid-for-0412', 'invoice_expenses', id::text, 'paid_for', null, 'CHEFE', 'Chefe: compra abatida do crédito dele vira PAID FOR CHEFE'
from invoice_expenses where id in ('14dfb6c1-429b-4d73-9a18-1cc96a76e837','a1a725f1-f5fd-4320-a768-b71df804c2d8','f2c473d1-26d8-4367-abde-7ebe05301b9e');
update invoice_expenses set paid_for = 'CHEFE'
where id in ('14dfb6c1-429b-4d73-9a18-1cc96a76e837','a1a725f1-f5fd-4320-a768-b71df804c2d8','f2c473d1-26d8-4367-abde-7ebe05301b9e');
insert into data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'chefe-paid-for-0412', 'invoice_incomes', id::text, '(linha apagada)', to_jsonb(t)::text, null, 'Chefe: renda «paga com o crédito dele» sai (agora é PAID FOR CHEFE = débito na conta-corrente)'
from invoice_incomes t where id in ('a7186e1a-4d37-4fe7-ac0e-1f373ef16d20','b30a2fe9-834f-4780-88a2-02c1301f38cc');
delete from invoice_incomes where id in ('a7186e1a-4d37-4fe7-ac0e-1f373ef16d20','b30a2fe9-834f-4780-88a2-02c1301f38cc');
insert into data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'chefe-paid-for-0412', 'invoice_items', id::text, '(linha apagada)', to_jsonb(t)::text, null, 'Chefe: item de venda da 031.1 sai (a compra é PAID FOR CHEFE, não venda)'
from invoice_items t where id = 'a2787f6e-aeb0-4c46-8055-a8adb371a760';
delete from invoice_items where id = 'a2787f6e-aeb0-4c46-8055-a8adb371a760';
commit;
