-- APPLE US$ 14,99 em dobro (Márcio 05/12/2026, «sim, pode fazer», revisão 1/9 dos duplicados suspeitos).
-- Conferido no banco: março tem UMA cobrança (16/03, ligada à linha do robô 703291b6) — a linha de 15/03 (cd305d3f) é a mesma
-- cobrança, só com o recibo: o recibo passa para a linha ligada ao banco e a 15/03 sai. Junho tem duas cobranças (Meta 08/06 e
-- Apple 18/06), ambas ligadas; a linha do robô de 16/06 (5044958f), sem banco e sem recibo, sai. Maio fica (duas cobranças reais).
-- Linha inteira guardada em data_fixes antes (trilha apple-dup-0512).
do $$
declare a uuid; b uuid; c uuid; n int;
begin
  select id into a from public.fixed_cost_expenses where id::text like '703291b6%' and amount = 14.99;
  select id into b from public.fixed_cost_expenses where id::text like 'cd305d3f%' and amount = 14.99;
  select id into c from public.fixed_cost_expenses where id::text like '5044958f%' and amount = 14.99;
  if a is null or b is null or c is null then raise exception 'linha não encontrada (a=%, b=%, c=%)', a, b, c; end if;
  if exists (select 1 from public.bank_transactions where matched_id in (b::text, c::text)) then raise exception 'linha a sair está ligada ao banco'; end if;

  insert into public.data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
  select 'apple-dup-0512', 'fixed_cost_expenses', a::text, 'receipt_url', receipt_url, (select receipt_url from public.fixed_cost_expenses where id = b),
         'Apple 16/03/2026: recibo vem da linha 15/03 (mesma cobrança)' from public.fixed_cost_expenses where id = a;
  update public.fixed_cost_expenses set receipt_url = (select receipt_url from public.fixed_cost_expenses where id = b) where id = a;

  insert into public.data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
  select 'apple-dup-0512', 'fixed_cost_expenses', id::text, '*row', to_jsonb(f)::text, null,
         case when id = b then 'Apple 15/03/2026 em dobro (mesma cobrança do banco 16/03)' else 'Apple 16/06/2026 em dobro (robô, sem banco e sem recibo)' end
    from public.fixed_cost_expenses f where id in (b, c);
  delete from public.fixed_cost_expenses where id in (b, c);
  get diagnostics n = row_count;
  if n <> 2 then raise exception 'apagou % linhas, esperava 2', n; end if;
end $$;
