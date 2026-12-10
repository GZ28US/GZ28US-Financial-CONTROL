-- FOLLOW-UP DIÁRIO DE COMPRAS (Márcio 10/12/2026): «quero que tudo que seja comprado tenha followup diário, até que chegue ao destino
-- final, sempre mantendo as invoices dos itens atualizadas, e consequentemente o stream. Havendo atualização de status, perguntar pra
-- mim se manda a atualização pro cliente ou não.»
--   purchase_followup      = a última foto de cada item seguido (status derivado, eta, evento) — é contra ela que a mudança é medida.
--   client_update_outbox   = o RASCUNHO da atualização pro cliente. Nasce DRAFT; só sai com APPROVE & SEND de gente logada.
create table if not exists public.purchase_followup (
  app text not null default 'US',
  item_table text not null,
  item_id uuid not null,
  status text,
  eta date,
  last_event text,
  first_seen timestamptz not null default now(),
  checked_at timestamptz not null default now(),
  primary key (app, item_table, item_id)
);
create table if not exists public.client_update_outbox (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  app text not null default 'US',
  item_table text not null,
  item_id uuid not null,
  invoice_id uuid,
  client_id uuid,
  invoice_code text,
  item_label text,
  from_status text,
  to_status text,
  change text,
  client_name text,
  to_channel text,
  to_address text,
  body text not null,
  status text not null default 'DRAFT' check (status in ('DRAFT','SENT','SKIPPED','FAILED')),
  decided_at timestamptz,
  decided_by text,
  error text
);
create index if not exists client_update_outbox_status on public.client_update_outbox (status, created_at desc);
alter table public.purchase_followup enable row level security;
alter table public.client_update_outbox enable row level security;
grant select on public.purchase_followup to anon;
grant select, insert, update, delete on public.purchase_followup to authenticated;
grant select, insert, update, delete on public.purchase_followup to service_role;
grant select on public.client_update_outbox to anon;
grant select, insert, update, delete on public.client_update_outbox to authenticated;
grant select, insert, update, delete on public.client_update_outbox to service_role;
