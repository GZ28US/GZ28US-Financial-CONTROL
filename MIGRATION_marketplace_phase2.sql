-- MARKETPLACE fase 2 (28/11/2026; Márcio: «sim, manda a fase 2»; spec §4–§5, eBay fora): loja + fila do FB Marketplace + venda que fecha tudo.
-- listing_channels ganha `todo` (a tarefa humana pendente de um canal: «marcar como vendido no Marketplace») e `test` (feito com o
-- interruptor do canal DESLIGADO, só para o teste de ponta a ponta com o Márcio). Gotejamento diário do Marketplace em app_settings.
alter table listing_channels add column if not exists todo text;
alter table listing_channels add column if not exists test boolean not null default false;
alter table listing_channels add column if not exists posted_by text;
insert into app_settings (key, value, updated_by, note) values
  ('market.fb.daily', '5'::jsonb, 'app-dev-2', 'MARKETPLACE: quantos itens a fila do FB Marketplace mostra por dia (gotejamento; spec §4: começar com 5–10)')
on conflict (key) do nothing;
