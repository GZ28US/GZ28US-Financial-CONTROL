-- PORTEIRO ANTI-DUPLICADO (Márcio 05/12/2026: «never write anything to it before checking if it's already there … we won't
-- ever have any expense or income registred twice … No robot, no autobook feature, no nothing can write before checking it»).
--
-- The check lives in the DATABASE, so EVERY writer passes through it: the screens, Bank Link, AutoBook, duty watch, Zelle,
-- Stripe, the BR mirror, my own scripts. A BEFORE INSERT trigger on every money table looks for a line that is already there
-- and refuses the insert with «DUPLICADO …» + a JSON with the line(s) it found.
--
-- WHAT COUNTS AS «ALREADY THERE» (expenses — any of the 7 expense tables against any other):
--   same value (±1 cent) and NOT proven different (two different bank lines, or two different order numbers), and
--   (a) SAME container (same invoice / season / fixed-cost supplier / asset / table) with the same text — or the same supplier/order
--       when one is PAID and the other PLANNED (or one has no text): two different receipts/passengers/parts of one order pass —
--       and the dates fit: both dated ≤3 days apart · or one is PAID and the other is the PLANNED line (≤10 days or undated)
--       — the Pablo case: the robot booked the payment as a new line while the planned one stayed open — · or both undated;
--   (b) ANOTHER container with the same order number AND the same text, or the same supplier AND the same text ≤3 days,
--       booked more than 2 minutes ago (a split of one purchase across several cars is saved in one go and stays allowed).
-- Incomes (invoice_incomes): same invoice, same value, not proven different, and dated ≤3 days apart · or PAID vs PLANNED ·
-- or the same milestone label.
-- Cancelled / donated / quote lines are never a match. purchase_group counts as a bank reference only when it IS a bank line
-- (Bank Link); otherwise it is just the scan group of one receipt, and a receipt scanned twice must still be caught.
--
-- OVERRIDE: only a PERSON (logged-in user, role «authenticated») can say «it is a different charge»: the screen shows the
-- match, and on yes inserts a dup_overrides row for that fingerprint; the trigger consumes it (≤15 min, once) and logs it.
-- Robots run with the service role and can never override: they must link to the line that is already there.
-- Maintenance escape for rollbacks only: set local gz28.porteiro = 'off' (logged too).

create table if not exists public.dup_overrides (
  id          uuid primary key default gen_random_uuid(),
  table_name  text not null,
  fp          text not null,
  reason      text,
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  used_at     timestamptz,
  used_row    text
);
alter table public.dup_overrides enable row level security;
drop policy if exists dup_overrides_person on public.dup_overrides;
create policy dup_overrides_person on public.dup_overrides for all to authenticated using (true) with check (true);
grant select, insert, update on public.dup_overrides to authenticated;
grant select on public.dup_overrides to anon;

create table if not exists public.dup_guard_log (
  id          bigserial primary key,
  at          timestamptz not null default now(),
  kind        text not null,            -- OVERRIDE | ESCAPE
  table_name  text not null,
  row_id      text,
  fp          text,
  matches     jsonb,
  who         text
);
alter table public.dup_guard_log enable row level security;
drop policy if exists dup_guard_log_read on public.dup_guard_log;
create policy dup_guard_log_read on public.dup_guard_log for select to authenticated using (true);
grant select on public.dup_guard_log to authenticated;

create or replace function public.dup_norm(t text) returns text language sql immutable as
$$ select lower(regexp_replace(coalesce(t, ''), '[^a-zA-Z0-9]', '', 'g')) $$;

-- every live EXPENSE line of the 7 tables, in one shape, only those with this value (the filter keeps it fast)
-- dois textos com números longos (recibo, conf do Zelle, PIX, pedido) e nenhum em comum = duas cobranças diferentes
create or replace function public.dup_numdiff(a text, b text) returns boolean language sql immutable as $$
  with x as (select array(select distinct m[1] from regexp_matches(replace(coalesce(a, ''), '-', ''), '(d{6,})', 'g') m) v),
       y as (select array(select distinct m[1] from regexp_matches(replace(coalesce(b, ''), '-', ''), '(d{6,})', 'g') m) v)
  select cardinality(x.v) > 0 and cardinality(y.v) > 0 and not (x.v && y.v) from x, y
$$;

