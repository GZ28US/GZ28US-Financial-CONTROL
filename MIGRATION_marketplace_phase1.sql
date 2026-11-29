-- MARKETPLACE fase 1 (28/11/2026; Márcio via sessão MarketPlace: vender itens do INVENTORY — «a única tarefa humana seria subir as fotos e o
-- mínimo de infos possíveis, o resto o app faz sozinho»; spec docs/SPEC-MARKETPLACE-INVENTORY-2026-11-28.md). eBay como CANAL fica fora por ora
-- (Márcio: sem SSN não recebe); o eBay só é LIDO para sugerir preço. Nada aqui publica em canal nenhum: todo canal nasce OFF (app_settings).
-- 1 info = 1 campo: o que já mora em `inventory` (descrição, custo, quantidade, fornecedor) não é copiado.
alter table inventory add column if not exists for_sale boolean not null default false;
alter table inventory add column if not exists for_sale_qty numeric;          -- quanto da linha está à venda (pode ser parte do estoque)

create table if not exists inventory_listings (
  id uuid primary key default gen_random_uuid(),
  inventory_id uuid not null unique references inventory(id) on delete cascade,
  status text not null default 'DRAFT' check (status in ('DRAFT','READY','LIVE','SOLD','WITHDRAWN')),
  -- o que o humano deu (as 3 batidas + a linha/áudio)
  intake_line text,                 -- a linha digitada ou a transcrição do áudio
  intake_audio_path text,           -- o áudio no bucket listing-photos (se houve)
  condition text check (condition in ('NEW','LIKE_NEW','GOOD','FAIR','FOR_PARTS')),
  size_class text check (size_class in ('SMALL','MEDIUM','LARGE','FREIGHT')),
  location_bin text,
  photos jsonb not null default '[]'::jsonb,   -- [{path, order}] no bucket listing-photos
  -- o que a IA escreveu (editável na tela de OK)
  title text, description text, brand text, mpn text, fitment text, category_marketplace text, ebay_category_id text,
  weight_lb numeric, box text,
  ask_price numeric, price_floor numeric, price_rule text,
  ai_meta jsonb not null default '{}'::jsonb,  -- modelo, comparáveis do eBay (mediana, faixa, amostra), confiança, avisos
  ok_at timestamptz, ok_by text,               -- o OK humano: sem ele nada sai de DRAFT
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists inventory_listings_status_idx on inventory_listings (status);

create table if not exists listing_channels (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references inventory_listings(id) on delete cascade,
  channel text not null check (channel in ('EBAY','STORE','META_CATALOG','FB_MARKETPLACE')),
  status text not null default 'QUEUED' check (status in ('QUEUED','LIVE','ENDED','SOLD','ERROR')),
  external_id text, url text, listed_at timestamptz, ended_at timestamptz, last_error text,
  created_at timestamptz not null default now(),
  unique (listing_id, channel)
);

alter table inventory_listings enable row level security;
alter table listing_channels enable row level security;
drop policy if exists inventory_listings_staff on inventory_listings;
create policy inventory_listings_staff on inventory_listings for all to authenticated using (true) with check (true);
drop policy if exists listing_channels_staff on listing_channels;
create policy listing_channels_staff on listing_channels for all to authenticated using (true) with check (true);
grant select on public.inventory_listings to anon;
grant select, insert, update, delete on public.inventory_listings to authenticated;
grant select, insert, update, delete on public.inventory_listings to service_role;
grant select on public.listing_channels to anon;
grant select, insert, update, delete on public.listing_channels to authenticated;
grant select, insert, update, delete on public.listing_channels to service_role;

-- fotos do anúncio: bucket PÚBLICO (são fotos de produto, vão para a loja e os anúncios); a tela (login) envia
insert into storage.buckets (id, name, public) values ('listing-photos', 'listing-photos', true) on conflict (id) do nothing;
drop policy if exists listing_photos_upload on storage.objects;
create policy listing_photos_upload on storage.objects for insert to authenticated with check (bucket_id = 'listing-photos');
drop policy if exists listing_photos_read on storage.objects;
create policy listing_photos_read on storage.objects for select using (bucket_id = 'listing-photos');

-- os interruptores dos canais, TODOS desligados ao nascer (ligar = Márcio)
insert into app_settings (key, value, updated_by, note) values
  ('market.channel.store', 'false'::jsonb, 'app-dev-2', 'MARKETPLACE: loja gz28us.com/shop (fase 2)'),
  ('market.channel.fb_marketplace', 'false'::jsonb, 'app-dev-2', 'MARKETPLACE: fila do FB Marketplace (fase 2)'),
  ('market.channel.meta_catalog', 'false'::jsonb, 'app-dev-2', 'MARKETPLACE: catálogo Meta (fase 3)'),
  ('market.channel.ebay', 'false'::jsonb, 'app-dev-2', 'MARKETPLACE: eBay como canal — FORA por ora (Márcio 28/11: sem SSN)')
on conflict (key) do nothing;
