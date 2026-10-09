-- =====================================================================
-- Digital Shelf · 0002 · Authorization helpers and business functions
-- Every write is a SECURITY DEFINER function that checks the caller's role.
-- Functions run with the owner's privileges, so they must validate everything.
-- =====================================================================

-- ---------- Authorization helpers ----------
create or replace function is_super_admin() returns boolean
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select exists (select 1 from memberships m where m.user_id = auth.uid() and m.role = 'super_admin');
$$;

create or replace function has_company_role(p_company uuid, p_roles app_role[]) returns boolean
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select is_super_admin() or exists (
    select 1 from memberships m
    where m.user_id = auth.uid() and m.company_id = p_company and m.role = any (p_roles));
$$;

create or replace function is_company_member(p_company uuid) returns boolean
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select has_company_role(p_company, array['retailer_owner','retailer_manager','retailer_viewer']::app_role[]);
$$;

create or replace function assert_writer(p_company uuid) returns void
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
begin
  if p_company is null or not has_company_role(p_company, array['retailer_owner','retailer_manager']::app_role[]) then
    raise exception 'forbidden: write access required' using errcode = '42501';
  end if;
end $$;

create or replace function assert_owner(p_company uuid) returns void
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
begin
  if p_company is null or not has_company_role(p_company, array['retailer_owner']::app_role[]) then
    raise exception 'forbidden: owner access required' using errcode = '42501';
  end if;
end $$;

create or replace function current_actor_name() returns text
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select coalesce((select p.display_name from profiles p where p.user_id = auth.uid()), 'system');
$$;

create or replace function write_audit(p_company uuid, p_action text, p_type text, p_id text, p_summary text)
returns void language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  insert into audit_events(company_id, actor_id, actor_name, action, entity_type, entity_id, summary)
  values (p_company, auth.uid(), current_actor_name(), p_action, p_type, p_id, left(p_summary, 300));
end $$;

-- ---------- Validation helpers ----------
create or replace function is_valid_gtin(p_code text) returns boolean
language plpgsql immutable as $$
declare
  v_sum int := 0; v_i int; v_len int; v_digit int; v_check int;
begin
  if p_code is null or p_code !~ '^[0-9]{8}$|^[0-9]{12,14}$' then return false; end if;
  v_len := length(p_code);
  v_check := substr(p_code, v_len, 1)::int;
  for v_i in 1..v_len - 1 loop
    v_digit := substr(p_code, v_len - v_i, 1)::int;   -- digits right-to-left, excluding the check digit
    v_sum := v_sum + v_digit * (case when v_i % 2 = 1 then 3 else 1 end);
  end loop;
  return (10 - (v_sum % 10)) % 10 = v_check;
end $$;

create or replace function product_categories() returns text[]
language sql immutable as $$
  select array['Fresh Produce','Dairy','Bakery','Meat & Fish','Pantry','Beverages','Household','Personal Care']::text[];
$$;

create or replace function validate_product_fields(p_sku text, p_barcode text, p_name text, p_category text, p_price int)
returns void language plpgsql immutable as $$
begin
  if p_sku is null or p_sku !~ '^[A-Z0-9][A-Z0-9-]{1,31}$' then raise exception 'invalid_input: SKU must be 2–32 letters, digits or hyphens'; end if;
  if p_name is null or char_length(trim(p_name)) < 2 or char_length(trim(p_name)) > 120 then raise exception 'invalid_input: name must be 2–120 characters'; end if;
  if p_barcode is not null and p_barcode <> '' and not is_valid_gtin(p_barcode) then raise exception 'invalid_input: barcode failed GTIN check'; end if;
  if not (p_category = any (product_categories())) then raise exception 'invalid_input: unknown category'; end if;
  if p_price is null or p_price <= 0 or p_price > 100000000 then raise exception 'invalid_input: price must be greater than 0 and at most 1,000,000 MAD'; end if;
end $$;

-- ---------- Companies and team ----------
create or replace function create_company(p_name text, p_slug text, p_owner uuid default null)
returns uuid language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_id uuid;
begin
  if not is_super_admin() then raise exception 'forbidden: platform operators only' using errcode = '42501'; end if;
  if char_length(trim(p_name)) < 2 then raise exception 'invalid_input: company name required'; end if;
  insert into companies(name, slug) values (trim(p_name), lower(trim(p_slug))) returning id into v_id;
  if p_owner is not null then
    insert into memberships(user_id, company_id, role) values (p_owner, v_id, 'retailer_owner');
  end if;
  perform write_audit(v_id, 'company.created', 'company', v_id::text, 'Created company ' || trim(p_name));
  return v_id;
