-- 04/12/2026 · PAID FOR = PAID TO (Márcio: «sem campos duplicados» · «ficam Paid By e Paid To em todos os lugares»).
-- O paid_to já era «de quem é a conta» (components/PaymentFields.tsx, 01/ago/2026) nos dois apps: o paid_for das 6 tabelas de
-- gasto repetia isso. Passo 1 (este, dados): quem tem paid_for sócio passa a ter paid_to = sócio. A coluna cai depois do deploy
-- (MIGRATION_drop_paid_for.sql). E a linha dos 3 créditos HPT do Chefe sai do US: mora na invoice do Equalizer (BR.542.2, LEGACY)
-- como PAID TO CHEFE (Márcio: «tem que ter lá na invoice do Equalizer … sem intermediários»); a invoice de projeto 031.1 do Heraldo,
-- que só existia para segurá-la (+ o serviço-placeholder de US$ 0), sai junto. Trilha: data_fixes paid-for-vira-paid-to-0412.
begin;
insert into data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'paid-for-vira-paid-to-0412', t, id, 'paid_to', paid_to, paid_for, 'PAID FOR ' || paid_for || ' vira PAID TO' from (
  select 'invoice_expenses' t, id::text, paid_to, paid_for from invoice_expenses where paid_for is not null
  union all select 'assets', id::text, paid_to, paid_for from assets where paid_for is not null
  union all select 'assets_expenses', id::text, paid_to, paid_for from assets_expenses where paid_for is not null
  union all select 'inputs', id::text, paid_to, paid_for from inputs where paid_for is not null
  union all select 'inventory', id::text, paid_to, paid_for from inventory where paid_for is not null
  union all select 'fixed_cost_expenses', id::text, paid_to, paid_for from fixed_cost_expenses where paid_for is not null) x;
update invoice_expenses set paid_to = paid_for where paid_for is not null;
update assets set paid_to = paid_for where paid_for is not null;
update assets_expenses set paid_to = paid_for where paid_for is not null;
update inputs set paid_to = paid_for where paid_for is not null;
update inventory set paid_to = paid_for where paid_for is not null;
update fixed_cost_expenses set paid_to = paid_for where paid_for is not null;
-- a linha HPT do Equalizer e a invoice 031.1 saem do US (linha inteira guardada na trilha)
insert into data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'paid-for-vira-paid-to-0412', 'invoice_expenses', id::text, '*row', to_jsonb(e)::text, null, 'créditos HPT do Equalizer: mudou para BR.542.2 (app BR, LEGACY)' from invoice_expenses e where id = '14dfb6c1-429b-4d73-9a18-1cc96a76e837';
insert into data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'paid-for-vira-paid-to-0412', 'invoice_services', id::text, '*row', to_jsonb(s)::text, null, 'placeholder da 031.1' from invoice_services s where invoice_id = 'f0459950-527f-4054-a459-6812427348de';
insert into data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'paid-for-vira-paid-to-0412', 'invoices', id::text, '*row', to_jsonb(i)::text, null, 'invoice 031.1 (intermediária) removida' from invoices i where id = 'f0459950-527f-4054-a459-6812427348de';
delete from invoice_expenses where id = '14dfb6c1-429b-4d73-9a18-1cc96a76e837';
delete from invoice_services where invoice_id = 'f0459950-527f-4054-a459-6812427348de';
delete from invoices where id = 'f0459950-527f-4054-a459-6812427348de' and not exists (select 1 from invoice_expenses where invoice_id = 'f0459950-527f-4054-a459-6812427348de') and not exists (select 1 from invoice_items where invoice_id = 'f0459950-527f-4054-a459-6812427348de') and not exists (select 1 from invoice_incomes where invoice_id = 'f0459950-527f-4054-a459-6812427348de');
commit;
