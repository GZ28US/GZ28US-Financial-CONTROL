-- TRÊS LIVROS, passo 0 (só ACRESCENTA; roda ANTES do deploy): a transferência BR↔US passa a dizer com qual livro do Brasil foi.
-- Márcio 30/11/2026 (sessão US): «GZ28LEGACY · GZ28US · GZ28BR» · «US cruza o flow com LEGACY e BR». Tudo o que existe é LEGACY.
begin;
alter table public.intercompany_transfers add column if not exists br_book text not null default 'GZ28LEGACY';
alter table public.intercompany_transfers drop constraint if exists intercompany_transfers_br_book_check;
alter table public.intercompany_transfers add constraint intercompany_transfers_br_book_check check (br_book in ('GZ28LEGACY', 'GZ28BR'));
commit;