end $$;

create or replace function set_member_role(p_company uuid, p_user uuid, p_role app_role)
returns void language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_old app_role; v_owners int;
begin
  perform assert_owner(p_company);
  if p_role = 'super_admin' then raise exception 'forbidden: super-admin cannot be granted here' using errcode = '42501'; end if;
  select role into v_old from memberships where user_id = p_user and company_id = p_company;
  if v_old is null then raise exception 'not_found: member is not in this company'; end if;
  if v_old = 'retailer_owner' and p_role <> 'retailer_owner' then
    select count(*) into v_owners from memberships where company_id = p_company and role = 'retailer_owner';
    if v_owners <= 1 then raise exception 'invalid_input: a company must keep at least one owner'; end if;
  end if;
  update memberships set role = p_role where user_id = p_user and company_id = p_company;
  perform write_audit(p_company, 'permission.changed', 'member', p_user::text, 'Role ' || v_old || ' → ' || p_role);
end $$;

-- ---------- Stores, aisles, shelves ----------
create or replace function create_store(p_company uuid, p_name text, p_city text)
returns uuid language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_id uuid;
begin
  perform assert_writer(p_company);
  if char_length(trim(p_name)) < 2 then raise exception 'invalid_input: store name required'; end if;
  insert into stores(company_id, name, city) values (p_company, trim(p_name), coalesce(trim(p_city), ''))
  returning id into v_id;
  perform write_audit(p_company, 'store.created', 'store', v_id::text, 'Created store ' || trim(p_name));
  return v_id;
exception when unique_violation then
  raise exception 'invalid_input: a store with this name already exists';
end $$;

create or replace function create_aisle(p_store uuid, p_code text, p_name text)
returns uuid language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_company uuid; v_id uuid; v_code text := upper(trim(p_code));
begin
  select company_id into v_company from stores where id = p_store;
  perform assert_writer(v_company);
  if v_code !~ '^[A-Z0-9-]{1,8}$' then raise exception 'invalid_input: aisle code 1–8 letters or digits'; end if;
  insert into aisles(company_id, store_id, code, name)
  values (v_company, p_store, v_code, coalesce(nullif(trim(p_name), ''), 'Aisle ' || v_code))
  returning id into v_id;
  perform write_audit(v_company, 'aisle.created', 'aisle', v_id::text, 'Created aisle ' || v_code);
  return v_id;
exception when unique_violation then
  raise exception 'invalid_input: aisle code already exists in this store';
end $$;

create or replace function create_shelf(p_aisle uuid, p_name text, p_level int)
returns uuid language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_company uuid; v_id uuid;
begin
  select company_id into v_company from aisles where id = p_aisle;
  perform assert_writer(v_company);
  if p_level is null or p_level < 1 or p_level > 10 then raise exception 'invalid_input: level must be 1–10'; end if;
  insert into shelves(company_id, aisle_id, name, level)
  values (v_company, p_aisle, coalesce(nullif(trim(p_name), ''), 'Shelf ' || p_level), p_level)
  returning id into v_id;
  perform write_audit(v_company, 'shelf.created', 'shelf', v_id::text, 'Created shelf level ' || p_level);
  return v_id;
end $$;

-- ---------- Products ----------
create or replace function create_product(p_company uuid, p_sku text, p_barcode text, p_name text,
  p_category text, p_price_cents int, p_image_path text default null)
returns uuid language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_id uuid; v_sku text := upper(trim(p_sku));
begin
  perform assert_writer(p_company);
  perform validate_product_fields(v_sku, p_barcode, p_name, p_category, p_price_cents);
  insert into products(company_id, sku, barcode, name, category, price_cents, image_path)
  values (p_company, v_sku, nullif(p_barcode, ''), trim(p_name), p_category, p_price_cents, nullif(p_image_path, ''))
  returning id into v_id;
  perform write_audit(p_company, 'product.created', 'product', v_id::text, 'Created ' || v_sku || ' · ' || trim(p_name));
  return v_id;
exception when unique_violation then
  raise exception 'invalid_input: SKU % already exists', v_sku;
end $$;

