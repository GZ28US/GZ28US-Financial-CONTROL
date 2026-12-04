-- REMUNERAÇÃO DO CHEFE (Heraldo Bueno, sócio) — Márcio 03/12/2026: «todo dia 15 ele tem que receber USD 2k, ponha isso como
-- remuneração dele no staff, e quando ele não recebe, automaticamente vai pra conta corrente dele como crédito».
-- Season US.003 do Heraldo: MONTHLY · US$ 2.000 · dia 15, desde 15/10/2026 (a ordem do Beto já valia em 08/10/2026:
-- «preciso te mandar USD 2k daqui hj… esta foi a ordem»; 19/10: «Pagamento pra vc do US Boss · O 1º» — nunca pago).
-- O cron (lib/staffPayroll.server.ts) cria a linha de cada dia 15 daqui pra frente; as de 15/10 e 15/11 já passaram e nascem aqui,
-- em aberto. Linha vencida sem payment_date = CRÉDITO na conta-corrente dele (lib/financials partnerAccount).
-- ROLLBACK: ROLLBACK_DADOS_remuneracao_chefe.sql
begin;
insert into seasons (id, season_code, staff_id, date_entry, date_conclusion, pay_type, pay_rate, pay_currency, pay_day)
values ('c4e1f2a0-1503-4d2c-9a15-0c15c4ef2000', 'US.003', '1239f0ec-3864-4db4-b78d-645d6fdb5b82', '2026-10-15', null, 'MONTHLY', 2000, 'USD', 15);
insert into staff_expenses (season_id, type, amount, expense_date, payment_date, description, origin, paid_to)
values
 ('c4e1f2a0-1503-4d2c-9a15-0c15c4ef2000', 'MONTHLY', 2000, '2026-10-15', null, 'Mensal 10/2026 — remuneração do sócio (Chefe), US$ 2.000 todo dia 15 (ordem do Beto; Márcio 03/12/2026). EM ABERTO: não recebida = crédito na conta-corrente dele.', 'GZ28US', 'GZ28US'),
 ('c4e1f2a0-1503-4d2c-9a15-0c15c4ef2000', 'MONTHLY', 2000, '2026-11-15', null, 'Mensal 11/2026 — remuneração do sócio (Chefe), US$ 2.000 todo dia 15 (ordem do Beto; Márcio 03/12/2026). EM ABERTO: não recebida = crédito na conta-corrente dele.', 'GZ28US', 'GZ28US');
insert into data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
values ('remuneracao-chefe-0312', 'seasons', 'c4e1f2a0-1503-4d2c-9a15-0c15c4ef2000', '(season nova)', null, 'US.003 MONTHLY 2000 USD dia 15 desde 2026-10-15', 'Chefe: remuneração US$ 2k todo dia 15 (Márcio 03/12/2026) + linhas em aberto 15/10 e 15/11');
commit;
