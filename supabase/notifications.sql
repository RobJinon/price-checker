-- ============================================================================
-- Price Checker: Notifications Schema, Realtime Policies, Push Token RPCs & Triggers
-- Run this script once in Supabase Dashboard -> SQL Editor
-- (Requires supabase/user_roles_and_approval.sql to have been run first)
-- ============================================================================

-- 1. Reusable role helper: true if caller is an approved Owner, Developer, or Admin
create or replace function public.is_user_manager()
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

revoke all on function public.is_user_manager() from public;
grant execute on function public.is_user_manager() to authenticated;

-- 2. Device push tokens table (stores Expo Push Tokens per device)
create table if not exists public.user_push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  email text not null,
  expo_push_token text not null unique,
  platform text not null default 'android'
    check (platform in ('android', 'ios', 'web')),
  app_variant text not null default 'production'
    check (app_variant in ('development', 'alpha', 'production')),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists user_push_tokens_email_idx
  on public.user_push_tokens (email);

create index if not exists user_push_tokens_user_id_idx
  on public.user_push_tokens (user_id);

alter table public.user_push_tokens enable row level security;

drop policy if exists "Users read own push tokens" on public.user_push_tokens;
create policy "Users read own push tokens"
  on public.user_push_tokens for select to authenticated
  using (auth.uid() = user_id);

