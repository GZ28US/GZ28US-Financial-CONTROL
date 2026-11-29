-- VOLTA de MIGRATION_season_i94s.sql: devolve as colunas i94_* à season com o I-94 VIGENTE (o de emissão mais recente) de cada uma.
-- Os I-94 anteriores da mesma season (ex.: o B1/B2 do Márcio) NÃO cabem no modelo antigo — exporte season_i94s antes de rodar.
alter table seasons add column if not exists i94_number text, add column if not exists i94_class text, add column if not exists i94_admit_until date,
  add column if not exists i94_duration_of_status boolean not null default false, add column if not exists i94_checked_at timestamptz, add column if not exists i94_pdf_path text;
update seasons s set i94_number = x.i94_number, i94_class = x.i94_class, i94_admit_until = x.admit_until, i94_duration_of_status = x.duration_of_status,
  i94_checked_at = x.checked_at, i94_pdf_path = x.pdf_path
  from (select distinct on (season_id) * from season_i94s order by season_id, issued_on desc nulls last, created_at desc) x where x.season_id = s.id;
drop table if exists season_i94s;