create or replace function public.dup_exp_lines(p_amt numeric)
returns table (t text, id text, amt numeric, d date, paid boolean, sup text, ord text, descr text, cont text, ref text, created_at timestamptz, label text)
language sql stable as $$
  select 'invoice_expenses', x.id::text, round((coalesce(x.price,0)*coalesce(x.quantity,1)+coalesce(x.tax,0)+coalesce(x.extra,0))::numeric, 2),
         coalesce(x.payment_date, x.expense_date)::date, x.payment_date is not null, public.dup_norm(x.supplier), public.dup_norm(x.order_number),
         public.dup_norm(x.item), 'inv:' || x.invoice_id, coalesce(x.payment_reference, (select b.id::text from public.bank_transactions b where b.id = x.purchase_group)), x.created_at,
         coalesce(i.invoice_code, '?') || ' · ' || left(coalesce(x.item, ''), 80)
    from public.invoice_expenses x left join public.invoices i on i.id = x.invoice_id
   where round((coalesce(x.price,0)*coalesce(x.quantity,1)+coalesce(x.tax,0)+coalesce(x.extra,0))::numeric, 2) between coalesce(p_amt - 0.01, -1e15) and coalesce(p_amt + 0.01, 1e15)
     and x.cancel_status is null and coalesce(x.stock_source_type, '') <> 'DONATED' and coalesce(i.is_quote, false) = false
  union all
  select 'staff_expenses', x.id::text, round(x.amount::numeric, 2), coalesce(x.payment_date, x.expense_date)::date, x.payment_date is not null,
         public.dup_norm(x.supplier), public.dup_norm(x.order_number), public.dup_norm(x.description), 'season:' || coalesce(x.season_id::text, '-'),
         coalesce(x.bank_transaction_id::text, x.payment_reference), x.created_at, 'STAFF · ' || left(coalesce(x.description, ''), 80)
    from public.staff_expenses x where round(x.amount::numeric, 2) between coalesce(p_amt - 0.01, -1e15) and coalesce(p_amt + 0.01, 1e15) and x.cancel_status is null
  union all
  select 'fixed_cost_expenses', x.id::text, round(x.amount::numeric, 2), coalesce(x.payment_date, x.expense_date)::date, x.payment_date is not null,
         'sid' || coalesce(x.supplier_id::text, ''), public.dup_norm(x.order_number), public.dup_norm(x.description), 'fixed:' || coalesce(x.supplier_id::text, '-'),
         x.bank_transaction_id::text, x.created_at, 'FIXED · ' || coalesce(s.name, '?') || ' · ' || left(coalesce(x.description, ''), 60)
    from public.fixed_cost_expenses x left join public.suppliers s on s.id = x.supplier_id
   where round(x.amount::numeric, 2) between coalesce(p_amt - 0.01, -1e15) and coalesce(p_amt + 0.01, 1e15)
  union all
  select 'inputs', x.id::text, round((coalesce(x.unit_price,0)*coalesce(x.quantity,1))::numeric, 2), coalesce(x.payment_date, x.purchase_date)::date, x.payment_date is not null,
         public.dup_norm(x.supplier), public.dup_norm(x.order_number), public.dup_norm(x.description), 'inputs', null, x.created_at, 'SUPPLIES · ' || left(coalesce(x.description, ''), 80)
    from public.inputs x where round((coalesce(x.unit_price,0)*coalesce(x.quantity,1))::numeric, 2) between coalesce(p_amt - 0.01, -1e15) and coalesce(p_amt + 0.01, 1e15)
     and x.cancel_status is null and coalesce(x.source_type, '') <> 'DONATED'
  union all
  select 'inventory', x.id::text, round((coalesce(x.unit_price,0)*coalesce(x.quantity,1))::numeric, 2), coalesce(x.payment_date, x.purchase_date)::date, x.payment_date is not null,
         public.dup_norm(x.supplier), public.dup_norm(x.order_number), public.dup_norm(x.description), 'inventory', null, x.created_at, 'STOCK · ' || left(coalesce(x.description, ''), 80)
    from public.inventory x where round((coalesce(x.unit_price,0)*coalesce(x.quantity,1))::numeric, 2) between coalesce(p_amt - 0.01, -1e15) and coalesce(p_amt + 0.01, 1e15)
     and x.cancel_status is null and coalesce(x.source_type, '') <> 'DONATED'
  union all
  select 'assets', x.id::text, round((coalesce(x.unit_price,0)*coalesce(x.quantity,1))::numeric, 2), coalesce(x.payment_date, x.purchase_date)::date, x.payment_date is not null,
         public.dup_norm(x.supplier), public.dup_norm(x.order_number), public.dup_norm(x.description), 'assets', null, x.created_at, 'ASSET · ' || left(coalesce(x.description, ''), 80)
    from public.assets x where round((coalesce(x.unit_price,0)*coalesce(x.quantity,1))::numeric, 2) between coalesce(p_amt - 0.01, -1e15) and coalesce(p_amt + 0.01, 1e15) and x.cancel_status is null
  union all
  select 'assets_expenses', x.id::text, round(x.amount::numeric, 2), coalesce(x.payment_date, x.expense_date)::date, x.payment_date is not null,
         public.dup_norm(x.supplier), public.dup_norm(x.order_number), public.dup_norm(x.description), 'good:' || coalesce(x.good_id::text, '-'), null, x.created_at,
         'ASSET COST · ' || left(coalesce(x.description, ''), 80)
    from public.assets_expenses x where round(x.amount::numeric, 2) between coalesce(p_amt - 0.01, -1e15) and coalesce(p_amt + 0.01, 1e15) and x.cancel_status is null
