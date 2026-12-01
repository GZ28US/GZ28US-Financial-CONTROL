-- VOLTA de MIGRATION_tres_livros_pre.sql (apaga com qual livro do Brasil foi cada transferência)
begin;
alter table public.intercompany_transfers drop constraint if exists intercompany_transfers_br_book_check;
alter table public.intercompany_transfers drop column if exists br_book;
commit;
