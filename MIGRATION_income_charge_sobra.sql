-- COBRAR VIA STRIPE, ajuste 28/11/2026 (CC Sidney, caso Bruno Aroso: link pela pior taxa, pago por Pix → líquido 572,98 para uma renda de 563,39).
-- Líquido ≥ aberto é o caminho NORMAL do gross-up, não anomalia: a renda fica com o valor em aberto (nunca maior que a invoice) e a SOBRA é
-- payment_attempts.net − payment_attempts.expected_net (já são campos; nada novo). O que fazer com a sobra é decisão do Márcio.
-- Líquido < aberto continua igual: baixa o que entrou e o resto fica a receber.
create or replace function book_income_charge(p_attempt uuid, p_money jsonb, p_actor text) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare v_att payment_attempts; v_inc invoice_incomes; v_net numeric; v_book numeric; v_anomaly text; v_paid_at timestamptz;
begin
  select * into v_att from payment_attempts where id = p_attempt;
  if v_att.id is null then raise exception 'book_income_charge: attempt % not found', p_attempt; end if;
  perform 1 from invoices where id = v_att.invoice_id for update;
  select * into v_att from payment_attempts where id = p_attempt for update;

  if v_att.status = 'SUCCEEDED' then
    if v_att.checkout_session_id = (p_money ->> 'checkout_session_id') or v_att.charge_id = (p_money ->> 'charge_id') then
      return jsonb_build_object('income_id', v_att.income_id, 'repeat', true);
    end if;
    v_anomaly := 'second_payment_on_link';
  elsif v_att.status = 'LINK_VOID' then v_anomaly := 'paid_on_void_link';
  elsif v_att.status <> 'LINK_ACTIVE' then v_anomaly := 'attempt_status_' || v_att.status;
  elsif coalesce((p_money ->> 'livemode')::boolean, false) <> v_att.livemode then v_anomaly := 'livemode';
  elsif lower(coalesce(p_money ->> 'currency', '')) <> 'usd' then v_anomaly := 'currency';
  elsif (p_money ->> 'amount_cents')::bigint is distinct from v_att.amount_cents then v_anomaly := 'amount_mismatch';
  end if;
  if v_anomaly is null then
    select * into v_inc from invoice_incomes where id = v_att.income_id for update;
    if v_inc.id is null then v_anomaly := 'income_gone';
    elsif v_inc.paid_at is not null then v_anomaly := 'income_already_paid';
    end if;
  end if;
  if v_anomaly is not null then
    if v_att.status <> 'SUCCEEDED' then
      update payment_attempts set status = 'SUCCEEDED_UNBOOKED', succeeded_at = now(),
        checkout_session_id = coalesce(checkout_session_id, p_money ->> 'checkout_session_id'), payment_intent_id = coalesce(payment_intent_id, p_money ->> 'payment_intent_id'),
        charge_id = coalesce(charge_id, p_money ->> 'charge_id'), balance_transaction_id = coalesce(balance_transaction_id, p_money ->> 'balance_transaction_id'),
        fee = coalesce((p_money ->> 'fee')::numeric, fee), net = coalesce((p_money ->> 'net')::numeric, net), method_type = coalesce(p_money ->> 'method_type', method_type),
        available_on = coalesce((p_money ->> 'available_on')::date, available_on)
       where id = p_attempt;
    end if;
    perform doc_event(v_att.invoice_id, null, 'PAYMENT_ANOMALY', 'STRIPE', p_actor, jsonb_build_object('anomaly', v_anomaly, 'attempt_id', p_attempt,
      'income_id', v_att.income_id, 'expected_cents', v_att.amount_cents, 'received_cents', p_money ->> 'amount_cents', 'net', p_money ->> 'net',
      'session', p_money ->> 'checkout_session_id', 'charge', p_money ->> 'charge_id'));
    return jsonb_build_object('anomaly', v_anomaly, 'unbooked', true);
  end if;

  v_net := round((p_money ->> 'net')::numeric, 2);
  v_book := least(v_net, v_inc.amount);   -- the income never grows past what was open: the surplus stays in attempt.net − attempt.expected_net
  v_paid_at := coalesce((p_money ->> 'paid_at')::timestamptz, now());
  update payment_attempts set status = 'SUCCEEDED', succeeded_at = now(),
    checkout_session_id = p_money ->> 'checkout_session_id', payment_intent_id = p_money ->> 'payment_intent_id', charge_id = p_money ->> 'charge_id',
    balance_transaction_id = p_money ->> 'balance_transaction_id', fee = (p_money ->> 'fee')::numeric, net = v_net,
    expected_net = coalesce(expected_net, v_inc.amount),
    method_type = p_money ->> 'method_type', method_last4 = p_money ->> 'method_last4', available_on = (p_money ->> 'available_on')::date
   where id = p_attempt;
  if v_net < v_inc.amount - 0.005 then
    insert into invoice_incomes (invoice_id, amount, description, payment_date, date_label, paid_to, installment_id, created_at, updated_at)
    values (v_inc.invoice_id, v_inc.amount - v_net, v_inc.description, v_inc.payment_date, v_inc.date_label, v_inc.paid_to, v_inc.installment_id, now(), now());
    perform doc_event(v_att.invoice_id, null, 'PAYMENT_ANOMALY', 'STRIPE', p_actor, jsonb_build_object('anomaly', 'net_short', 'attempt_id', p_attempt,
      'income_id', v_inc.id, 'expected_net', v_inc.amount, 'net', v_net, 'remainder', v_inc.amount - v_net));
  end if;
  perform set_config('gz28.settle', gen_random_uuid()::text, true);
  update invoice_incomes set paid_at = v_paid_at, payment_date = (p_money ->> 'paid_on')::date, amount = v_book, source = 'STRIPE', paid_to = 'GZ28US',
    attempt_id = p_attempt, payment_reference = p_money ->> 'payment_reference', updated_at = now()
   where id = v_inc.id;
  perform set_config('gz28.settle', '', true);
  perform doc_event(v_att.invoice_id, null, 'INSTALLMENT_RECEIVED', 'STRIPE', p_actor, jsonb_build_object('attempt_id', p_attempt, 'income_id', v_inc.id,
    'gross_cents', p_money ->> 'amount_cents', 'fee', p_money ->> 'fee', 'net', v_net, 'booked', v_book, 'surplus', greatest(v_net - v_inc.amount, 0),
    'method', p_money ->> 'method_type', 'payment_link', v_att.payment_link_id));
  return jsonb_build_object('income_id', v_inc.id, 'net', v_net, 'booked', v_book, 'surplus', greatest(v_net - v_inc.amount, 0), 'net_short', v_net < v_inc.amount - 0.005);
