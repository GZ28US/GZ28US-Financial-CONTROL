-- VOLTA de MIGRATION_staff_docs_private_2.sql
alter table seasons add column if not exists i94_pdf_url text;
