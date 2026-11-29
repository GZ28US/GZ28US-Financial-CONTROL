-- VOLTA de MIGRATION_marketplace_phase1.sql (apaga anúncios e canais; as fotos no bucket listing-photos ficam — apague à mão se quiser)
delete from app_settings where key like 'market.channel.%';
drop policy if exists listing_photos_upload on storage.objects;
drop policy if exists listing_photos_read on storage.objects;
drop table if exists listing_channels;
drop table if exists inventory_listings;
alter table inventory drop column if exists for_sale_qty, drop column if exists for_sale;
