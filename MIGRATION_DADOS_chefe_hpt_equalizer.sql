-- Corrige o carro da linha de 3 créditos HP Tuners do Chefe (05/10/2026). Márcio 04/12/2026: «de onde vc tirou o nome
-- Camaro Cleber? o nome do carro não é equalizer?». Certo: o Camaro SS 2012 do Cleber de Carli é o BR.542 EQUALIZER
-- (app BR). BR.511 é o Camaro Wagton (2014) — o número também estava errado. Trilha: data_fixes chefe-hpt-equalizer-0412.
begin;
insert into data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'chefe-hpt-equalizer-0412', 'invoice_expenses', id::text, 'item', item, '3 créditos HP Tuners (MPVI4 do Heraldo) — calibração do Equalizer (BR.542, Camaro SS 2012 do Cleber de Carli), 05/10/2026', 'Chefe: créditos HPT de 05/10 = Equalizer BR.542'
from invoice_expenses where id = '14dfb6c1-429b-4d73-9a18-1cc96a76e837';
update invoice_expenses set item = '3 créditos HP Tuners (MPVI4 do Heraldo) — calibração do Equalizer (BR.542, Camaro SS 2012 do Cleber de Carli), 05/10/2026'
where id = '14dfb6c1-429b-4d73-9a18-1cc96a76e837';
commit;
