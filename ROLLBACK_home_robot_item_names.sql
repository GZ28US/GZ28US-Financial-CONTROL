-- VOLTA de MIGRATION_home_robot_item_names.sql (os eventos NEEDS_ITEM_NAMES saem; nenhum dado de dinheiro mora neles)
delete from home_robot_events where kind = 'NEEDS_ITEM_NAMES';
alter table home_robot_events drop constraint if exists home_robot_events_kind_check;
alter table home_robot_events add constraint home_robot_events_kind_check check (kind in ('LUMA_STATEMENT','ZEGO_RECEIPT','DUKE_STATEMENT','HOME_PURCHASE','BANK_LINK'));