$$;

-- the NEW row in the same shape
create or replace function public.dup_exp_new(tbl text, r jsonb)
returns table (amt numeric, d date, paid boolean, sup text, ord text, descr text, cont text, ref text)
language plpgsql stable as $$
declare v_sup text;
begin
  if tbl = 'fixed_cost_expenses' then v_sup := 'sid' || coalesce(r->>'supplier_id', ''); else v_sup := public.dup_norm(r->>'supplier'); end if;
  return query select
    round(case tbl
      when 'invoice_expenses' then coalesce((r->>'price')::numeric,0)*coalesce((r->>'quantity')::numeric,1)+coalesce((r->>'tax')::numeric,0)+coalesce((r->>'extra')::numeric,0)
      when 'inputs' then coalesce((r->>'unit_price')::numeric,0)*coalesce((r->>'quantity')::numeric,1)
      when 'inventory' then coalesce((r->>'unit_price')::numeric,0)*coalesce((r->>'quantity')::numeric,1)
      when 'assets' then coalesce((r->>'unit_price')::numeric,0)*coalesce((r->>'quantity')::numeric,1)
      else coalesce((r->>'amount')::numeric,0) end, 2),
    coalesce(r->>'payment_date', r->>'expense_date', r->>'purchase_date')::date,
    (r->>'payment_date') is not null,
    v_sup,
    public.dup_norm(r->>'order_number'),
    public.dup_norm(coalesce(r->>'item', r->>'description')),
    case tbl
      when 'invoice_expenses' then 'inv:' || (r->>'invoice_id')
      when 'staff_expenses' then 'season:' || coalesce(r->>'season_id', '-')
      when 'fixed_cost_expenses' then 'fixed:' || coalesce(r->>'supplier_id', '-')
      when 'assets_expenses' then 'good:' || coalesce(r->>'good_id', '-')
      else tbl end,
    case tbl
      when 'invoice_expenses' then coalesce(r->>'payment_reference', (select b.id::text from public.bank_transactions b where b.id::text = r->>'purchase_group'))
      when 'staff_expenses' then coalesce(r->>'bank_transaction_id', r->>'payment_reference')
      when 'fixed_cost_expenses' then r->>'bank_transaction_id'
      else null end;
end $$;

create or replace function public.trg_porteiro_fn() returns trigger language plpgsql as $$
declare
  r jsonb := to_jsonb(new);
  n record;
  m jsonb;
  v_fp text;
  v_ov uuid;
  v_role text := coalesce(current_setting('request.jwt.claims', true)::jsonb->>'role', current_user);