-- 3. Unified notification events table (drives Database Webhook + Supabase Realtime)
create table if not exists public.notification_events (
  id uuid primary key default gen_random_uuid(),
  event_type text not null
    check (event_type in (
      'new_user_signup',
      'user_approved',
      'user_role_changed',
      'user_unapproved',
      'user_banned',
      'user_unbanned',
      'user_deleted'
    )),
  target_user_id uuid references auth.users(id) on delete set null,
  target_email text not null,
  target_name text,
  assigned_role text
    check (assigned_role is null or assigned_role in ('owner', 'developer', 'admin', 'editor')),
  previous_role text
    check (previous_role is null or previous_role in ('owner', 'developer', 'admin', 'editor')),
  is_preapproved boolean not null default false,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Idempotent schema upgrades for existing installations
alter table public.notification_events
  add column if not exists previous_role text,
  add column if not exists metadata jsonb not null default '{}'::jsonb;

do $$
declare
  v_constraint text;
begin
  for v_constraint in
    select conname
    from pg_constraint
    where conrelid = 'public.notification_events'::regclass
      and contype = 'c'
      and (
        pg_get_constraintdef(oid) ilike '%event_type%'
        or pg_get_constraintdef(oid) ilike '%previous_role%'
      )
  loop
    execute format('alter table public.notification_events drop constraint %I', v_constraint);
  end loop;
end;
$$;

alter table public.notification_events
  add constraint notification_events_event_type_check
    check (event_type in (
      'new_user_signup',
      'user_approved',
      'user_role_changed',
      'user_unapproved',
      'user_banned',
      'user_unbanned',
      'user_deleted'
    )),
  add constraint notification_events_previous_role_check
    check (previous_role is null or previous_role in ('owner', 'developer', 'admin', 'editor'));

create index if not exists notification_events_created_at_idx
  on public.notification_events (created_at desc);

create index if not exists notification_events_target_email_idx
  on public.notification_events (target_email);

alter table public.notification_events enable row level security;

-- Managers can read/subscribe to new user signup events
drop policy if exists "Managers read new user signup events" on public.notification_events;
create policy "Managers read new user signup events"
  on public.notification_events for select to authenticated
  using (
    event_type = 'new_user_signup'
    and public.is_user_manager()
  );

-- Signed-in users can read/subscribe ONLY to their own account events
drop policy if exists "Users read own approval events" on public.notification_events;
drop policy if exists "Users read own account events" on public.notification_events;
create policy "Users read own account events"
  on public.notification_events for select to authenticated
  using (
    event_type in (
      'user_approved',
      'user_role_changed',
      'user_unapproved',
      'user_banned',
      'user_unbanned',
      'user_deleted'
    )
    and target_email = lower(coalesce(auth.jwt() ->> 'email', ''))
  );

-- Allow approved managers to receive Realtime updates on approved_users changes
-- (keeps Settings tab badge & User Management synchronized across admin devices)
grant select on public.approved_users to service_role, authenticated;
grant select, delete on public.user_push_tokens to service_role;

drop policy if exists "Managers read approved_users" on public.approved_users;
create policy "Managers read approved_users"
  on public.approved_users for select to authenticated
  using (public.is_user_manager());

-- Enable Supabase Realtime on notification_events and approved_users (idempotent)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.notification_events;
    exception when duplicate_object then
      null;
    end;

    begin
      alter publication supabase_realtime add table public.approved_users;
    exception when duplicate_object then
      null;
    end;
  end if;
end;
$$;

-- 4. Single source of truth for pending user count
-- Matches status logic in public.admin_list_users()
create or replace function public.count_pending_users()
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if auth.role() = 'authenticated' and not public.is_user_manager() then
    raise exception 'Insufficient permissions. Owner, Developer, or Admin role required.';
  end if;

  select count(*)::integer
  into v_count
  from auth.users u
  full outer join public.approved_users a
    on lower(u.email) = a.email
  where coalesce(lower(u.email), a.email) is not null
    and (
      case
        when a.status is not null then a.status
        when u.banned_until is not null and u.banned_until > now() then 'banned'
        else 'pending'
      end
    ) = 'pending';

  return coalesce(v_count, 0);
end;
$$;

revoke all on function public.count_pending_users() from public;
grant execute on function public.count_pending_users() to authenticated, service_role;

-- 5. Push token management RPCs (safe across account switches on the same device)
create or replace function public.upsert_my_push_token(
  p_token text,
  p_platform text default 'android',
  p_app_variant text default 'production'
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_email text := lower(trim(coalesce(auth.jwt() ->> 'email', '')));
  v_token text := trim(coalesce(p_token, ''));
  v_platform text := lower(trim(coalesce(p_platform, 'android')));
  v_variant text := lower(trim(coalesce(p_app_variant, 'production')));
  v_enabled boolean;
begin
  if v_user_id is null or v_email = '' then
    raise exception 'Authentication required.';
  end if;

  if v_token = '' or (
    v_token not like 'ExponentPushToken[%]'
    and v_token not like 'ExpoPushToken[%]'
  ) then
    raise exception 'Invalid Expo push token format.';
  end if;

  if v_platform not in ('android', 'ios', 'web') then
    v_platform := 'android';
  end if;

  if v_variant not in ('development', 'alpha', 'production') then
    v_variant := 'production';
  end if;

  insert into public.user_push_tokens (
    user_id,
    email,
    expo_push_token,
    platform,
    app_variant,
    enabled,
    updated_at
  )
  values (
    v_user_id,
    v_email,
    v_token,
    v_platform,
    v_variant,
    true,
    now()
  )
  on conflict (expo_push_token) do update
  set
    user_id = excluded.user_id,
    email = excluded.email,
    platform = excluded.platform,
    app_variant = excluded.app_variant,
    -- Preserve user's mute preference if same user refreshes token; reset to true on account switch
    enabled = case
      when public.user_push_tokens.user_id = excluded.user_id
        then public.user_push_tokens.enabled
      else true
    end,
    updated_at = now()
  returning enabled into v_enabled;

  return coalesce(v_enabled, true);
end;
$$;

revoke all on function public.upsert_my_push_token(text, text, text) from public;
grant execute on function public.upsert_my_push_token(text, text, text) to authenticated;

create or replace function public.delete_my_push_token(p_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_token text := trim(coalesce(p_token, ''));
begin
  if v_user_id is null or v_token = '' then
    return;
  end if;

  delete from public.user_push_tokens
  where expo_push_token = v_token
    and user_id = v_user_id;
end;
$$;

revoke all on function public.delete_my_push_token(text) from public;
grant execute on function public.delete_my_push_token(text) to authenticated;

create or replace function public.set_my_push_enabled(
  p_token text,
  p_enabled boolean
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_token text := trim(coalesce(p_token, ''));
  v_result boolean;
begin
  if v_user_id is null then
    raise exception 'Authentication required.';
  end if;

  if v_token = '' then
    raise exception 'Push token is required.';
  end if;

  update public.user_push_tokens
  set
    enabled = coalesce(p_enabled, true),
    updated_at = now()
  where expo_push_token = v_token
    and user_id = v_user_id
  returning enabled into v_result;

  return coalesce(v_result, coalesce(p_enabled, true));
end;
$$;

revoke all on function public.set_my_push_enabled(text, boolean) from public;
grant execute on function public.set_my_push_enabled(text, boolean) to authenticated;

-- 6. Trigger 1: Emit 'new_user_signup' on every new row in auth.users
create or replace function public.handle_new_user_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(coalesce(new.email, '')));
  v_full_name text := nullif(trim(coalesce(
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'name',
    ''
  )), '');
  v_existing_role text;
  v_is_preapproved boolean := false;
begin
  if v_email = '' then
    return new;
  end if;

  select
    a.role,
    (a.status = 'approved')
  into v_existing_role, v_is_preapproved
  from public.approved_users a
  where a.email = v_email
  limit 1;

  begin
    insert into public.notification_events (
      event_type,
      target_user_id,
      target_email,
      target_name,
      assigned_role,
      is_preapproved
    )
    values (
      'new_user_signup',
      new.id,
      v_email,
      v_full_name,
      case when coalesce(v_is_preapproved, false) then v_existing_role else null end,
      coalesce(v_is_preapproved, false)
    );
  exception when others then
    -- Never block user sign-in if notification logging encounters an error
    raise warning 'handle_new_user_notification failed for %: %', v_email, sqlerrm;
  end;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created_notify on auth.users;
create trigger on_auth_user_created_notify
  after insert on auth.users
  for each row
  execute function public.handle_new_user_notification();

-- 7. Trigger 2: Emit account lifecycle events on public.approved_users changes
-- Covers: user_approved, user_role_changed, user_unapproved, user_banned, user_unbanned
-- Skips Pre-Approved emails that have not signed in yet, and skips note-only edits
create or replace function public.handle_approved_user_change_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(coalesce(new.email, '')));
  v_old_status text := null;
  v_old_role text := null;
  v_event_type text;
  v_assigned_role text := null;
  v_previous_role text := null;
  v_metadata jsonb := '{}'::jsonb;
  v_user_id uuid;
  v_full_name text;
begin
  if v_email = '' then
    return new;
  end if;

  if tg_op = 'UPDATE' then
    v_old_status := old.status;
    v_old_role := old.role;
  end if;

  -- Determine exactly one mutually-exclusive lifecycle event (note-only edits emit nothing)
  if v_old_status = 'banned' and new.status in ('pending', 'approved') then
    v_event_type := 'user_unbanned';
    v_assigned_role := case when new.status = 'approved' then new.role else null end;
    v_metadata := jsonb_build_object('next_status', new.status);
  elsif new.status = 'banned' and v_old_status is distinct from 'banned' then
    v_event_type := 'user_banned';
    v_assigned_role := new.role;
  elsif new.status = 'approved' and v_old_status is distinct from 'approved' then
    v_event_type := 'user_approved';
    v_assigned_role := new.role;
  elsif v_old_status = 'approved' and new.status = 'pending' then
    v_event_type := 'user_unapproved';
    v_previous_role := v_old_role;
  elsif v_old_status = 'approved'
        and new.status = 'approved'
        and v_old_role is distinct from new.role then
    v_event_type := 'user_role_changed';
    v_previous_role := v_old_role;
    v_assigned_role := new.role;
  else
    return new;
  end if;

  -- Only notify users who have already signed into the app (exist in auth.users)
  select
    u.id,
    nullif(trim(coalesce(
      u.raw_user_meta_data ->> 'full_name',
      u.raw_user_meta_data ->> 'name',
      ''
    )), '')
  into v_user_id, v_full_name
  from auth.users u
  where lower(u.email) = v_email
  limit 1;

  if v_user_id is null then
    return new;
  end if;

  begin
    insert into public.notification_events (
      event_type,
      target_user_id,
      target_email,
      target_name,
      assigned_role,
      previous_role,
      is_preapproved,
      metadata
    )
    values (
      v_event_type,
      v_user_id,
      v_email,
      v_full_name,
      v_assigned_role,
      v_previous_role,
      false,
      v_metadata
    );
  exception when others then
    -- Never block admin moderation if notification logging encounters an error
    raise warning 'handle_approved_user_change_notification failed for % (%): %',
      v_email, v_event_type, sqlerrm;
  end;

  return new;
end;
$$;

drop trigger if exists on_approved_user_status_notify on public.approved_users;
create trigger on_approved_user_status_notify
  after insert or update on public.approved_users
  for each row
  execute function public.handle_approved_user_change_notification();

drop function if exists public.handle_user_approved_notification();

-- 8. Trigger 3: Emit 'user_deleted' right before an auth.users account is deleted
-- Snapshots push tokens before ON DELETE CASCADE removes public.user_push_tokens
create or replace function public.handle_user_deleted_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(coalesce(old.email, '')));
  v_full_name text := nullif(trim(coalesce(
    old.raw_user_meta_data ->> 'full_name',
    old.raw_user_meta_data ->> 'name',
    ''
  )), '');
  v_push_tokens jsonb := '[]'::jsonb;
begin
  if v_email = '' then
    return old;
  end if;

  select coalesce(jsonb_agg(distinct t.expo_push_token), '[]'::jsonb)
  into v_push_tokens
  from public.user_push_tokens t
  where t.user_id = old.id
     or t.email = v_email;

  begin
    insert into public.notification_events (
      event_type,
      target_user_id,
      target_email,
      target_name,
      assigned_role,
      previous_role,
      is_preapproved,
      metadata
    )
    values (
      'user_deleted',
      null,
      v_email,
      v_full_name,
      null,
      null,
      false,
      jsonb_build_object('push_tokens', coalesce(v_push_tokens, '[]'::jsonb))
    );
  exception when others then
    -- Never block account deletion if notification logging encounters an error
    raise warning 'handle_user_deleted_notification failed for %: %', v_email, sqlerrm;
  end;

  return old;
end;
$$;

drop trigger if exists on_auth_user_deleted_notify on auth.users;
create trigger on_auth_user_deleted_notify
  before delete on auth.users
  for each row
  execute function public.handle_user_deleted_notification();
