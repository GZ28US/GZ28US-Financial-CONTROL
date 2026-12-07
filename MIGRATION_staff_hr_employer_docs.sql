-- ORIGINAIS VISTOS PELO EMPREGADOR (Márcio 07/12/2026, via Processos & Legais 2: «documentos originais do Edward na pasta GZ28US,
-- quero eles anexados no app, nos campos dos documentos»). Só ACRESCENTA colunas; o que o funcionário mandou (docs) não é tocado.
--   employer_docs = {slot: [{path, by, at}, ...]} — cada foto do original que o admin anexa entra no FIM da lista; nada é apagado.
--   i9_examined_at / i9_examined_by = I-9 Seção 2: dia em que os originais foram examinados e por quem (prazo: 3 dias úteis do 1º dia).
alter table public.staff_hr add column if not exists employer_docs jsonb not null default '{}'::jsonb;
alter table public.staff_hr add column if not exists i9_examined_at date;
alter table public.staff_hr add column if not exists i9_examined_by text;
