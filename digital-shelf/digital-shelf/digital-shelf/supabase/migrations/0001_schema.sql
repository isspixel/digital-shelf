-- =====================================================================
-- Digital Shelf · 0001 · Schema
-- Multi-tenant: every tenant row carries company_id. Writes happen only through
-- security-definer functions (0002). RLS and grants are in 0003.
-- Money is stored as integer centimes (1 MAD = 100 centimes).
-- =====================================================================
create extension if not exists pgcrypto;

create type app_role as enum ('super_admin', 'retailer_owner', 'retailer_manager', 'retailer_viewer');

create table companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,40}$'),
  currency text not null default 'MAD' check (currency = 'MAD'),
  created_at timestamptz not null default now()
);

-- company_id is NULL only for platform super admins.
create table memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  company_id uuid references companies(id) on delete cascade,
  role app_role not null,
  created_at timestamptz not null default now(),
  check ((role = 'super_admin') = (company_id is null))
);
create unique index memberships_unique on memberships (user_id, coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid));

create table profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 120),
  email text not null default ''
);

create table stores (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 120),
  city text not null default '',
  created_at timestamptz not null default now(),
  unique (company_id, name)
);

create table aisles (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  store_id uuid not null references stores(id) on delete cascade,
  code text not null check (code ~ '^[A-Z0-9-]{1,8}$'),
  name text not null default '',
  unique (store_id, code)
);

create table shelves (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  aisle_id uuid not null references aisles(id) on delete cascade,
  name text not null,
  level int not null check (level between 1 and 10)
);

create table products (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  sku text not null check (sku ~ '^[A-Z0-9][A-Z0-9-]{1,31}$'),
  barcode text check (barcode is null or barcode ~ '^[0-9]{8}$|^[0-9]{12,14}$'),
  name text not null check (char_length(name) between 2 and 120),
  category text not null,
  price_cents integer not null check (price_cents > 0 and price_cents <= 100000000),
  image_path text,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Duplicate SKUs are rejected per company among active products.
create unique index products_sku_active on products (company_id, sku) where archived = false;

create table product_price_changes (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  old_cents integer not null check (old_cents > 0),
  new_cents integer not null check (new_cents > 0 and new_cents <= 100000000),
  status text not null default 'draft' check (status in ('draft', 'published', 'cancelled')),
  requested_by uuid not null references auth.users(id),
  requested_at timestamptz not null default now(),
  published_by uuid references auth.users(id),
  published_at timestamptz,
  cancelled_at timestamptz
);
create unique index price_one_draft on product_price_changes (product_id) where status = 'draft';

create table promotions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  promo_cents integer not null check (promo_cents > 0),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'draft' check (status in ('draft', 'published', 'cancelled')),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  published_at timestamptz,
  check (ends_at > starts_at)
);

create table displays (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  store_id uuid not null references stores(id) on delete cascade,
  shelf_id uuid references shelves(id) on delete set null,
  name text not null check (char_length(name) between 1 and 120),
  device_code text not null unique,
  width_px int not null check (width_px between 320 and 16000),
  height_px int not null check (height_px between 120 and 4000),
  units int not null check (units between 4 and 48),
  show_names boolean not null default true,
  config_version int not null default 0,
  layout_published_at timestamptz,
  paired_at timestamptz,
  revoked_at timestamptz,
  last_heartbeat_at timestamptz,
  last_ack_version int,
  last_ack_at timestamptz,
  created_at timestamptz not null default now()
);

-- Draft and published layouts live in the same table, distinguished by `layout`.
create table display_positions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  display_id uuid not null references displays(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  layout text not null check (layout in ('draft', 'published')),
  position int not null check (position >= 0),
  width_units int not null check (width_units between 1 and 12),
  unique (display_id, layout, product_id),
  unique (display_id, layout, position) deferrable initially deferred
);

-- Published configurations are append-only; a new version is a new row.
create table published_configs (
  display_id uuid not null references displays(id) on delete cascade,
  company_id uuid not null references companies(id) on delete cascade,
  version int not null check (version >= 1),
  content_hash text not null,
  payload jsonb not null,
  published_at timestamptz not null default now(),
  primary key (display_id, version)
);

-- One-time pairing codes. Only the SHA-256 hash of the code is stored.
create table device_pairing_codes (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  display_id uuid not null references displays(id) on delete cascade,
  code_hash bytea not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

-- Device credentials: only the SHA-256 hash of the bearer token is stored.
create table device_credentials (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  display_id uuid not null references displays(id) on delete cascade,
  token_hash bytea not null unique,
  label text not null default '',
  created_at timestamptz not null default now(),
  last_seen_at timestamptz,
  revoked_at timestamptz
);

create table audit_events (
  id bigint generated always as identity primary key,
  company_id uuid references companies(id) on delete cascade,
  actor_id uuid,
  actor_name text not null default 'system',
  action text not null,
  entity_type text not null,
  entity_id text not null,
  summary text not null,
  created_at timestamptz not null default now()
);

-- Indexes for tenant-scoped queries and realtime refetches.
create index stores_company_idx on stores (company_id);
create index aisles_company_idx on aisles (company_id);
create index shelves_company_idx on shelves (company_id);
create index products_company_idx on products (company_id);
create index price_changes_company_idx on product_price_changes (company_id);
create index promotions_company_idx on promotions (company_id, product_id);
create index displays_company_idx on displays (company_id);
create index positions_display_idx on display_positions (display_id, layout);
create index audit_company_idx on audit_events (company_id, created_at desc);
create index memberships_company_idx on memberships (company_id);

-- Immutable audit trail: no UPDATE or DELETE, even for table owners using normal SQL.
create or replace function forbid_audit_change() returns trigger language plpgsql as $$
begin
  raise exception 'audit_events is append-only' using errcode = '42501';
end $$;
create trigger audit_no_update before update or delete on audit_events
  for each row execute function forbid_audit_change();