create or replace function update_product(p_id uuid, p_sku text, p_barcode text, p_name text,
  p_category text, p_image_path text default null)
returns void language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_company uuid; v_sku text := upper(trim(p_sku)); v_price int;
begin
  select company_id, price_cents into v_company, v_price from products where id = p_id;
  perform assert_writer(v_company);
  -- Price is intentionally not updatable here: it changes only through request/publish_price_change.
  perform validate_product_fields(v_sku, p_barcode, p_name, p_category, v_price);
  update products set sku = v_sku, barcode = nullif(p_barcode, ''), name = trim(p_name), category = p_category,
    image_path = coalesce(nullif(p_image_path, ''), image_path), updated_at = now()
  where id = p_id;
  perform write_audit(v_company, 'product.updated', 'product', p_id::text, 'Updated ' || v_sku);
  perform refresh_company_configs(v_company);
exception when unique_violation then
  raise exception 'invalid_input: SKU % already exists', v_sku;
end $$;

create or replace function set_product_archived(p_id uuid, p_archived boolean)
returns void language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_company uuid; v_sku text;
begin
  select company_id, sku into v_company, v_sku from products where id = p_id;
  perform assert_writer(v_company);
  begin
    update products set archived = p_archived, updated_at = now() where id = p_id;
  exception when unique_violation then
    raise exception 'invalid_input: SKU % is already in use by an active product', v_sku;
  end;
  if p_archived then
    -- Archived products leave every draft layout; published layouts drop them on the next refresh.
    delete from display_positions where product_id = p_id and layout = 'draft';
  end if;
  perform write_audit(v_company, case when p_archived then 'product.archived' else 'product.restored' end,
    'product', p_id::text, (case when p_archived then 'Archived ' else 'Restored ' end) || v_sku);
  perform refresh_company_configs(v_company);
end $$;

-- ---------- Pricing (draft → publish) ----------
create or replace function request_price_change(p_product uuid, p_new_cents int)
returns uuid language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_company uuid; v_old int; v_archived boolean; v_id uuid;
begin
  select company_id, price_cents, archived into v_company, v_old, v_archived from products where id = p_product;
  perform assert_writer(v_company);
  if v_archived then raise exception 'invalid_input: archived products cannot be re-priced'; end if;
  if p_new_cents is null or p_new_cents <= 0 or p_new_cents > 100000000 then raise exception 'invalid_input: invalid price'; end if;
  if p_new_cents = v_old then raise exception 'invalid_input: the new price equals the current price'; end if;
  update product_price_changes set status = 'cancelled', cancelled_at = now()
  where product_id = p_product and status = 'draft';
  insert into product_price_changes(company_id, product_id, old_cents, new_cents, requested_by)
  values (v_company, p_product, v_old, p_new_cents, auth.uid()) returning id into v_id;
  perform write_audit(v_company, 'price.draft_saved', 'product', p_product::text,
    'Draft price: ' || v_old || ' → ' || p_new_cents || ' centimes');
  return v_id;
end $$;

create or replace function cancel_price_change(p_change uuid) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_company uuid; v_status text;
begin
  select company_id, status into v_company, v_status from product_price_changes where id = p_change;
  perform assert_writer(v_company);
  if v_status <> 'draft' then raise exception 'invalid_input: only drafts can be cancelled'; end if;
  update product_price_changes set status = 'cancelled', cancelled_at = now() where id = p_change;
  perform write_audit(v_company, 'price.draft_cancelled', 'price_change', p_change::text, 'Cancelled draft price change');
end $$;

create or replace function publish_price_change(p_change uuid) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_company uuid; v_product uuid; v_old int; v_new int; v_status text; v_sku text; v_current int; v_archived boolean;
begin
  select c.company_id, c.product_id, c.old_cents, c.new_cents, c.status, p.sku, p.price_cents, p.archived
    into v_company, v_product, v_old, v_new, v_status, v_sku, v_current, v_archived
  from product_price_changes c join products p on p.id = c.product_id where c.id = p_change;
  perform assert_writer(v_company);
  if v_status <> 'draft' then raise exception 'invalid_input: only drafts can be published'; end if;
  if v_archived then raise exception 'invalid_input: product is archived'; end if;
  if v_current <> v_old then raise exception 'invalid_input: the price changed since this draft was created; please recreate it'; end if;
  update products set price_cents = v_new, updated_at = now() where id = v_product;
  update product_price_changes set status = 'published', published_at = now(), published_by = auth.uid() where id = p_change;
  perform write_audit(v_company, 'price.published', 'product', v_product::text,
    'Published ' || v_sku || ': ' || v_old || ' → ' || v_new || ' centimes');
  perform refresh_company_configs(v_company);
