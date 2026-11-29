-- ROBÔ HOME (28/11/2026; pedido do Márcio via GZ28 Home 2: «eu preciso automatizar isso, pra que vc possa bookar tudo de forma automatizada e
-- assertiva»). Escopo: só o apartamento Luma Headwaters 01-306. Uma linha por e-mail que o robô leu (a marca d'água dele) e por decisão:
-- DONE (gravou), SAME (já estava igual), DOUBT (não sabia — nada gravado; a GZ28 Home 2 pergunta ao Márcio), SKIP (não era dele).
create table if not exists home_robot_events (
  id uuid primary key default gen_random_uuid(),
  message_key text not null,
  kind text not null check (kind in ('LUMA_STATEMENT','ZEGO_RECEIPT','DUKE_STATEMENT','HOME_PURCHASE','BANK_LINK')),
  status text not null check (status in ('DONE','SAME','DOUBT','SKIP')),
  ref_table text,
  ref_ids text[],
  summary text not null,
  detail jsonb not null default '{}'::jsonb,
  answered_at timestamptz,
  created_at timestamptz not null default now(),
  unique (message_key, kind)
);
create index if not exists home_robot_events_doubt_idx on home_robot_events (created_at desc) where status = 'DOUBT' and answered_at is null;
alter table home_robot_events enable row level security;
drop policy if exists home_robot_events_staff_read on home_robot_events;
create policy home_robot_events_staff_read on home_robot_events for select to authenticated using (true);
grant select on public.home_robot_events to anon;
grant select, insert, update, delete on public.home_robot_events to authenticated;
grant select, insert, update, delete on public.home_robot_events to service_role;
