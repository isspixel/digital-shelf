-- =====================================================================
-- Digital Shelf · 0003 · Row-level security and grants
-- Model: signed-in users get SELECT only, filtered by RLS to their companies.
-- All writes go through SECURITY DEFINER functions (0002), which check roles.
-- anon may execute only the token-scoped device functions.
-- Secrets (device_pairing_codes, device_credentials) are never readable by clients.
-- =====================================================================

-- 1. Start from zero: no direct table privileges for client roles.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

-- 2. Enable RLS on every table in the public schema.
alter table companies enable row level security;
alter table memberships enable row level security;
alter table profiles enable row level security;
alter table stores enable row level security;
alter table aisles enable row level security;
alter table shelves enable row level security;
alter table products enable row level security;
alter table product_price_changes enable row level security;
alter table promotions enable row level security;
alter table displays enable row level security;
alter table display_positions enable row level security;
alter table published_configs enable row level security;
alter table device_pairing_codes enable row level security;
alter table device_credentials enable row level security;
alter table audit_events enable row level security;

-- 3. Read policies for signed-in members. Helper functions are SECURITY DEFINER,
--    so policies do not recurse into the memberships policy.
create policy companies_read on companies for select to authenticated
  using (is_company_member(id) or is_super_admin());

create policy memberships_read on memberships for select to authenticated
  using (user_id = auth.uid() or is_super_admin()
         or has_company_role(company_id, array['retailer_owner']::app_role[]));

create policy profiles_read on profiles for select to authenticated
  using (user_id = auth.uid() or is_super_admin() or exists (
    select 1 from memberships m
    where m.user_id = profiles.user_id and m.company_id is not null and is_company_member(m.company_id)));

create policy stores_read on stores for select to authenticated
  using (is_company_member(company_id) or is_super_admin());
create policy aisles_read on aisles for select to authenticated
  using (is_company_member(company_id) or is_super_admin());
create policy shelves_read on shelves for select to authenticated
  using (is_company_member(company_id) or is_super_admin());
create policy products_read on products for select to authenticated
  using (is_company_member(company_id) or is_super_admin());
create policy price_changes_read on product_price_changes for select to authenticated
  using (is_company_member(company_id) or is_super_admin());
create policy promotions_read on promotions for select to authenticated
  using (is_company_member(company_id) or is_super_admin());
create policy displays_read on displays for select to authenticated
  using (is_company_member(company_id) or is_super_admin());
create policy positions_read on display_positions for select to authenticated
  using (is_company_member(company_id) or is_super_admin());
create policy configs_read on published_configs for select to authenticated
  using (is_company_member(company_id) or is_super_admin());
create policy audit_read on audit_events for select to authenticated
  using (is_company_member(company_id) or is_super_admin());

-- device_pairing_codes and device_credentials: no policies and no grants for clients.

-- 4. Grants: SELECT only, for signed-in users. RLS still filters every row.
grant usage on schema public to anon, authenticated;
grant select on companies, memberships, profiles, stores, aisles, shelves, products,
  product_price_changes, promotions, displays, display_positions, published_configs, audit_events
  to authenticated;

-- 5. Functions: remove the default PUBLIC execute right from everything, then grant back explicitly.
revoke execute on all functions in schema public from public, anon, authenticated;

-- Helpers used inside RLS policies must be callable by signed-in users.
grant execute on function is_super_admin() to authenticated;
grant execute on function has_company_role(uuid, app_role[]) to authenticated;
grant execute on function is_company_member(uuid) to authenticated;

-- Write API (each function re-checks the caller's role internally).
grant execute on function
  create_company(text, text, uuid),
  set_member_role(uuid, uuid, app_role),
  create_store(uuid, text, text),
  create_aisle(uuid, text, text),
  create_shelf(uuid, text, int),
  create_product(uuid, text, text, text, text, int, text),
  update_product(uuid, text, text, text, text, text),
  set_product_archived(uuid, boolean),
  request_price_change(uuid, int),
  cancel_price_change(uuid),
  publish_price_change(uuid),
  create_promotion(uuid, int, timestamptz, timestamptz),
  publish_promotion(uuid),
  cancel_promotion(uuid),
  register_display(uuid, text, int, int, int, uuid, boolean),
  create_pairing_code(uuid),
  reassign_display(uuid, uuid, uuid),
  revoke_display(uuid),
  save_layout_draft(uuid, jsonb),
  publish_layout(uuid)
  to authenticated;

-- Device API: the only functions available to the anon role. Each takes a bearer token or pairing code.
grant execute on function
  pair_device(text, text),
  device_get_config(text),
  device_heartbeat(text),
  device_ack(text, int)
  to anon, authenticated;

-- 6. Make sure future tables do not inherit broad privileges silently.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
