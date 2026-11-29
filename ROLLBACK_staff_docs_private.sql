-- VOLTA de MIGRATION_staff_docs_private.sql (antes, devolva o arquivo ao expense-receipts e o i94_pdf_url — ver _2)
drop policy if exists staff_docs_upload on storage.objects;
alter table seasons drop column if exists i94_pdf_path;
-- o bucket staff-docs fica (apagar bucket com arquivo apaga o arquivo)
