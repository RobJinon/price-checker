-- ============================================================================
-- Price Checker: User Roles, Approval Status & Admin Management RPCs
-- Run this script once in Supabase Dashboard -> SQL Editor
-- ============================================================================

-- 1. Upgrade approved_users table with role, status, and audit columns
alter table public.approved_users
  add column if not exists role text not null default 'editor',
  add column if not exists status text not null default 'approved',
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists updated_by text;

-- Promote any existing rows whose note indicates Owner / Developer / Admin
update public.approved_users
set role = case
  when lower(coalesce(note, '')) like '%owner%' then 'owner'
  when lower(coalesce(note, '')) like '%developer%' then 'developer'
  when lower(coalesce(note, '')) like '%admin%' then 'admin'
  else role
end
where role = 'editor';

-- Add check constraints (drop first if re-running)
alter table public.approved_users
  drop constraint if exists approved_users_role_check,
  drop constraint if exists approved_users_status_check;

alter table public.approved_users
  add constraint approved_users_role_check
    check (role in ('owner', 'developer', 'admin', 'editor')),
  add constraint approved_users_status_check
    check (status in ('approved', 'pending', 'banned'));

alter table public.approved_users enable row level security;

-- 2. Role hierarchy helper
create or replace function public.role_rank(r text)
returns integer
language sql
immutable
as $$
  select case lower(coalesce(r, ''))
    when 'owner' then 4
    when 'developer' then 3
    when 'admin' then 2
    when 'editor' then 1
    else 0
  end;
$$;

-- 3. Update is_approved_user() used by RLS on vendors, products, product_prices
create or replace function public.is_approved_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from public.approved_users a
      where a.email = lower(coalesce(auth.jwt() ->> 'email', ''))
        and a.status = 'approved'
    );
$$;

revoke all on function public.is_approved_user() from public;
grant execute on function public.is_approved_user() to authenticated;

-- 4. Current user's access & role lookup (called by the app after sign-in)
create or replace function public.get_my_access()
returns table (
  is_approved boolean,
  is_banned boolean,
  role text,
  status text
)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select a.role, a.status
    from public.approved_users a
    where a.email = lower(coalesce(auth.jwt() ->> 'email', ''))
    limit 1
  )
  select
    coalesce((select status = 'approved' from me), false) as is_approved,
    coalesce((select status = 'banned' from me), false) as is_banned,
    (select role from me) as role,
    coalesce((select status from me), 'pending') as status
  where auth.uid() is not null;
$$;

revoke all on function public.get_my_access() from public;
grant execute on function public.get_my_access() to authenticated;

