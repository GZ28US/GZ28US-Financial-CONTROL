-- ARQUIVOS DE AFINAÇÃO (.hpt/.hpl) das pastas de carro (28/11/2026, Márcio via Email ROUND: «for the HP Tuners credit, always check the cars
-- folders and you'll find the carrier, that should be automatic»). Índice alimentado pelo FEED do Dropbox (cursor list_folder/continue, a cada
-- 5 min): cada .hpt/.hpl criado ou regravado nas raízes US e BR vira uma linha. O robô HP TUNERS acha aqui o carro do pedido de créditos.
create table if not exists tuning_files (
  path_lower text primary key,
  path_display text not null,
  root text not null check (root in ('US','BR')),
  ride_code text,                     -- US.005 / BR.567 lido do caminho (pasta «US.005 - Swinger 1»)
  ext text not null check (ext in ('hpt','hpl')),
  client_modified timestamptz not null,   -- quando o PC do tuner gravou o arquivo
  server_modified timestamptz,
  size bigint,
  seen_at timestamptz not null default now()
);
create index if not exists tuning_files_when_idx on tuning_files (client_modified desc) where ext = 'hpt';
alter table tuning_files enable row level security;
drop policy if exists tuning_files_staff_read on tuning_files;
create policy tuning_files_staff_read on tuning_files for select to authenticated using (true);
grant select on public.tuning_files to anon;
grant select, insert, update, delete on public.tuning_files to authenticated;
grant select, insert, update, delete on public.tuning_files to service_role;
