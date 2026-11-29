-- VOLTA de MIGRATION_marketplace_phase2.sql
delete from app_settings where key = 'market.fb.daily';
alter table listing_channels drop column if exists todo, drop column if exists test, drop column if exists posted_by;
