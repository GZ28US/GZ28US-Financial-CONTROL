-- SHOP BR (gz28br.com, C8) — campos de dado pedidos pela Parts & Packs (spec docs/SPEC-SHOP-BR-GZ28BR-COM-C8-2026-12-08.md, §3).
-- Só colunas novas, todas nulas por padrão: nada existente muda.
--   parts_database.est_gain_hp      ganho ESTIMADO de potência da peça, em hp SAE, valendo para todo carro do fitment.
--   parts_database.est_gain_by_car  exceção por versão: {"Z06 5.5": 18, "ZR1 5.5TT": 25} — a chave é a `version` do fitment.
--   suppliers.lead_days_min / max   prazo usual do fornecedor US, em dias corridos, do pedido até chegar no forwarder.
alter table parts_database add column if not exists est_gain_hp numeric;
alter table parts_database add column if not exists est_gain_by_car jsonb not null default '{}'::jsonb;
alter table suppliers add column if not exists lead_days_min integer;
alter table suppliers add column if not exists lead_days_max integer;
