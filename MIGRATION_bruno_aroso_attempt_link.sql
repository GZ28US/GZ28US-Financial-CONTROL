-- Bruno Aroso (plink_1UfmX6, Pix 25/11/2026): o attempt 158457c9 (criado à mão pela AutoBook US em 25/11) vira attempt de LINK de renda,
-- para o payout fechar sem linha de tarifa (a tarifa foi do cliente no gross-up). Sobra 572,98 − 563,39 = 9,59 (decisão do Márcio).
-- A renda 17e18f3d ganha attempt_id. Trilha em data_fixes (bruno-aroso-link-2811); volta em ROLLBACK_bruno_aroso_attempt_link.sql.
do $$
declare v_key text := 'bruno-aroso-link-2811'; v_att uuid := '158457c9-8d79-4380-a3e0-cdbdfef95fc3'; v_inc uuid := '17e18f3d-1cdb-43c6-9093-69dfdcde8a2b';
begin
  if not exists (select 1 from payment_attempts where id = v_att and income_id = v_inc and charge_id = 'ch_3UfoQSQfkHanzl7d1pv2xsoc' and link_scope is null) then raise exception 'attempt mudou'; end if;
  if not exists (select 1 from invoice_incomes where id = v_inc and attempt_id is null and amount = 563.39) then raise exception 'renda mudou'; end if;
  insert into data_fixes (check_key, table_name, row_id, field, old_value, new_value, label) values
    (v_key, 'payment_attempts', v_att::text, 'link_scope', null, 'ANY', 'Bruno Aroso · Pix plink_1UfmX6 vira link de renda (sobra 9,59)'),
    (v_key, 'payment_attempts', v_att::text, 'expected_net', null, '563.39', 'Bruno Aroso · Pix plink_1UfmX6 vira link de renda (sobra 9,59)'),
    (v_key, 'payment_attempts', v_att::text, 'payment_link_id', (select payment_link_id from payment_attempts where id = v_att), 'plink_1UfmX6QfkHanzl7d9bk06CnG', 'Bruno Aroso · Pix plink_1UfmX6 vira link de renda (sobra 9,59)'),
    (v_key, 'invoice_incomes', v_inc::text, 'attempt_id', null, v_att::text, 'Bruno Aroso · renda ligada ao pagamento Stripe');
  update payment_attempts set link_scope = 'ANY', expected_net = 563.39, payment_link_id = 'plink_1UfmX6QfkHanzl7d9bk06CnG' where id = v_att;
  perform set_config('gz28.settle', gen_random_uuid()::text, true);
  update invoice_incomes set attempt_id = v_att, updated_at = now() where id = v_inc;
  perform set_config('gz28.settle', '', true);
end $$;