end $$;

-- ---------- Promotions ----------
create or replace function create_promotion(p_product uuid, p_promo_cents int, p_starts timestamptz, p_ends timestamptz)
returns uuid language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_company uuid; v_price int; v_archived boolean; v_id uuid;
begin
  select company_id, price_cents, archived into v_company, v_price, v_archived from products where id = p_product;
  perform assert_writer(v_company);
  if v_archived then raise exception 'invalid_input: archived products cannot be promoted'; end if;
  if p_promo_cents is null or p_promo_cents <= 0 or p_promo_cents >= v_price then
    raise exception 'invalid_input: promotional price must be greater than 0 and lower than the standard price';
  end if;
  if p_ends <= p_starts then raise exception 'invalid_input: end must be after start'; end if;
  if p_ends <= now() then raise exception 'invalid_input: end must be in the future'; end if;
  -- Serialise promotion writes per product so two requests cannot both pass the overlap check.
  perform pg_advisory_xact_lock(hashtextextended(p_product::text, 0));
  if exists (select 1 from promotions x where x.product_id = p_product and x.status <> 'cancelled'
             and x.starts_at < p_ends and p_starts < x.ends_at) then
    raise exception 'invalid_input: this product already has a promotion in that period';
  end if;
  insert into promotions(company_id, product_id, promo_cents, starts_at, ends_at, created_by)
  values (v_company, p_product, p_promo_cents, p_starts, p_ends, auth.uid()) returning id into v_id;
  perform write_audit(v_company, 'promotion.draft_saved', 'promotion', v_id::text, 'Draft promotion at ' || p_promo_cents || ' centimes');
  return v_id;
end $$;

create or replace function publish_promotion(p_promo uuid) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_company uuid; v_status text; v_promo int; v_price int; v_ends timestamptz;
begin
  select pr.company_id, pr.status, pr.promo_cents, pr.ends_at, p.price_cents
    into v_company, v_status, v_promo, v_ends, v_price
  from promotions pr join products p on p.id = pr.product_id where pr.id = p_promo;
  perform assert_writer(v_company);
  if v_status <> 'draft' then raise exception 'invalid_input: only drafts can be published'; end if;
  if v_ends <= now() then raise exception 'invalid_input: this promotion has already ended'; end if;
  if v_promo >= v_price then raise exception 'invalid_input: promotional price is no longer below the standard price'; end if;
  update promotions set status = 'published', published_at = now() where id = p_promo;
  perform write_audit(v_company, 'promotion.published', 'promotion', p_promo::text, 'Published promotion');
  perform refresh_company_configs(v_company);
end $$;

create or replace function cancel_promotion(p_promo uuid) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_company uuid;
begin
  select company_id into v_company from promotions where id = p_promo;
  perform assert_writer(v_company);
  update promotions set status = 'cancelled' where id = p_promo and status <> 'cancelled';
  perform write_audit(v_company, 'promotion.cancelled', 'promotion', p_promo::text, 'Cancelled promotion');
  perform refresh_company_configs(v_company);
end $$;

-- ---------- Displays ----------
create or replace function gen_pairing_code() returns text
language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
declare v_alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; v_out text := ''; v_i int;
begin
  -- 32-symbol alphabet without look-alike characters; 10 symbols give about 50 bits of entropy.
  for v_i in 1..10 loop
    v_out := v_out || substr(v_alphabet, 1 + (get_byte(gen_random_bytes(1), 0) % 32), 1);
  end loop;
  return v_out;
end $$;

create or replace function register_display(p_store uuid, p_name text, p_width int, p_height int,
  p_units int, p_shelf uuid default null, p_show_names boolean default true)
