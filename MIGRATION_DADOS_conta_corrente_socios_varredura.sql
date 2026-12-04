-- 03/12/2026 · CONTA-CORRENTE DOS SÓCIOS, passo 3: VARREDURA (Márcio: «tudo o que já consumi de cigarro vai pra minha conta-corrente» ·
-- «todos os investimentos do Beto pra criação/construção da empresa, devem estar na conta corrente dele» · «pode seguir com tudo»).
-- Trilha: data_fixes.check_key = 'conta-corrente-socios-0312' (valor antigo de cada campo; as linhas novas também). DESFAZER: ROLLBACK ao lado.
begin;

-- A) Pessoal do Dema que já estava marcado PERSONAL (season do Márcio) → PAID FOR DEMA.
-- B) Cigarro do Dema lançado como custo da empresa (origin GZ28US) → PERSONAL + PAID FOR DEMA.
create temp table _alvo on commit drop as
select e.id, e.origin from staff_expenses e join seasons se on se.id = e.season_id join staff s on s.id = se.staff_id
 where s.nickname = 'Dema' and s.is_partner and (e.origin = 'PERSONAL'
   or (e.origin = 'GZ28US' and e.description ~* '(newport|l&m blue|cigar|tobacco)'));

insert into data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'conta-corrente-socios-0312', 'staff_expenses', id::text, 'paid_for', null, 'DEMA', 'pessoal do Dema → conta-corrente (PAID FOR DEMA)' from _alvo;
insert into data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'conta-corrente-socios-0312', 'staff_expenses', id::text, 'origin', origin, 'PERSONAL', 'cigarro do Dema lançado como custo da empresa' from _alvo where origin <> 'PERSONAL';
update staff_expenses set paid_for = 'DEMA', origin = 'PERSONAL', updated_at = now() where id in (select id from _alvo);

-- C) Cigarro dentro da invoice do carro US.007.1 (NEWPORT NON MEN RED 100, 29/05/2026) → PAID FOR DEMA (sai do custo do carro).
insert into data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
values ('conta-corrente-socios-0312', 'invoice_expenses', '71f60878-91ca-4560-84cb-b9a2857eea56', 'paid_for', null, 'DEMA', 'cigarro na invoice US.007.1 → conta-corrente do Dema');
update invoice_expenses set paid_for = 'DEMA' where id = '71f60878-91ca-4560-84cb-b9a2857eea56';

-- D) Aluguel do galpão mai–nov/2025 pago com dinheiro do Humberto (C2B Agency / Leader Bank; a Regions só tem movimento desde 10/11/2025)
--    → PAID BY BETO (aporte em espécie, a lei de 10/11/2026). 7 × US$ 7.506,69.
insert into data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'conta-corrente-socios-0312', 'fixed_cost_expenses', id::text, f.col, f.old, 'BETO', 'aluguel 2025 pago com dinheiro do Humberto → PAID BY BETO'
  from fixed_cost_expenses x cross join lateral (values ('paid_from', x.paid_from), ('source', x.source)) f(col, old)
 where x.supplier_id = 'bda56c8e-0311-4a04-bf9a-4ded65bde2dd' and x.payment_date between '2025-05-01' and '2025-11-30' and x.payment_method ilike 'C2B Agency%';
update fixed_cost_expenses set paid_from = 'BETO', source = 'BETO'
 where supplier_id = 'bda56c8e-0311-4a04-bf9a-4ded65bde2dd' and payment_date between '2025-05-01' and '2025-11-30' and payment_method ilike 'C2B Agency%';

-- E) Investimentos do Beto que nunca entraram no app (memória humberto-llc-investments; Leader Bank *0708 / C2B Agency):
--    · 1º wire do lease, 07/03/2025, US$ 32.500 = caução 26.000 (ativo) + 1º aluguel 6.500 (custo fixo do galpão);
--    · obra do HQ (Ovation), 27/03 a 14/10/2025, US$ 157.450,78 (ativo: benfeitoria no galpão).
--    Todas PAID BY BETO = aporte em espécie derivado da própria linha (zero no caixa: saída + aporte espelhado).
with novo as (
  insert into fixed_cost_expenses (supplier_id, description, amount, expense_date, payment_date, payment_method, paid_from, paid_to, source)
  values ('bda56c8e-0311-4a04-bf9a-4ded65bde2dd', 'WareHouse Lease — 1º aluguel (parte do 1º wire de US$ 32.500 de 07/03/2025; o resto é a caução). Pago com dinheiro do HUMBERTO (C2B Agency / Leader Bank *0708).', 6500, '2025-03-07', '2025-03-07', 'WIRE — C2B Agency / Leader Bank (Humberto) — dinheiro do sócio', 'BETO', 'GZ28US', 'BETO')
  returning id)
insert into data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'conta-corrente-socios-0312', 'fixed_cost_expenses', id::text, 'INSERT', null, '6500', 'NOVA: 1º aluguel do galpão, PAID BY BETO' from novo;

with novo as (
  insert into assets (description, supplier, unit_price, quantity, purchase_date, payment_date, payment_method, paid_from, paid_to, source)
  values ('Caução (security deposit) do lease do galpão — Space ORL LLC, 11300 Space Blvd Unit 2A (parte do 1º wire de US$ 32.500 de 07/03/2025). Pago com dinheiro do HUMBERTO (C2B Agency / Leader Bank *0708).', 'Space ORL LLC', 26000, 1, '2025-03-07', '2025-03-07', 'WIRE — C2B Agency / Leader Bank (Humberto) — dinheiro do sócio', 'BETO', 'GZ28US', 'BETO'),
         ('Obra do HQ — construção/benfeitoria do galpão (Ovation: contrato + permit/waste/utilities), 27/03 a 14/10/2025, toda paga. Pago com dinheiro do HUMBERTO (C2B Agency / Leader Bank *0708).', 'Ovation', 157450.78, 1, '2025-10-14', '2025-10-14', 'WIRES — C2B Agency / Leader Bank (Humberto) — dinheiro do sócio', 'BETO', 'GZ28US', 'BETO')
  returning id, unit_price)
insert into data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'conta-corrente-socios-0312', 'assets', id::text, 'INSERT', null, unit_price::text, 'NOVA: investimento do Beto, PAID BY BETO' from novo;

select table_name, field, count(*) n from data_fixes where check_key = 'conta-corrente-socios-0312' group by 1,2 order by 1,2;
commit;