-- 5. Internal guard: returns caller's email & role if they are an approved owner/developer/admin
create or replace function public.assert_user_manager()
returns table (
  caller_email text,
  caller_role text,
  caller_rank integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_role text;
  v_status text;
begin
  if auth.uid() is null or v_email = '' then
    raise exception 'Authentication required.';
  end if;

  select a.role, a.status
  into v_role, v_status
  from public.approved_users a
  where a.email = v_email;

  if v_status is distinct from 'approved'
     or v_role not in ('owner', 'developer', 'admin') then
    raise exception 'Insufficient permissions. Owner, Developer, or Admin role required.';
  end if;

  return query select v_email, v_role, public.role_rank(v_role);
end;
$$;

revoke all on function public.assert_user_manager() from public;

-- 6. List all registered auth.users + pre-approved emails
create or replace function public.admin_list_users()
returns table (
  user_id uuid,
  email text,
  full_name text,
  avatar_url text,
  role text,
  status text,
  note text,
  created_at timestamptz,
  last_sign_in_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform * from public.assert_user_manager();

  return query
  select
    u.id as user_id,
    coalesce(lower(u.email), a.email) as email,
    coalesce(
      u.raw_user_meta_data ->> 'full_name',
      u.raw_user_meta_data ->> 'name'
    ) as full_name,
    coalesce(
      u.raw_user_meta_data ->> 'avatar_url',
      u.raw_user_meta_data ->> 'picture'
    ) as avatar_url,
    coalesce(a.role, 'editor') as role,
    case
      when a.status is not null then a.status
      when u.banned_until is not null and u.banned_until > now() then 'banned'
      else 'pending'
    end as status,
    a.note,
    coalesce(u.created_at, a.created_at) as created_at,
    u.last_sign_in_at
  from auth.users u
  full outer join public.approved_users a
    on lower(u.email) = a.email
  where coalesce(lower(u.email), a.email) is not null
  order by
    case coalesce(a.status, 'pending')
      when 'pending' then 0
      when 'approved' then 1
      when 'banned' then 2
      else 3
    end asc,
    public.role_rank(coalesce(a.role, 'editor')) desc,
    coalesce(u.created_at, a.created_at) desc;
end;
$$;

revoke all on function public.admin_list_users() from public;
grant execute on function public.admin_list_users() to authenticated;

-- 7. Approve, unapprove, ban, or change role of a user
create or replace function public.admin_upsert_user_access(
  target_email text,
  target_role text,
  target_status text,
  target_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller record;
  v_email text := lower(trim(coalesce(target_email, '')));
  v_role text := lower(trim(coalesce(target_role, 'editor')));
  v_status text := lower(trim(coalesce(target_status, 'approved')));
  v_existing_role text;
  v_target_user_id uuid;
begin
  select * into v_caller from public.assert_user_manager();

  if v_email = '' or position('@' in v_email) = 0 then
    raise exception 'Please provide a valid email address.';
  end if;

  if v_role not in ('owner', 'developer', 'admin', 'editor') then
    raise exception 'Invalid role: %', v_role;
  end if;

  if v_status not in ('approved', 'pending', 'banned') then
    raise exception 'Invalid status: %', v_status;
  end if;

  if v_email = v_caller.caller_email then
    raise exception 'You cannot modify your own account status or role.';
  end if;

  select a.role into v_existing_role
  from public.approved_users a
  where a.email = v_email;

  -- Hierarchy checks
  if v_existing_role is not null
     and v_caller.caller_role <> 'owner'
     and public.role_rank(v_existing_role) >= v_caller.caller_rank then
    raise exception 'You do not have permission to modify a user with role "%".', v_existing_role;
  end if;

  if v_role = 'owner' and v_caller.caller_role <> 'owner' then
    raise exception 'Only an Owner can assign the Owner role.';
  end if;

  if v_caller.caller_role <> 'owner'
     and public.role_rank(v_role) > v_caller.caller_rank then
    raise exception 'You cannot assign a role higher than your own.';
  end if;

  insert into public.approved_users (email, role, status, note, updated_at, updated_by)
  values (v_email, v_role, v_status, nullif(trim(coalesce(target_note, '')), ''), now(), v_caller.caller_email)
  on conflict (email) do update
  set
    role = excluded.role,
    status = excluded.status,
    note = case
      when target_note is null then public.approved_users.note
      else nullif(trim(target_note), '')
    end,
    updated_at = now(),
    updated_by = v_caller.caller_email;

  -- Sync ban status with auth.users and revoke active sessions if banned
  select id into v_target_user_id
  from auth.users
  where lower(email) = v_email
  limit 1;

  if v_target_user_id is not null then
    if v_status = 'banned' then
      update auth.users
      set banned_until = '2999-12-31 23:59:59+00'::timestamptz
      where id = v_target_user_id;

      delete from auth.sessions where user_id = v_target_user_id;
    else
      update auth.users
      set banned_until = null
      where id = v_target_user_id;
    end if;
  end if;
end;
$$;

revoke all on function public.admin_upsert_user_access(text, text, text, text) from public;
grant execute on function public.admin_upsert_user_access(text, text, text, text) to authenticated;

-- 8. Permanently delete a user from approved_users and auth.users
create or replace function public.admin_delete_user(target_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller record;
  v_email text := lower(trim(coalesce(target_email, '')));
  v_existing_role text;
begin
  select * into v_caller from public.assert_user_manager();

  if v_email = '' then
    raise exception 'Email is required.';
  end if;

  if v_email = v_caller.caller_email then
    raise exception 'You cannot delete your own account.';
  end if;

  select a.role into v_existing_role
  from public.approved_users a
  where a.email = v_email;

  if v_existing_role is not null
     and v_caller.caller_role <> 'owner'
     and public.role_rank(v_existing_role) >= v_caller.caller_rank then
    raise exception 'You do not have permission to delete a user with role "%".', v_existing_role;
  end if;

  delete from public.approved_users where email = v_email;
  delete from auth.users where lower(email) = v_email;
end;
$$;

revoke all on function public.admin_delete_user(text) from public;
grant execute on function public.admin_delete_user(text) to authenticated;

-- 9. Restrict vendor deletion to approved Owner, Developer, or Admin accounts
create or replace function public.can_delete_vendor()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from public.approved_users a
      where a.email = lower(coalesce(auth.jwt() ->> 'email', ''))
        and a.status = 'approved'
        and a.role in ('owner', 'developer', 'admin')
    );
$$;

revoke all on function public.can_delete_vendor() from public;
grant execute on function public.can_delete_vendor() to authenticated;

drop policy if exists "Approved delete vendors" on public.vendors;
create policy "Approved delete vendors"
  on public.vendors for delete to authenticated
  using (public.can_delete_vendor());

drop policy if exists "Approved delete products" on public.products;
create policy "Approved delete products"
  on public.products for delete to authenticated
  using (public.can_delete_vendor());

drop policy if exists "Approved delete product_prices" on public.product_prices;
create policy "Approved delete product_prices"
  on public.product_prices for delete to authenticated
  using (public.can_delete_vendor());

