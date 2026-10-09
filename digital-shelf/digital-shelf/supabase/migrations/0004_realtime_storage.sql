-- =====================================================================
-- Digital Shelf · 0004 · Realtime publication and product image storage
-- Every block is guarded so the file also applies to plain Postgres (tests) without these features.
-- =====================================================================

-- 1. Realtime: the Control Center subscribes to these tables. Realtime applies RLS to
--    authenticated subscribers, so each company only receives its own change notifications.
--    Display devices do not use Realtime; they poll device_get_config.
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['products','product_price_changes','promotions','displays',
                             'display_positions','published_configs','stores','aisles','shelves','audit_events'] loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- Row identity for UPDATE/DELETE events; the default primary key is sufficient for every table here.

-- 2. Storage: public-read bucket for product thumbnails. Only company writers may upload,
--    and only under their own company folder: <company_id>/<file>.
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('product-images', 'product-images', true, 2097152,
            array['image/jpeg','image/png','image/webp'])
    on conflict (id) do update set public = excluded.public,
      file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

    -- Writers = owners and managers of the company that owns the folder.
    create or replace function public.is_company_writer(p_company uuid) returns boolean
    language sql stable security definer set search_path = public, extensions, pg_temp as $fn$
      select has_company_role(p_company, array['retailer_owner','retailer_manager']::app_role[]);
    $fn$;
    revoke execute on function public.is_company_writer(uuid) from public, anon;
    grant execute on function public.is_company_writer(uuid) to authenticated;

    if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'product_images_insert') then
      create policy product_images_insert on storage.objects for insert to authenticated
        with check (bucket_id = 'product-images'
          and public.is_company_writer(case when (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
                                           then ((storage.foldername(name))[1])::uuid end));
    end if;
    if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'product_images_update') then
      create policy product_images_update on storage.objects for update to authenticated
        using (bucket_id = 'product-images'
          and public.is_company_writer(case when (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
                                           then ((storage.foldername(name))[1])::uuid end));
    end if;
    if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'product_images_delete') then
      create policy product_images_delete on storage.objects for delete to authenticated
        using (bucket_id = 'product-images'
          and public.is_company_writer(case when (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
                                           then ((storage.foldername(name))[1])::uuid end));
    end if;
  end if;
end $$;
