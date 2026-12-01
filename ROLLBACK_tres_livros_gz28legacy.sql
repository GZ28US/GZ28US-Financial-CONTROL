-- VOLTA de MIGRATION_tres_livros_gz28legacy.sql: «GZ28LEGACY» volta a se chamar «GZ28BR».
-- ⚠ Só vale enquanto NÃO existir linha de verdade do livro BR novo com «GZ28BR»: depois disso as duas se misturam e não há como separar.
-- Volte também o código (commit anterior ao dos três livros), senão o app procura um nome que não existe mais.
begin;
set local session_replication_role = replica;
do $$
declare r record;
begin
  for r in select * from (values
    ('assets','paid_from'), ('assets','source'), ('assets','paid_to'),
    ('assets_expenses','paid_from'), ('assets_expenses','source'), ('assets_expenses','paid_to'),
    ('fixed_cost_expenses','paid_from'), ('fixed_cost_expenses','source'), ('fixed_cost_expenses','paid_to'),
    ('inputs','paid_from'), ('inputs','source'), ('inputs','paid_to'),
    ('inventory','paid_from'), ('inventory','source'), ('inventory','paid_to'),
    ('invoice_expenses','paid_from'), ('invoice_expenses','source'), ('invoice_expenses','paid_to'),
    ('invoice_incomes','paid_to'), ('invoice_installments','paid_to'), ('invoices','origin'),
    ('staff_expenses','paid_from'), ('staff_expenses','source'), ('staff_expenses','paid_to'), ('staff_expenses','origin')
  ) v(t, c) loop
    execute format('update public.%I set %I = ''GZ28BR'' where %I = ''GZ28LEGACY''', r.t, r.c, r.c);
  end loop;
end $$;
set local session_replication_role = origin;
alter table public.invoice_installments drop constraint if exists invoice_installments_paid_to_check;
alter table public.invoice_installments add constraint invoice_installments_paid_to_check check (paid_to in ('GZ28US', 'GZ28BR'));
commit;
