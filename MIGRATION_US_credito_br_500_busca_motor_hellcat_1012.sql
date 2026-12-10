-- Credito do BR: US$ 500 cash de 04/03/2026 (GZ28BR pagou a busca do motor de HellCat; carregado no C6 Global e sacado no US).
-- Marcio 10/12/2026: «yes, move the 500 to BR credit» (via sessao US) e, nesta sessao, «eu autorizo».
-- A renda 500 CASH da US.017.1 (cdf733ef) ja foi apagada pela sessao US (check_key darkangel-500-vira-credito-br-1012).
insert into intercompany_transfers (id, code, direction, via, sent_on, sent_amount, sent_currency, arrived_on, arrived_amount, arrived_currency, description, status, fx_diff_usd, needs_review, br_book)
values ('500b4e11-0304-4c7a-9e10-1012ca70c500', 'TR-2026-03-04-500b4e11', 'BR_TO_US', 'CASH', '2026-03-04', 500, 'USD', '2026-03-04', 500, 'USD',
 'Saque com cartão C6 Global do GZ28BR — US$ 500 cash: o GZ28BR pagou a busca do motor de HellCat (Geórgia) e o dinheiro ficou no caixa do GZ28US → abate a dívida. Prova: $ Control 04/03/2026 («USD 500 Cash – GZ28BR pagando pela busca do motor de HellCat»). Carga de origem provável: C6 Global 03/03/2026 R$ 27.752,24. Antes estava como renda CASH da US.017.1 (removida). Márcio 10/12/2026.',
 'ARRIVED', 0, false, 'GZ28LEGACY');
insert into data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
values ('credito-br-500-busca-motor-1012', 'intercompany_transfers', '500b4e11-0304-4c7a-9e10-1012ca70c500', '*', null, 'BR_TO_US CASH 500 USD 2026-03-04', 'Crédito do BR US$ 500 (busca do motor HellCat, saque Global 04/03/2026) — Márcio 10/12/2026');
