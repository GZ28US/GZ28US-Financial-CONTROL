-- COBRAR VIA STRIPE a partir de uma RENDA EM ABERTO (Márcio 28/11/2026, via CC Sidney: cobrar clientes do BR por Pix «redondíssimo» no app).
-- Um Payment Link do Stripe por renda (uso único, Pix OU cartão), com gross-up: o LÍQUIDO que entra = o valor em aberto
-- («não quero receber nem 1 centavo a menos»). O link é uma linha de payment_attempts (status LINK_ACTIVE → SUCCEEDED / LINK_VOID).
-- 1 info = 1 campo: bruto = amount_cents, tarifa = fee, líquido = net, disponível no Stripe = available_on, repasse = payout_id → stripe_payouts.
-- A renda é baixada pelo LÍQUIDO (como a baixa manual da US.042.3 em 27/11): a tarifa foi paga pelo cliente no gross-up, não vira despesa.
-- Status novos não entram em OPEN/PROCESSING: um link vivo não trava change order, nem o cron de parcelas, nem o /doc.

alter table payment_attempts add column if not exists payment_link_id text;
alter table payment_attempts add column if not exists link_scope text check (link_scope in ('PIX','CARD','ANY'));
alter table payment_attempts add column if not exists expected_net numeric(12,2);
alter table payment_attempts add column if not exists available_on date;
alter table payment_attempts add column if not exists voided_at timestamptz;
alter table payment_attempts add column if not exists void_reason text;
alter table payment_attempts add column if not exists link_deactivated_at timestamptz;
alter table payment_attempts drop constraint if exists payment_attempts_status_check;
alter table payment_attempts add constraint payment_attempts_status_check check (status = any (array['OPEN','PROCESSING','SUCCEEDED','SUCCEEDED_UNBOOKED',
  'FAILED','EXPIRED','REFUNDED','PARTIALLY_REFUNDED','DISPUTED','VOIDED_TEST','LINK_ACTIVE','LINK_VOID']));
alter table payment_attempts drop constraint if exists payment_attempts_check;
alter table payment_attempts add constraint payment_attempts_check check (installment_id is not null or provider <> 'STRIPE' or payment_link_id is not null);

create unique index if not exists payment_attempts_payment_link_idx on payment_attempts (payment_link_id) where payment_link_id is not null and status in ('LINK_ACTIVE','LINK_VOID');
create index if not exists payment_attempts_income_idx on payment_attempts (income_id) where income_id is not null;

-- LINK VELHO: a renda mudou de valor, foi paga por outro canal ou saiu → o link vivo dela vira LINK_VOID (o app desativa no Stripe depois).
create or replace function trg_income_charge_stale_fn() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare v_id uuid; v_reason text;
begin
  if tg_op = 'DELETE' then v_id := old.id; v_reason := 'income deleted';
  elsif new.paid_at is not null and old.paid_at is null then v_id := new.id; v_reason := 'income paid by another channel';
  elsif new.amount is distinct from old.amount then v_id := new.id; v_reason := 'income amount changed ' || old.amount || ' → ' || new.amount;
  else return new; end if;
  update payment_attempts set status = 'LINK_VOID', voided_at = now(), void_reason = v_reason
   where income_id = v_id and status = 'LINK_ACTIVE';
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists trg_income_charge_stale on invoice_incomes;
create trigger trg_income_charge_stale before update of amount, paid_at or delete on invoice_incomes for each row execute function trg_income_charge_stale_fn();

