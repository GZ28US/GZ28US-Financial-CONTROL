do $$
begin
  perform set_config('gz28.settle', gen_random_uuid()::text, true);
  update invoice_incomes set attempt_id = null where id = '17e18f3d-1cdb-43c6-9093-69dfdcde8a2b';
  perform set_config('gz28.settle', '', true);
  update payment_attempts set link_scope = null, expected_net = null,
    payment_link_id = (select old_value from data_fixes where check_key = 'bruno-aroso-link-2811' and field = 'payment_link_id' limit 1)
   where id = '158457c9-8d79-4380-a3e0-cdbdfef95fc3';
end $$;