returns jsonb language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_company uuid; v_id uuid; v_code text; v_device text;
begin
  select company_id into v_company from stores where id = p_store;
  perform assert_writer(v_company);
  if char_length(trim(p_name)) < 1 then raise exception 'invalid_input: display name required'; end if;
  if p_width not between 320 and 16000 or p_height not between 120 and 4000 then raise exception 'invalid_input: resolution out of range'; end if;
  if p_units not between 4 and 48 then raise exception 'invalid_input: layout units must be 4–48'; end if;
  if p_shelf is not null and not exists (
    select 1 from shelves s join aisles a on a.id = s.aisle_id where s.id = p_shelf and a.store_id = p_store) then
    raise exception 'invalid_input: shelf does not belong to this store';
  end if;
  v_device := 'DS-' || upper(substr(encode(gen_random_bytes(4), 'hex'), 1, 6));
  insert into displays(company_id, store_id, shelf_id, name, device_code, width_px, height_px, units, show_names)
  values (v_company, p_store, p_shelf, trim(p_name), v_device, p_width, p_height, p_units, coalesce(p_show_names, true))
  returning id into v_id;
  v_code := gen_pairing_code();
  insert into device_pairing_codes(company_id, display_id, code_hash, expires_at)
  values (v_company, v_id, digest(v_code, 'sha256'), now() + interval '15 minutes');
  perform write_audit(v_company, 'device.registered', 'display', v_id::text,
    'Registered display ' || trim(p_name) || ' (' || v_device || ')');
  return jsonb_build_object('display_id', v_id, 'pairing_code', v_code, 'expires_at', now() + interval '15 minutes');
end $$;

