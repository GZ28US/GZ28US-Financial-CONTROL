-- BANCO BR · pedido Kong Performance #21282 estava no carro errado (Márcio, 10/12/2026: «este kong foi comprado pro HellKong, carro do BR,
-- o Demon 170 Verde do Robson Chote» · «sim, pode mover pro HellKong»). As 6 peças (US$ 8.427,31 = PayPal Kong da Regions de 27/04, casada
-- pelo grupo do livro BR) e as 2 caixas de importação PowerTrade do mesmo pedido saem da BR.508.1 (Hulk, Estêvão Freitas — Scat Pack 392
-- com Procharger) e vão para a BR.538.1 (HellKong). Provável troca de nome: o HellKong já se chamou «Hulk».
-- Na BR.508.1 não havia item cobrado, serviço nem renda ligados a essas linhas. O casamento com a Regions segue (aponta para o id da linha).
-- Volta: ROLLBACK_BR_kong_hulk_para_hellkong_1012.sql.
begin;
insert into public.data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'kong-hulk-para-hellkong-1012', 'invoice_expenses', id::text, 'invoice_id', invoice_id::text, '2204542e-3eba-442d-97c8-d14dd0d6adb0',
       'pedido Kong #21282: BR.508.1 (Hulk) → BR.538.1 (HellKong) — Márcio 10/12/2026'
from public.invoice_expenses
where invoice_id = '56090227-15c5-4817-869f-700e2c769fac'
  and id in ('4885c973-a035-4b24-9396-7a92839b77ca','78df141a-0590-4198-8e26-e6d2179949f0','6f363011-d8b5-440f-8ad1-bf46008827c3',
             'a72cf1bf-cd0a-4a23-b52f-7f7938094521','14047042-06f3-4c66-9bf5-40e255b238f0','f56d1b2d-17a7-4d12-8dad-8d9a1a02c979',
             '196d4c68-ad9a-4c3a-96e5-b21209ede5c2','95049e70-fa23-4212-a9a7-76c5cb028291');
update public.invoice_expenses e set invoice_id = '2204542e-3eba-442d-97c8-d14dd0d6adb0'
  from public.data_fixes f
 where f.check_key = 'kong-hulk-para-hellkong-1012' and f.row_id = e.id::text and e.invoice_id = '56090227-15c5-4817-869f-700e2c769fac';
do $$ declare n int; begin
  select count(*) into n from public.invoice_expenses e join public.data_fixes f on f.row_id = e.id::text
   where f.check_key = 'kong-hulk-para-hellkong-1012' and e.invoice_id = '2204542e-3eba-442d-97c8-d14dd0d6adb0';
  if n <> 8 then raise exception 'Kong: % de 8 linhas movidas', n; end if;
end $$;
commit;
