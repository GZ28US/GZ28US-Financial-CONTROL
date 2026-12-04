-- Desfaz MIGRATION_DADOS_remuneracao_chefe.sql (só se nenhuma linha da season tiver sido paga).
begin;
delete from staff_expenses where season_id = 'c4e1f2a0-1503-4d2c-9a15-0c15c4ef2000' and payment_date is null;
delete from seasons where id = 'c4e1f2a0-1503-4d2c-9a15-0c15c4ef2000';
delete from data_fixes where check_key = 'remuneracao-chefe-0312';
commit;