-- Issues a new one-time pairing code (e.g. the first code expired, or the device was replaced).
create or replace function create_pairing_code(p_display uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_company uuid; v_revoked timestamptz; v_code text;
begin
  select company_id, revoked_at into v_company, v_revoked from displays where id = p_display;
  perform assert_writer(v_company);
  if v_revoked is not null then raise exception 'invalid_input: display is revoked'; end if;
  update device_pairing_codes set expires_at = now() where display_id = p_display and used_at is null;
  v_code := gen_pairing_code();
  insert into device_pairing_codes(company_id, display_id, code_hash, expires_at)
  values (v_company, p_display, digest(v_code, 'sha256'), now() + interval '15 minutes');
  return jsonb_build_object('pairing_code', v_code, 'expires_at', now() + interval '15 minutes');
end $$;

create or replace function reassign_display(p_display uuid, p_store uuid, p_shelf uuid default null)
returns void language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_company uuid; v_store_company uuid;
begin
  select company_id into v_company from displays where id = p_display;
  perform assert_owner(v_company);
  select company_id into v_store_company from stores where id = p_store;
  if v_store_company is distinct from v_company then
    raise exception 'forbidden: store belongs to another company' using errcode = '42501';
  end if;
  if p_shelf is not null and not exists (
    select 1 from shelves s join aisles a on a.id = s.aisle_id where s.id = p_shelf and a.store_id = p_store) then
    raise exception 'invalid_input: shelf does not belong to the selected store';
  end if;
  update displays set store_id = p_store, shelf_id = p_shelf where id = p_display and revoked_at is null;
  perform write_audit(v_company, 'device.reassigned', 'display', p_display::text, 'Reassigned display');
end $$;

create or replace function revoke_display(p_display uuid) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_company uuid;
begin
  select company_id into v_company from displays where id = p_display;
  perform assert_owner(v_company);
  update displays set revoked_at = now() where id = p_display and revoked_at is null;
  update device_credentials set revoked_at = now() where display_id = p_display and revoked_at is null;
  update device_pairing_codes set expires_at = now() where display_id = p_display and used_at is null;
  perform write_audit(v_company, 'device.revoked', 'display', p_display::text, 'Revoked display and its device credentials');
end $$;

-- Replaces the draft layout. p_items = [{"product_id": "...", "width_units": 4}, ...] left to right.
create or replace function save_layout_draft(p_display uuid, p_items jsonb) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_company uuid; v_units int; v_revoked timestamptz; v_total int; v_count int;
begin
  select company_id, units, revoked_at into v_company, v_units, v_revoked from displays where id = p_display;
  perform assert_writer(v_company);
  if v_revoked is not null then raise exception 'invalid_input: display is revoked'; end if;
  if jsonb_typeof(p_items) <> 'array' then raise exception 'invalid_input: items must be an array'; end if;
  v_count := jsonb_array_length(p_items);
  if v_count > 24 then raise exception 'invalid_input: at most 24 products per display'; end if;
  if exists (select 1 from jsonb_array_elements(p_items) i
             where (i->>'width_units')::int not between 1 and 12) then
    raise exception 'invalid_input: section widths must be 1–12 units';
  end if;
  select coalesce(sum((i->>'width_units')::int), 0) into v_total from jsonb_array_elements(p_items) i;
  if v_total > v_units then raise exception 'invalid_input: layout uses % units but the display has %', v_total, v_units; end if;
  if exists (select 1 from jsonb_array_elements(p_items) i
             where not exists (select 1 from products p where p.id = (i->>'product_id')::uuid
                               and p.company_id = v_company and p.archived = false)) then
    raise exception 'invalid_input: a product is unknown, archived, or belongs to another company';
  end if;
  if (select count(distinct i->>'product_id') from jsonb_array_elements(p_items) i) <> v_count then
    raise exception 'invalid_input: the same product appears twice';
  end if;
  delete from display_positions where display_id = p_display and layout = 'draft';
  insert into display_positions(company_id, display_id, product_id, layout, position, width_units)
  select v_company, p_display, (i.value->>'product_id')::uuid, 'draft', (i.ordinality - 1)::int, (i.value->>'width_units')::int
  from jsonb_array_elements(p_items) with ordinality as i(value, ordinality);
end $$;

create or replace function publish_layout(p_display uuid) returns int
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_company uuid; v_units int; v_revoked timestamptz; v_count int; v_total int; v_version int; v_name text;
begin
  select company_id, units, revoked_at, name into v_company, v_units, v_revoked, v_name from displays where id = p_display;
  perform assert_writer(v_company);
  if v_revoked is not null then raise exception 'invalid_input: display is revoked'; end if;
  select count(*), coalesce(sum(width_units), 0) into v_count, v_total
  from display_positions where display_id = p_display and layout = 'draft';
  if v_count = 0 then raise exception 'invalid_input: add at least one product before publishing'; end if;
  if v_total > v_units then raise exception 'invalid_input: layout uses % units but the display has %', v_total, v_units; end if;
  if exists (select 1 from display_positions dp join products p on p.id = dp.product_id
             where dp.display_id = p_display and dp.layout = 'draft' and p.archived) then
    raise exception 'invalid_input: remove archived products before publishing';
  end if;
  delete from display_positions where display_id = p_display and layout = 'published';
  insert into display_positions(company_id, display_id, product_id, layout, position, width_units)
  select company_id, display_id, product_id, 'published', position, width_units
  from display_positions where display_id = p_display and layout = 'draft';
  update displays set layout_published_at = now() where id = p_display;
  perform write_audit(v_company, 'layout.published', 'display', p_display::text,
    'Published layout for ' || v_name || ' (' || v_count || ' products)');
  perform refresh_display_config(p_display);
  select config_version into v_version from displays where id = p_display;
  return v_version;
end $$;

-- Display-facing payload: published, non-archived products plus their currently published promotion.
create or replace function build_display_payload(p_display uuid) returns jsonb
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select jsonb_build_object(
    'units', d.units,
    'showNames', d.show_names,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
          'productId', p.id,
          'name', p.name,
          'sku', p.sku,
          'imagePath', p.image_path,
          'standardCents', p.price_cents,
          'promo', case when pr.id is null then null else
                     jsonb_build_object('cents', pr.promo_cents, 'startsAt', pr.starts_at, 'endsAt', pr.ends_at) end,
          'widthUnits', dp.width_units
        ) order by dp.position)
      from display_positions dp
      join products p on p.id = dp.product_id and p.archived = false
      left join lateral (
        select x.id, x.promo_cents, x.starts_at, x.ends_at from promotions x
        where x.product_id = p.id and x.status = 'published' and x.ends_at > now() and x.promo_cents < p.price_cents
        order by x.starts_at limit 1
      ) pr on true
      where dp.display_id = d.id and dp.layout = 'published'
    ), '[]'::jsonb))
  from displays d
  where d.id = p_display;
$$;

