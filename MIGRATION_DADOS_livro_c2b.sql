-- LIVRO C2B (Márcio 04/12/2026: «Crie mais um livro, C2B, e separe C2B de Beto, acho que no Beto ficam só as transações do kit Hellion Turbo»).
-- Galpão (aluguéis + 1º aluguel), caução, obra Ovation e o empréstimo (wires C2B Agency → Regions) saem do BETO para o C2B.
-- A nota «Pago com dinheiro do HUMBERTO (C2B…)» na descrição era o PAID BY escrito em texto: sai (o PAID BY C2B diz isso). Trilha livro-c2b-0412.
insert into data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'livro-c2b-0412', 'fixed_cost_expenses', id::text, '*row', to_jsonb(e)::text, 'C2B', 'PAID BY BETO → C2B' from fixed_cost_expenses e where upper(paid_from) = 'BETO';
insert into data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'livro-c2b-0412', 'assets', id::text, '*row', to_jsonb(e)::text, 'C2B', 'PAID BY BETO → C2B' from assets e where upper(paid_from) = 'BETO';
insert into data_fixes (check_key, table_name, row_id, field, old_value, new_value, label)
select 'livro-c2b-0412', 'financing', id::text, 'lender', lender, 'C2B Agency LLC', 'empréstimo: Humberto → C2B Agency LLC' from financing where id = '982a8c69-169f-4aee-9c13-d8b45d277dbe';

update fixed_cost_expenses set paid_from = 'C2B', description = btrim(regexp_replace(description, '\s*(—\s*)?Pago com dinheiro do HUMBERTO.*$', '')) where upper(paid_from) = 'BETO';
update assets set paid_from = 'C2B', description = btrim(regexp_replace(description, '\s*(—\s*)?Pago com dinheiro do HUMBERTO.*$', '')) where upper(paid_from) = 'BETO';
update financing set lender = 'C2B Agency LLC' where id = '982a8c69-169f-4aee-9c13-d8b45d277dbe';
