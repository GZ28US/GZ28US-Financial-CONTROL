-- TRÊS LIVROS — GZ28LEGACY · GZ28US · GZ28BR (Márcio 30/11/2026, pela sessão US): «mude toda a movimentação de BR pra LEGACY com o US,
-- pra não confundir quando vierem as do BR. Todas as expenses e incomes entre US e BR agora são entre US e LEGACY. All Around no app».
-- O livro BR novo está vazio (0 linhas em 30/11), então TODO «GZ28BR» gravado até hoje é do livro antigo: vira «GZ28LEGACY».
-- Só troca o NOME do pagador / recebedor: nenhum valor, nenhuma data. Os gatilhos ficam desligados durante a troca para a
-- «última atividade» das linhas não mudar e nenhum robô reagir a uma edição que não é edição.
-- Colunas (as que guardavam o nome exato, medidas em 30/11): paid_from e source das despesas, paid_to das rendas, origin da invoice.
begin;
alter table public.invoice_installments drop constraint if exists invoice_installments_paid_to_check;
set local session_replication_role = replica;
do $$
declare r record; n bigint;
begin
  for r in select * from (values
    ('assets','paid_from'), ('assets','source'),
    ('assets_expenses','paid_from'), ('assets_expenses','source'), ('assets_expenses','paid_to'),
    ('fixed_cost_expenses','paid_from'), ('fixed_cost_expenses','source'), ('fixed_cost_expenses','paid_to'),
    ('inputs','paid_from'), ('inputs','source'), ('inputs','paid_to'),
    ('inventory','paid_from'), ('inventory','source'), ('inventory','paid_to'),
    ('invoice_expenses','paid_from'), ('invoice_expenses','source'), ('invoice_expenses','paid_to'),
    ('invoice_incomes','paid_to'),
    ('invoice_installments','paid_to'),
    ('invoices','origin'),
    ('staff_expenses','paid_from'), ('staff_expenses','source'), ('staff_expenses','paid_to'), ('staff_expenses','origin'),
    ('assets','paid_to')
  ) v(t, c) loop
    execute format('update public.%I set %I = ''GZ28LEGACY'' where upper(btrim(%I)) = ''GZ28BR''', r.t, r.c, r.c);
    get diagnostics n = row_count;
    raise notice '% . % : % linha(s)', r.t, r.c, n;
  end loop;
end $$;
set local session_replication_role = origin;
alter table public.invoice_installments add constraint invoice_installments_paid_to_check check (paid_to in ('GZ28US', 'GZ28LEGACY', 'GZ28BR'));
commit;