-- Creates a new published configuration version only when the content actually changed.
create or replace function refresh_display_config(p_display uuid) returns boolean
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_company uuid; v_revoked timestamptz; v_published timestamptz; v_payload jsonb; v_hash text; v_last_hash text; v_last_version int;
begin
  select company_id, revoked_at, layout_published_at into v_company, v_revoked, v_published from displays where id = p_display;
  if v_revoked is not null then return false; end if;
  -- A display with no published layout has no configuration yet (device sees version 0).
  if v_published is null then return false; end if;
  v_payload := build_display_payload(p_display);
  if v_payload is null then return false; end if;
  v_hash := md5(v_payload::text);
  select content_hash, version into v_last_hash, v_last_version
  from published_configs where display_id = p_display order by version desc limit 1;
  if v_last_hash is not null and v_last_hash = v_hash then return false; end if;
  insert into published_configs(display_id, company_id, version, content_hash, payload)
  values (p_display, v_company, coalesce(v_last_version, 0) + 1, v_hash, v_payload);
  update displays set config_version = coalesce(v_last_version, 0) + 1 where id = p_display;
  return true;
end $$;

create or replace function refresh_company_configs(p_company uuid) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare r record;
begin
  for r in select id from displays where company_id = p_company and revoked_at is null loop
    perform refresh_display_config(r.id);
  end loop;
end $$;

-- ---------- Device API (token-scoped; callable by the anon role, nothing else) ----------
create or replace function device_context(p_token text) returns table(display_id uuid, company_id uuid)
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
begin
  return query
    select c.display_id, c.company_id
    from device_credentials c join displays d on d.id = c.display_id
    where c.token_hash = digest(coalesce(p_token, ''), 'sha256')
      and c.revoked_at is null and d.revoked_at is null;
  if not found then
    raise exception 'unauthorized: device credential is missing, revoked or invalid' using errcode = '42501';
  end if;
end $$;

-- Pairing: exchanges a one-time code for a device token. The token is returned once and stored hashed.
create or replace function pair_device(p_code text, p_label text default '')
returns jsonb language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_row device_pairing_codes%rowtype; v_token text;
begin
  select * into v_row from device_pairing_codes
  where code_hash = digest(upper(trim(coalesce(p_code, ''))), 'sha256') for update;
  if not found or v_row.used_at is not null or v_row.expires_at < now() then
    raise exception 'unauthorized: pairing code is invalid, used or expired' using errcode = '42501';
  end if;
  if exists (select 1 from displays d where d.id = v_row.display_id and d.revoked_at is not null) then
    raise exception 'unauthorized: display is revoked' using errcode = '42501';
  end if;
  v_token := encode(gen_random_bytes(32), 'hex');
  insert into device_credentials(company_id, display_id, token_hash, label)
  values (v_row.company_id, v_row.display_id, digest(v_token, 'sha256'), left(coalesce(p_label, ''), 80));
  update device_pairing_codes set used_at = now() where id = v_row.id;
  update displays set paired_at = now() where id = v_row.display_id;
  perform write_audit(v_row.company_id, 'device.paired', 'display', v_row.display_id::text,
    'Display paired with a device credential');
  return jsonb_build_object('token', v_token, 'display_id', v_row.display_id);
end $$;

create or replace function device_get_config(p_token text) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_display uuid; v_company uuid; v_cfg published_configs%rowtype;
begin
  select ctx.display_id, ctx.company_id into v_display, v_company from device_context(p_token) ctx;
  update device_credentials set last_seen_at = now() where token_hash = digest(p_token, 'sha256');
  select * into v_cfg from published_configs where display_id = v_display order by version desc limit 1;
  if not found then
    return jsonb_build_object('displayId', v_display, 'version', 0, 'config', null);
  end if;
  return jsonb_build_object('displayId', v_display, 'version', v_cfg.version, 'config',
    jsonb_build_object('displayId', v_display, 'version', v_cfg.version, 'generatedAt', v_cfg.published_at,
      'units', (v_cfg.payload->>'units')::int, 'showNames', (v_cfg.payload->>'showNames')::boolean,
      'items', v_cfg.payload->'items', 'contentHash', v_cfg.content_hash));
end $$;

create or replace function device_heartbeat(p_token text) returns timestamptz
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_display uuid;
begin
  select display_id into v_display from device_context(p_token);
  update displays set last_heartbeat_at = now() where id = v_display;
  return now();
end $$;

create or replace function device_ack(p_token text, p_version int) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_display uuid;
begin
  select display_id into v_display from device_context(p_token);
  if not exists (select 1 from published_configs where display_id = v_display and version = p_version) then
    raise exception 'invalid_input: version % is not published for this display', p_version;
  end if;
  -- Acknowledgments never move backwards.
  update displays set last_ack_version = greatest(coalesce(last_ack_version, 0), p_version), last_ack_at = now()
  where id = v_display;
end $$;
