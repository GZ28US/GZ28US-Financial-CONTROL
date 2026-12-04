-- Descrição dos 2 Zelles do Chefe (23/07/2026) sem o «received for Heraldo Bueno, held as CREDIT»: o extrato agora monta
-- «INCOME - <descrição> — Paid For Chefe - held as CREDIT» (Márcio 04/12/2026). Trilha: data_fixes chefe-zelle-desc-0412.
begin;
insert into data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'chefe-zelle-desc-0412', 'financing_events', id::text, 'description', description,
  case id when 'bbf28e4a-4344-4004-b1bd-0b5154a4a5df' then 'Zelle from ADVANCED TRANSPORTS INC (conf 5711329685)' else 'Zelle from ADVANCED TRANSPORTS INC (conf 5710110011) — test transfer' end,
  'Chefe: descrição do Zelle no formato do extrato'
from financing_events where id in ('bbf28e4a-4344-4004-b1bd-0b5154a4a5df','492d35d5-14c8-4d64-9f80-cd9beaa99d64');
update financing_events set description = 'Zelle from ADVANCED TRANSPORTS INC (conf 5711329685)' where id = 'bbf28e4a-4344-4004-b1bd-0b5154a4a5df';
update financing_events set description = 'Zelle from ADVANCED TRANSPORTS INC (conf 5710110011) — test transfer' where id = '492d35d5-14c8-4d64-9f80-cd9beaa99d64';
commit;