begin
  -- what is not money yet is not checked: a line in a QUOTE, a cancelled line, donated stock
  if tg_table_name = 'invoice_expenses' and exists (select 1 from public.invoices where id::text = r->>'invoice_id' and is_quote) then return new; end if;
  if (r ? 'cancel_status') and (r->>'cancel_status') is not null then return new; end if;
  if tg_table_name in ('inputs', 'inventory') and coalesce(r->>'source_type', '') = 'DONATED' then return new; end if;
  if tg_table_name = 'invoice_expenses' and coalesce(r->>'stock_source_type', '') = 'DONATED' then return new; end if;

  if tg_table_name = 'invoice_incomes' then
    if coalesce(new.amount, 0) = 0 then return new; end if;
    select coalesce(jsonb_agg(jsonb_build_object('table', 'invoice_incomes', 'id', x.id, 'amount', x.amount,
             'date', coalesce(x.paid_at::date, x.payment_date), 'paid', x.paid_at is not null,
             'label', coalesce(i.invoice_code, '?') || ' · ' || left(coalesce(x.description, x.date_label, ''), 80))), '[]'::jsonb)
      into m
      from public.invoice_incomes x left join public.invoices i on i.id = x.invoice_id
     where x.invoice_id = new.invoice_id and abs(x.amount - new.amount) <= 0.01 and sign(x.amount) = sign(new.amount)
       and x.created_at is distinct from now()
       and not public.dup_numdiff(x.description, new.description)
       and not (coalesce(x.payment_reference, x.attempt_id::text, x.refund_id) is not null
                and coalesce(new.payment_reference, new.attempt_id::text, new.refund_id) is not null
                and coalesce(x.payment_reference, x.attempt_id::text, x.refund_id) <> coalesce(new.payment_reference, new.attempt_id::text, new.refund_id))
       and (
         ((public.dup_norm(x.description) = public.dup_norm(new.description) or public.dup_norm(x.description) = '' or public.dup_norm(new.description) = '') and coalesce(x.paid_at::date, x.payment_date) is not null and coalesce(new.paid_at::date, new.payment_date) is not null
            and abs(coalesce(x.paid_at::date, x.payment_date) - coalesce(new.paid_at::date, new.payment_date)) <= 3)
         or ((x.paid_at is null) <> (new.paid_at is null))
         or (x.date_label is not null and x.date_label = new.date_label)
       );
    v_fp := md5('invoice_incomes|' || new.invoice_id || '|' || round(new.amount::numeric, 2));
  else
    select * into n from public.dup_exp_new(tg_table_name, r);
    if coalesce(n.amt, 0) <= 0 then return new; end if;
    select coalesce(jsonb_agg(jsonb_build_object('table', c.t, 'id', c.id, 'amount', c.amt, 'date', c.d, 'paid', c.paid, 'label', c.label)), '[]'::jsonb)
      into m
      from public.dup_exp_lines(n.amt) c
     where not (c.ref is not null and n.ref is not null and c.ref <> n.ref)        -- two different bank lines = two charges
       and not public.dup_numdiff(c.label, coalesce(r->>'item', r->>'description'))  -- two different receipt/conf numbers = two charges
       and not (c.ord <> '' and n.ord <> '' and c.ord <> n.ord)                  -- two different orders = two purchases
       and c.created_at is distinct from now()                                   -- lines saved in the same go (one cart, one split) never block each other
       and (
         ( c.cont = n.cont
           and ((c.descr <> '' and c.descr = n.descr) or ((c.paid <> n.paid or c.descr = '' or n.descr = '') and ((c.sup <> '' and c.sup = n.sup) or (c.ord <> '' and c.ord = n.ord))))
           and ( (c.d is not null and n.d is not null and abs(c.d - n.d) <= 3)
              or (c.paid <> n.paid and (c.d is null or n.d is null or abs(c.d - n.d) <= 10))
              or (c.d is null and n.d is null) ) )
         or
         ( c.cont <> n.cont and c.created_at < now() - interval '2 minutes' and c.descr <> '' and c.descr = n.descr
           and ( (c.ord <> '' and c.ord = n.ord)
              or (c.sup <> '' and c.sup = n.sup and c.d is not null and n.d is not null and abs(c.d - n.d) <= 3) ) )
       );
    v_fp := md5(tg_table_name || '|' || n.cont || '|' || n.amt);
  end if;

  if m = '[]'::jsonb then return new; end if;

  if coalesce(current_setting('gz28.porteiro', true), '') = 'off' then
    insert into public.dup_guard_log (kind, table_name, row_id, fp, matches, who) values ('ESCAPE', tg_table_name, r->>'id', v_fp, m, current_user);
    return new;
  end if;

  if v_role = 'authenticated' then
    select id into v_ov from public.dup_overrides
     where table_name = tg_table_name and fp = v_fp and used_at is null and created_at > now() - interval '15 minutes'
     order by created_at limit 1;
    if v_ov is not null then
      update public.dup_overrides set used_at = now(), used_row = r->>'id' where id = v_ov;
      insert into public.dup_guard_log (kind, table_name, row_id, fp, matches, who) values ('OVERRIDE', tg_table_name, r->>'id', v_fp, m, coalesce(auth.uid()::text, current_user));
      return new;
    end if;
  end if;

  raise exception 'DUPLICADO %', jsonb_build_object('table', tg_table_name, 'fp', v_fp, 'matches', m)::text
    using hint = 'Já existe uma linha igual. Ligue/pague a linha que já está lá; só uma pessoa logada pode confirmar que é outra cobrança.';
