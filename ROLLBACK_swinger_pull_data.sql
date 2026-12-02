-- Desfaz MIGRATION_swinger_pull_data.sql: a puxada volta a ficar sem data.
begin;
update dyno_pulls set pull_date = null where id = '781b80f7-5d55-47f7-bc36-b59f84f9152f';
commit;
