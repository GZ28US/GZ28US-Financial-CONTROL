-- Descrição da linha de 3 créditos HP Tuners do Chefe (05/10/2026): para qual carro foi (Márcio 04/12/2026: «na linha do universal
-- credits, diga pra qual carro foi»). Heraldo 05/10 10:18 Orlando: «Preciso de 3 · Coloca e abate da minha conta»; Márcio 10:43
-- «Cléber, certo?» — «Isso». Mesmo dia: BR.511 Camaro Cleber (Camaro SS 2012) no dyno, 648 whp. Trilha: data_fixes chefe-hpt-cleber-0412.
begin;
insert into data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'chefe-hpt-cleber-0412', 'invoice_expenses', id::text, 'item', item, '3 créditos HP Tuners (MPVI4 do Heraldo) — calibração do Camaro Cleber (BR.511, Camaro SS 2012), 05/10/2026', 'Chefe: créditos HPT de 05/10 = Camaro Cleber'
from invoice_expenses where id = '14dfb6c1-429b-4d73-9a18-1cc96a76e837';
update invoice_expenses set item = '3 créditos HP Tuners (MPVI4 do Heraldo) — calibração do Camaro Cleber (BR.511, Camaro SS 2012), 05/10/2026'
where id = '14dfb6c1-429b-4d73-9a18-1cc96a76e837';
commit;
