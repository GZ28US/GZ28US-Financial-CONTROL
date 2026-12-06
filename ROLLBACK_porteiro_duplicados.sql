-- ROLLBACK do porteiro anti-duplicado: tira os triggers e as funções; mantém dup_overrides e dup_guard_log (histórico).
do $$
declare t text;
begin
  foreach t in array array['invoice_expenses','staff_expenses','fixed_cost_expenses','inputs','inventory','assets','assets_expenses','invoice_incomes'] loop
    execute format('drop trigger if exists trg_porteiro on public.%I', t);
  end loop;
end $$;
drop function if exists public.trg_porteiro_fn();
drop function if exists public.dup_exp_new(text, jsonb);
drop function if exists public.dup_exp_lines(numeric);
drop function if exists public.dup_norm(text);
drop function if exists public.dup_suspects();
drop function if exists public.dup_numdiff(text, text);
