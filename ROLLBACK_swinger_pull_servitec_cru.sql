-- Desfaz MIGRATION_swinger_pull_servitec_cru.sql: a puxada volta aos valores que o scan gravou em 02/12/2026.
begin;
update dyno_pulls set whp = 524.07, wnm = 67.84, bhp = 707.18, bnm = 91.54
 where id = '781b80f7-5d55-47f7-bc36-b59f84f9152f';
commit;
