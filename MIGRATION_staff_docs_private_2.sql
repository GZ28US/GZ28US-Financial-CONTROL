-- I-94 privado, passo 2 (28/11/2026): o único PDF (Christina, season 43603fe6) já está no bucket privado staff-docs e a season aponta para ele
-- por i94_pdf_path; a cópia pública saiu do expense-receipts. A coluna da URL pública sai — URL de documento pessoal não se guarda.
do $$ begin if exists (select 1 from seasons where i94_pdf_url is not null) then raise exception 'ainda há i94_pdf_url preenchida — mova antes'; end if; end $$;
alter table seasons drop column if exists i94_pdf_url;