-- BAIXA pelo webhook. Nunca raise em recusa de negócio: escreve o rastro (PAYMENT_ANOMALY) e devolve {anomaly, unbooked}.
create or replace function book_income_charge(p_attempt uuid, p_money jsonb, p_actor text) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare v_att payment_attempts; v_inc invoice_incomes; v_net numeric; v_anomaly text; v_paid_at timestamptz;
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
  v_paid_at := coalesce((p_money ->> 'paid_at')::timestamptz, now());
  -- 1º o attempt (SUCCEEDED), depois a renda: assim o gatilho de link velho não derruba o link que acabou de pagar
  update payment_attempts set status = 'SUCCEEDED', succeeded_at = now(),
    checkout_session_id = p_money ->> 'checkout_session_id', payment_intent_id = p_money ->> 'payment_intent_id', charge_id = p_money ->> 'charge_id',
    balance_transaction_id = p_money ->> 'balance_transaction_id', fee = (p_money ->> 'fee')::numeric, net = v_net,
    method_type = p_money ->> 'method_type', method_last4 = p_money ->> 'method_last4', available_on = (p_money ->> 'available_on')::date
   where id = p_attempt;
  -- pagou MENOS que o aberto (tarifa maior que a prevista): o resto continua a receber, numa linha nova igual
  if v_net < v_inc.amount - 0.005 then
    insert into invoice_incomes (invoice_id, amount, description, payment_date, date_label, paid_to, installment_id, created_at, updated_at)
    values (v_inc.invoice_id, v_inc.amount - v_net, v_inc.description, v_inc.payment_date, v_inc.date_label, v_inc.paid_to, v_inc.installment_id, now(), now());
    perform doc_event(v_att.invoice_id, null, 'PAYMENT_ANOMALY', 'STRIPE', p_actor, jsonb_build_object('anomaly', 'net_short', 'attempt_id', p_attempt,
      'income_id', v_inc.id, 'expected_net', v_inc.amount, 'net', v_net, 'remainder', v_inc.amount - v_net));
  end if;
  perform set_config('gz28.settle', gen_random_uuid()::text, true);
  update invoice_incomes set paid_at = v_paid_at, payment_date = (p_money ->> 'paid_on')::date, amount = v_net, source = 'STRIPE', paid_to = 'GZ28US',
    attempt_id = p_attempt, payment_reference = p_money ->> 'payment_reference', updated_at = now()
   where id = v_inc.id;
  perform set_config('gz28.settle', '', true);
  perform doc_event(v_att.invoice_id, null, 'INSTALLMENT_RECEIVED', 'STRIPE', p_actor, jsonb_build_object('attempt_id', p_attempt, 'income_id', v_inc.id,
    'gross_cents', p_money ->> 'amount_cents', 'fee', p_money ->> 'fee', 'net', v_net, 'method', p_money ->> 'method_type', 'payment_link', v_att.payment_link_id));
  return jsonb_build_object('income_id', v_inc.id, 'net', v_net, 'net_short', v_net < v_inc.amount - 0.005);
end $$;

-- LEGADO: um link feito no painel e já baixado À MÃO numa renda (ex.: US.042.3, 27/11). Liga o pagamento à renda sem mexer no dinheiro dela,
-- para o repasse (payout) e a conciliação acharem o membro. Só se o líquido do Stripe bate com o valor da renda (± 1 centavo).
create or replace function attach_paid_income_charge(p_income uuid, p_money jsonb, p_actor text) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare v_inc invoice_incomes; v_id uuid;
begin
  select * into v_inc from invoice_incomes where id = p_income for update;
  if v_inc.id is null then raise exception 'income not found'; end if;
  if v_inc.paid_at is null then raise exception 'income is still open — use the link adoption, not attach'; end if;
  if v_inc.attempt_id is not null then raise exception 'income already linked to attempt %', v_inc.attempt_id; end if;
  if abs(v_inc.amount - (p_money ->> 'net')::numeric) > 0.011 then raise exception 'net % does not match the income amount %', p_money ->> 'net', v_inc.amount; end if;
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
    'payment_link', p_money ->> 'payment_link_id', 'charge', p_money ->> 'charge_id'));
  return jsonb_build_object('attempt_id', v_id);
end $$;

revoke all on function book_income_charge(uuid, jsonb, text) from public, anon, authenticated;
revoke all on function attach_paid_income_charge(uuid, jsonb, text) from public, anon, authenticated;
grant execute on function book_income_charge(uuid, jsonb, text) to service_role;
grant execute on function attach_paid_income_charge(uuid, jsonb, text) to service_role;
