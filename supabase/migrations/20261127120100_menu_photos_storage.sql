-- =============================================================================
-- Phase 2: the menu-photos storage bucket and its policies (plan §9 rule 5, §12)
--
--   menu-photos  public read (the menu shows the photos to everyone);
--                only active admins upload, replace or delete.
--
-- Photos are resized in the browser before upload (lib/images/resize.ts):
-- dishes/<uuid>.webp (960 px) and dishes/<uuid>-thumb.webp (320 px), both
-- WebP, so the bucket accepts WebP only, up to 5 MB.
--
-- The bucket is a row in storage.buckets (Supabase's documented SQL way); the
-- policies go on storage.objects, which Supabase owns. Nothing else in the
-- storage schema is created here (BUILD_ENV rule 3). Both statements run
-- unchanged on Supabase and on the local test shim. Policy names start with
-- "can2go_" because every bucket's policies share one table.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('menu-photos', 'menu-photos', true, 5242880, array['image/webp'])
on conflict (id) do nothing;

-- Anyone may read dish photos. Public URLs work without this policy on
-- Supabase; it makes the API read path explicit.
create policy can2go_menu_photos_read on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'menu-photos');

-- Only active admins upload, replace or delete dish photos.
create policy can2go_menu_photos_admin_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'menu-photos' and (select public.is_admin()));

create policy can2go_menu_photos_admin_update on storage.objects
  for update to authenticated
  using (bucket_id = 'menu-photos' and (select public.is_admin()))
  with check (bucket_id = 'menu-photos' and (select public.is_admin()));

create policy can2go_menu_photos_admin_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'menu-photos' and (select public.is_admin()));