end $$;

do $$
declare t text;
begin
  foreach t in array array['invoice_expenses','staff_expenses','fixed_cost_expenses','inputs','inventory','assets','assets_expenses','invoice_incomes'] loop
    execute format('drop trigger if exists trg_porteiro on public.%I', t);
    execute format('create trigger trg_porteiro before insert on public.%I for each row execute function public.trg_porteiro_fn()', t);
  end loop;
end $$;

-- SUSPEITOS JÁ NOS LIVROS (Márcio 05/12: «list the duplicates already in the books»): a mesma lei do porteiro aplicada ao que
-- já está gravado, a linha mais NOVA contra a mais antiga. Só LÊ; nada é apagado (nunca apagar despesa).
create or replace function public.dup_suspects()
returns table (kind text, new_table text, new_id text, new_label text, amount numeric, new_date date, new_paid boolean,
               old_table text, old_id text, old_label text, old_date date, old_paid boolean)
language sql stable as $$
  with l as (select * from public.dup_exp_lines(null) where amt > 0)
  select 'GASTO', n.t, n.id, n.label, n.amt, n.d, n.paid, c.t, c.id, c.label, c.d, c.paid
    from l n join l c on abs(c.amt - n.amt) <= 0.01 and c.created_at < n.created_at and c.id <> n.id
   where not (c.ref is not null and n.ref is not null and c.ref <> n.ref)
     and not public.dup_numdiff(c.label, n.label)
     and not (c.ord <> '' and n.ord <> '' and c.ord <> n.ord)
     and ( ( c.cont = n.cont
             and ((c.descr <> '' and c.descr = n.descr) or ((c.paid <> n.paid or c.descr = '' or n.descr = '') and ((c.sup <> '' and c.sup = n.sup) or (c.ord <> '' and c.ord = n.ord))))
             and ( (c.d is not null and n.d is not null and abs(c.d - n.d) <= 3)
                or (c.paid <> n.paid and (c.d is null or n.d is null or abs(c.d - n.d) <= 10))
                or (c.d is null and n.d is null) ) )
        or ( c.cont <> n.cont and c.created_at < n.created_at - interval '2 minutes' and c.descr <> '' and c.descr = n.descr
             and ( (c.ord <> '' and c.ord = n.ord)
                or (c.sup <> '' and c.sup = n.sup and c.d is not null and n.d is not null and abs(c.d - n.d) <= 3) ) ) )
  union all
  select 'RENDA', 'invoice_incomes', n.id::text, coalesce(i.invoice_code, '?') || ' · ' || left(coalesce(n.description, n.date_label, ''), 80), n.amount,
         coalesce(n.paid_at::date, n.payment_date), n.paid_at is not null,
         'invoice_incomes', c.id::text, coalesce(i.invoice_code, '?') || ' · ' || left(coalesce(c.description, c.date_label, ''), 80),
         coalesce(c.paid_at::date, c.payment_date), c.paid_at is not null
    from public.invoice_incomes n join public.invoice_incomes c on c.invoice_id = n.invoice_id and c.created_at < n.created_at and c.id <> n.id
         and abs(c.amount - n.amount) <= 0.01 and sign(c.amount) = sign(n.amount) and n.amount <> 0
    left join public.invoices i on i.id = n.invoice_id
   where coalesce(i.is_quote, false) = false
     and not (coalesce(c.payment_reference, c.attempt_id::text, c.refund_id) is not null and coalesce(n.payment_reference, n.attempt_id::text, n.refund_id) is not null
              and coalesce(c.payment_reference, c.attempt_id::text, c.refund_id) <> coalesce(n.payment_reference, n.attempt_id::text, n.refund_id))
     and not public.dup_numdiff(c.description, n.description)
     and ( ((public.dup_norm(c.description) = public.dup_norm(n.description) or public.dup_norm(c.description) = '' or public.dup_norm(n.description) = '') and coalesce(c.paid_at::date, c.payment_date) is not null and coalesce(n.paid_at::date, n.payment_date) is not null
            and abs(coalesce(c.paid_at::date, c.payment_date) - coalesce(n.paid_at::date, n.payment_date)) <= 3)
        or ((c.paid_at is null) <> (n.paid_at is null))
        or (c.date_label is not null and c.date_label = n.date_label) )
$$;
grant execute on function public.dup_suspects() to authenticated;
