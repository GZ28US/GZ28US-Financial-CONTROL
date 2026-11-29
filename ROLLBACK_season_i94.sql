-- VOLTA de MIGRATION_season_i94.sql (apaga os dados de I-94 das seasons — confira antes se há backfill a guardar)
alter table seasons drop constraint if exists seasons_i94_ds_check;
alter table seasons drop column if exists i94_number, drop column if exists i94_class, drop column if exists i94_admit_until, drop column if exists i94_duration_of_status, drop column if exists i94_checked_at, drop column if exists i94_pdf_url;
