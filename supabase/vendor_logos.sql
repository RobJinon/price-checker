-- ============================================================================
-- Price Checker: Vendor Logos Column, Storage Bucket & RLS Policies
-- Run this script once in Supabase Dashboard -> SQL Editor
-- (Requires supabase/user_roles_and_approval.sql to have been run first)
-- ============================================================================

-- 1. Add logo_url column to public.vendors
alter table public.vendors
  add column if not exists logo_url text;

alter table public.vendors
  drop constraint if exists vendors_logo_url_check;

alter table public.vendors
  add constraint vendors_logo_url_check
    check (
      logo_url is null
      or logo_url ~* '^https?://.+'
    );

-- 2. Create public storage bucket for vendor logos & storefront pictures
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'vendor-logos',
  'vendor-logos',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- 3. Storage RLS policies for vendor-logos bucket
-- Note: RLS is enabled by default on storage.objects in Supabase.
drop policy if exists "Public read vendor logos" on storage.objects;
create policy "Public read vendor logos"
  on storage.objects for select to public
  using (bucket_id = 'vendor-logos');

drop policy if exists "Approved upload vendor logos" on storage.objects;
create policy "Approved upload vendor logos"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'vendor-logos'
    and public.is_approved_user()
  );

drop policy if exists "Approved update vendor logos" on storage.objects;
create policy "Approved update vendor logos"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'vendor-logos'
    and public.is_approved_user()
  )
  with check (
    bucket_id = 'vendor-logos'
    and public.is_approved_user()
  );

drop policy if exists "Approved delete vendor logos" on storage.objects;
create policy "Approved delete vendor logos"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'vendor-logos'
    and public.is_approved_user()
  );