end $$;

-- legado: liga se o líquido do Stripe for ≥ a renda (sobra do gross-up) — antes exigia igualdade
create or replace function attach_paid_income_charge(p_income uuid, p_money jsonb, p_actor text) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare v_inc invoice_incomes; v_id uuid;
begin
  select * into v_inc from invoice_incomes where id = p_income for update;
  if v_inc.id is null then raise exception 'income not found'; end if;
  if v_inc.paid_at is null then raise exception 'income is still open — use the link adoption, not attach'; end if;
  if v_inc.attempt_id is not null then raise exception 'income already linked to attempt %', v_inc.attempt_id; end if;
  if (p_money ->> 'net')::numeric < v_inc.amount - 0.011 then raise exception 'net % is below the income amount %', p_money ->> 'net', v_inc.amount; end if;
  if exists (select 1 from payment_attempts where charge_id = p_money ->> 'charge_id') then raise exception 'charge already in the app'; end if;
  insert into payment_attempts (invoice_id, income_id, provider, status, amount_cents, currency, fee, net, method_type, checkout_session_id, payment_intent_id,
    charge_id, balance_transaction_id, livemode, created_by, succeeded_at, payment_link_id, link_scope, expected_net, available_on, url)
  values (v_inc.invoice_id, v_inc.id, 'STRIPE', 'SUCCEEDED', (p_money ->> 'amount_cents')::bigint, 'usd', (p_money ->> 'fee')::numeric, (p_money ->> 'net')::numeric,
    p_money ->> 'method_type', p_money ->> 'checkout_session_id', p_money ->> 'payment_intent_id', p_money ->> 'charge_id', p_money ->> 'balance_transaction_id',
    coalesce((p_money ->> 'livemode')::boolean, true), p_actor, now(), p_money ->> 'payment_link_id', 'ANY', v_inc.amount, (p_money ->> 'available_on')::date, p_money ->> 'url')
  returning id into v_id;
  perform set_config('gz28.settle', gen_random_uuid()::text, true);
  update invoice_incomes set attempt_id = v_id, payment_reference = coalesce(payment_reference, p_money ->> 'payment_reference'), updated_at = now() where id = v_inc.id;
  perform set_config('gz28.settle', '', true);
  perform doc_event(v_inc.invoice_id, null, 'SIDE_EFFECT', 'STAFF', p_actor, jsonb_build_object('step', 'attach-legacy-stripe-link', 'attempt_id', v_id, 'income_id', v_inc.id,
    'payment_link', p_money ->> 'payment_link_id', 'charge', p_money ->> 'charge_id', 'surplus', greatest((p_money ->> 'net')::numeric - v_inc.amount, 0)));
  return jsonb_build_object('attempt_id', v_id);
end $$;

revoke all on function book_income_charge(uuid, jsonb, text) from public, anon, authenticated;
revoke all on function attach_paid_income_charge(uuid, jsonb, text) from public, anon, authenticated;
grant execute on function book_income_charge(uuid, jsonb, text) to service_role;
grant execute on function attach_paid_income_charge(uuid, jsonb, text) to service_role;
