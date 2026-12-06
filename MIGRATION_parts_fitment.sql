-- FITMENT DA PEÇA (Márcio 06/12/2026: «add the fitment field and fill it in. all the parts must have it's fitment»).
-- Lista dos carros em que a peça serve, no MESMO formato dos carros do pack:
--   [{"manufacturer":"MOPAR","brand":"DODGE","model":"CHALLENGER","version":"SRT HellCat 6.2","years":[2015,...]}]
--   version "" = todas as versões do modelo · years [] = todos os anos da versão no catálogo.
--   Peça universal (fluido, conexão, ferramenta, mão de obra genérica) = [{"universal": true}].
-- Lista vazia = ainda sem fitment (a tela de Parts mostra o aviso).
alter table public.parts_database add column if not exists fitment jsonb not null default '[]'::jsonb;
alter table public.parts_database drop constraint if exists parts_database_fitment_array;
alter table public.parts_database add constraint parts_database_fitment_array check (jsonb_typeof(fitment) = 'array');
comment on column public.parts_database.fitment is 'Carros em que a peça serve (formato dos carros do pack); [{"universal":true}] = universal; [] = sem fitment ainda.';
