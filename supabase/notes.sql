-- ============================================================================
-- Price Checker: Lists & Notes Schema, Approved-Only RLS, Realtime,
-- Collaboration Invites, Share Snapshots & 30-Day Trash Auto-Purge
-- Run this script once in Supabase Dashboard -> SQL Editor
-- (Requires supabase/user_roles_and_approval.sql and supabase/notifications.sql)
-- ============================================================================

-- 1. Tables

-- 1a. Personal labels per user
create table if not exists public.user_note_labels (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) > 0 and length(trim(name)) <= 60),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists user_note_labels_user_lower_name_idx
  on public.user_note_labels (user_id, lower(trim(name)));

create index if not exists user_note_labels_user_id_idx
  on public.user_note_labels (user_id);

-- 1b. Lists & Notes (shared content + owner's personal state)
create table if not exists public.user_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default '',
  mode text not null default 'text'
    check (mode in ('text', 'checklist')),
  text_doc jsonb not null default '[]'::jsonb,
  plain_text text not null default '',
  checklist jsonb not null default '[]'::jsonb,
  color text not null default 'default'
    check (color in (
      'default', 'coral', 'peach', 'sand', 'mint',
      'sage', 'fog', 'dusk', 'blossom', 'clay'
    )),
  is_pinned boolean not null default false,
  status text not null default 'active'
    check (status in ('active', 'archived', 'trashed')),
  trashed_at timestamptz,
  label_ids uuid[] not null default '{}'::uuid[],
  sort_order integer not null default 0,
  version integer not null default 1,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists user_notes_user_status_idx
  on public.user_notes (user_id, status, updated_at desc);

create index if not exists user_notes_trashed_at_idx
  on public.user_notes (trashed_at)
  where status = 'trashed' and trashed_at is not null;

-- 1c. Live collaboration memberships, invite lifecycle & collaborator personal state
create table if not exists public.note_collaborators (
  note_id uuid not null references public.user_notes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  permission text not null default 'editor'
    check (permission in ('editor', 'viewer')),
  status text not null default 'pending'
    check (status in ('pending', 'accepted')),
  is_pinned boolean not null default false,
  is_archived boolean not null default false,
  label_ids uuid[] not null default '{}'::uuid[],
  sort_order integer not null default 0,
  invited_by uuid references auth.users(id) on delete set null,
  invited_at timestamptz not null default now(),
  accepted_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (note_id, user_id)
);

create index if not exists note_collaborators_user_status_idx
  on public.note_collaborators (user_id, status);

create index if not exists note_collaborators_note_status_idx
  on public.note_collaborators (note_id, status);

-- 1d. Snapshot share links, short codes & QRs (SHR-XXXXXX)
create table if not exists public.note_shares (
  token text primary key
    check (token ~ '^SHR-[A-Z0-9]{6,24}$'),
  note_id uuid references public.user_notes(id) on delete set null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  owner_display_name text not null default 'Price Checker User',
  snapshot jsonb not null,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists note_shares_owner_note_idx
  on public.note_shares (owner_id, note_id);

-- 1e. Live collaboration invite links, short codes & QRs (INV-XXXXXX)
create table if not exists public.note_collab_invites (
  token text primary key
    check (token ~ '^INV-[A-Z0-9]{6,24}$'),
  note_id uuid not null references public.user_notes(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  permission text not null default 'editor'
    check (permission in ('editor', 'viewer')),
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists note_collab_invites_note_id_idx
  on public.note_collab_invites (note_id);

-- Explicit table grants (RLS policies below enforce approved-only row access)
grant select, insert, update, delete on
  public.user_note_labels,
  public.user_notes,
  public.note_collaborators,
  public.note_shares,
  public.note_collab_invites
  to authenticated;

grant all on
  public.user_note_labels,
  public.user_notes,
  public.note_collaborators,
  public.note_shares,
  public.note_collab_invites
  to service_role;

-- Full replica identity so Realtime DELETE payloads carry row identifiers cleanly
alter table public.user_note_labels replica identity full;
alter table public.user_notes replica identity full;
alter table public.note_collaborators replica identity full;

-- 2. Extend public.notification_events to support 'note_collaborator_invited'

do $$
declare
  v_constraint text;
begin
  for v_constraint in
    select conname
    from pg_constraint
    where conrelid = 'public.notification_events'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%event_type%'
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
      'user_deleted',
      'note_collaborator_invited'
    ));

drop policy if exists "Users read own note invite events" on public.notification_events;
create policy "Users read own note invite events"
  on public.notification_events for select to authenticated
  using (
    event_type = 'note_collaborator_invited'
    and public.is_approved_user()
    and (
      target_user_id = auth.uid()
      or target_email = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );

-- 3. Internal & Recursion-Safe RLS Helper Functions

-- Generates human-friendly unambiguous short tokens (omits 0/O and 1/I)
create or replace function public.generate_note_token(
  p_prefix text,
  p_length integer default 6
)
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_hex text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  v_bytes bytea := pg_catalog.decode(v_hex, 'hex');
  v_result text := '';
  v_len integer := greatest(6, least(coalesce(p_length, 6), 16));
  v_i integer;
  v_byte integer;
begin
  for v_i in 1..v_len loop
    v_byte := pg_catalog.get_byte(v_bytes, v_i - 1);
    v_result := v_result || substr(v_alphabet, (v_byte % length(v_alphabet)) + 1, 1);
  end loop;
  return upper(trim(p_prefix)) || '-' || v_result;
end;
$$;

revoke all on function public.generate_note_token(text, integer) from public;

create or replace function public.is_note_owner(p_note_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from public.user_notes n
      where n.id = p_note_id
        and n.user_id = auth.uid()
    );
$$;

revoke all on function public.is_note_owner(uuid) from public;
grant execute on function public.is_note_owner(uuid) to authenticated;

create or replace function public.is_accepted_collaborator(p_note_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from public.note_collaborators c
      where c.note_id = p_note_id
        and c.user_id = auth.uid()
        and c.status = 'accepted'
    );
$$;

revoke all on function public.is_accepted_collaborator(uuid) from public;
grant execute on function public.is_accepted_collaborator(uuid) to authenticated;

create or replace function public.can_edit_shared_note(p_note_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from public.note_collaborators c
      where c.note_id = p_note_id
        and c.user_id = auth.uid()
        and c.status = 'accepted'
        and c.permission = 'editor'
    );
$$;

revoke all on function public.can_edit_shared_note(uuid) from public;
grant execute on function public.can_edit_shared_note(uuid) to authenticated;

-- Helper for generating a short preview snippet for invite / join cards
create or replace function public.build_note_preview_text(
  p_mode text,
  p_plain_text text,
  p_checklist jsonb
)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_mode = 'checklist' and jsonb_typeof(coalesce(p_checklist, '[]'::jsonb)) = 'array' then
      coalesce(
        (
          select left(string_agg(item_text, ' • '), 180)
          from (
            select nullif(trim(coalesce(elem ->> 'text', '')), '') as item_text
            from jsonb_array_elements(p_checklist) as elem
            where nullif(trim(coalesce(elem ->> 'text', '')), '') is not null
            limit 4
          ) sub
        ),
        ''
      )
    else
      left(trim(coalesce(p_plain_text, '')), 180)
  end;
$$;

revoke all on function public.build_note_preview_text(text, text, jsonb) from public;

-- 4. Row-Level Security Policies (Strictly Approved Accounts Only)

alter table public.user_note_labels enable row level security;
alter table public.user_notes enable row level security;
alter table public.note_collaborators enable row level security;
alter table public.note_shares enable row level security;
alter table public.note_collab_invites enable row level security;

-- 4a. user_note_labels
drop policy if exists "Approved users manage own note labels" on public.user_note_labels;
create policy "Approved users manage own note labels"
  on public.user_note_labels for all to authenticated
  using (public.is_approved_user() and user_id = auth.uid())
  with check (public.is_approved_user() and user_id = auth.uid());

-- 4b. user_notes
drop policy if exists "Approved users read own or accepted shared notes" on public.user_notes;
create policy "Approved users read own or accepted shared notes"
  on public.user_notes for select to authenticated
  using (
    public.is_approved_user()
    and (
      user_id = auth.uid()
      or (status <> 'trashed' and public.is_accepted_collaborator(id))
    )
  );

drop policy if exists "Approved users create own notes" on public.user_notes;
create policy "Approved users create own notes"
  on public.user_notes for insert to authenticated
  with check (
    public.is_approved_user()
    and user_id = auth.uid()
  );

drop policy if exists "Approved owners or editors update notes" on public.user_notes;
create policy "Approved owners or editors update notes"
  on public.user_notes for update to authenticated
  using (
    public.is_approved_user()
    and (
      user_id = auth.uid()
      or (status <> 'trashed' and public.can_edit_shared_note(id))
    )
  )
  with check (
    public.is_approved_user()
    and (
      user_id = auth.uid()
      or (status <> 'trashed' and public.can_edit_shared_note(id))
    )
  );

drop policy if exists "Approved owners delete own notes" on public.user_notes;
create policy "Approved owners delete own notes"
  on public.user_notes for delete to authenticated
  using (
    public.is_approved_user()
    and user_id = auth.uid()
  );

-- 4c. note_collaborators
drop policy if exists "Approved users read relevant note collaborators" on public.note_collaborators;
create policy "Approved users read relevant note collaborators"
  on public.note_collaborators for select to authenticated
  using (
    public.is_approved_user()
    and (
      user_id = auth.uid()
      or public.is_note_owner(note_id)
      or (status = 'accepted' and public.is_accepted_collaborator(note_id))
    )
  );

drop policy if exists "Approved owners insert note collaborators" on public.note_collaborators;
create policy "Approved owners insert note collaborators"
  on public.note_collaborators for insert to authenticated
  with check (
    public.is_approved_user()
    and public.is_note_owner(note_id)
  );

drop policy if exists "Approved owners or self update note collaborators" on public.note_collaborators;
create policy "Approved owners or self update note collaborators"
  on public.note_collaborators for update to authenticated
  using (
    public.is_approved_user()
    and (user_id = auth.uid() or public.is_note_owner(note_id))
  )
  with check (
    public.is_approved_user()
    and (user_id = auth.uid() or public.is_note_owner(note_id))
  );

drop policy if exists "Approved owners remove or collaborators leave" on public.note_collaborators;
create policy "Approved owners remove or collaborators leave"
  on public.note_collaborators for delete to authenticated
  using (
    public.is_approved_user()
    and (user_id = auth.uid() or public.is_note_owner(note_id))
  );

-- 4d. note_shares (recipients fetch via get_shared_note RPC so tokens are never enumerable)
drop policy if exists "Approved owners manage own note shares" on public.note_shares;
create policy "Approved owners manage own note shares"
  on public.note_shares for all to authenticated
  using (public.is_approved_user() and owner_id = auth.uid())
  with check (public.is_approved_user() and owner_id = auth.uid());

-- 4e. note_collab_invites (recipients preview/join via RPC so tokens are never enumerable)
drop policy if exists "Approved owners manage own collab invites" on public.note_collab_invites;
create policy "Approved owners manage own collab invites"
  on public.note_collab_invites for all to authenticated
  using (
    public.is_approved_user()
    and owner_id = auth.uid()
    and public.is_note_owner(note_id)
  )
  with check (
    public.is_approved_user()
    and owner_id = auth.uid()
    and public.is_note_owner(note_id)
  );

-- 5. Triggers (Owner-Trash Protection, Column Guards & Label Cleanup)

-- 5a. Label update guard
create or replace function public.enforce_user_note_labels_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.user_id is distinct from old.user_id then
    raise exception 'Cannot transfer label ownership.';
  end if;
  new.name := trim(new.name);
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_user_note_labels_before_update on public.user_note_labels;
create trigger trg_user_note_labels_before_update
  before update on public.user_note_labels
  for each row
  execute function public.enforce_user_note_labels_update();

-- 5b. Label cleanup trigger (unlinks deleted label UUID without deleting notes)
create or replace function public.cleanup_deleted_note_label()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('app.skip_note_guard', 'on', true);

  update public.user_notes
  set label_ids = array_remove(label_ids, old.id)
  where user_id = old.user_id
    and old.id = any(label_ids);

  update public.note_collaborators
  set label_ids = array_remove(label_ids, old.id)
  where user_id = old.user_id
    and old.id = any(label_ids);

  perform set_config('app.skip_note_guard', 'off', true);
  return old;
end;
$$;

drop trigger if exists trg_user_note_labels_after_delete on public.user_note_labels;
create trigger trg_user_note_labels_after_delete
  after delete on public.user_note_labels
  for each row
  execute function public.cleanup_deleted_note_label();

-- 5c. user_notes BEFORE UPDATE guard (blocks collaborator trashing & owner-field tampering)
create or replace function public.enforce_user_notes_update_rules()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_caller uuid := auth.uid();
  v_content_changed boolean;
begin
  if current_setting('app.skip_note_guard', true) = 'on' then
    return new;
  end if;

  if new.user_id is distinct from old.user_id then
    raise exception 'Cannot transfer note ownership.';
  end if;

  -- Non-owner collaborators can edit content only, never trash or alter owner personal state
  if v_caller is not null and v_caller <> old.user_id then
    if old.status = 'trashed' then
      raise exception 'Cannot edit a trashed note.';
    end if;

    if new.status is distinct from old.status
       or new.trashed_at is distinct from old.trashed_at then
      raise exception 'Only the note owner can archive, trash, or restore this note.';
    end if;

    if new.is_pinned is distinct from old.is_pinned
       or new.label_ids is distinct from old.label_ids
       or new.sort_order is distinct from old.sort_order then
      raise exception 'Collaborators must update personal pin, archive, and labels in note_collaborators.';
    end if;
  end if;

  -- Maintain trashed_at timestamp consistently on owner trash/restore
  if new.status = 'trashed' and old.status is distinct from 'trashed' then
    new.trashed_at := coalesce(new.trashed_at, now());
    new.is_pinned := false;
  elsif new.status <> 'trashed' and old.status = 'trashed' then
    new.trashed_at := null;
  end if;

  v_content_changed :=
    new.title is distinct from old.title
    or new.mode is distinct from old.mode
    or new.text_doc is distinct from old.text_doc
    or new.plain_text is distinct from old.plain_text
    or new.checklist is distinct from old.checklist
    or new.color is distinct from old.color;

  if v_content_changed then
    new.version := coalesce(old.version, 1) + 1;
    new.updated_by := coalesce(v_caller, new.updated_by, old.updated_by);
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_user_notes_before_update on public.user_notes;
create trigger trg_user_notes_before_update
  before update on public.user_notes
  for each row
  execute function public.enforce_user_notes_update_rules();

-- 5d. note_collaborators BEFORE UPDATE guard (prevents role self-escalation)
create or replace function public.enforce_note_collaborators_update_rules()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_caller uuid := auth.uid();
  v_is_owner boolean;
begin
  if current_setting('app.skip_note_guard', true) = 'on' then
    return new;
  end if;

  if new.note_id is distinct from old.note_id
     or new.user_id is distinct from old.user_id then
    raise exception 'Cannot reassign collaborator note or user.';
  end if;

  if v_caller is not null then
    v_is_owner := public.is_note_owner(old.note_id);

    if not v_is_owner then
      -- Collaborator updating own row: cannot escalate permission or alter invite audit fields
      if new.permission is distinct from old.permission then
        raise exception 'Only the note owner can change collaborator permissions.';
      end if;

      if new.invited_by is distinct from old.invited_by
         or new.invited_at is distinct from old.invited_at then
        raise exception 'Cannot modify invite metadata.';
      end if;

      if new.status is distinct from old.status then
        if not (old.status = 'pending' and new.status = 'accepted') then
          raise exception 'Invalid collaborator status transition.';
        end if;
        new.accepted_at := coalesce(new.accepted_at, now());
      end if;
    elsif v_caller <> old.user_id then
      -- Owner updating a collaborator's row: preserve collaborator's personal state
      new.is_pinned := old.is_pinned;
      new.is_archived := old.is_archived;
      new.label_ids := old.label_ids;
      new.sort_order := old.sort_order;
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_note_collaborators_before_update on public.note_collaborators;
create trigger trg_note_collaborators_before_update
  before update on public.note_collaborators
  for each row
  execute function public.enforce_note_collaborators_update_rules();

-- 6. RPCs (Collaboration Invites, Pending Inbox, Share Snapshots & Cleanup)

-- 6a. Invite collaborator by exact email lookup only (never leaks user directory)
create or replace function public.invite_note_collaborator_by_email(
  p_note_id uuid,
  p_email text,
  p_permission text default 'editor'
)
returns table (
  user_id uuid,
  email text,
  display_name text,
  avatar_url text,
  permission text,
  status text,
  invited_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid := auth.uid();
  v_email text := lower(trim(coalesce(p_email, '')));
  v_permission text := lower(trim(coalesce(p_permission, 'editor')));
  v_note record;
  v_owner_name text;
  v_target record;
  v_invited_at timestamptz;
begin
  if not public.is_approved_user() then
    raise exception 'Approved account required for collaboration.';
  end if;

  if v_email = '' or position('@' in v_email) = 0 then
    raise exception 'Please enter a valid email address.';
  end if;

  if v_permission not in ('editor', 'viewer') then
    raise exception 'Permission must be editor or viewer.';
  end if;

  select n.id, n.user_id, n.title, n.status
  into v_note
  from public.user_notes n
  where n.id = p_note_id;

  if v_note.id is null or v_note.user_id <> v_caller_id then
    raise exception 'Only the note owner can invite collaborators.';
  end if;

  if v_note.status = 'trashed' then
    raise exception 'Restore this note from Trash before inviting collaborators.';
  end if;

  -- Exact match against registered AND approved accounts only
  select
    u.id,
    lower(u.email) as email,
    coalesce(
      nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
      nullif(trim(u.raw_user_meta_data ->> 'name'), ''),
      split_part(lower(u.email), '@', 1)
    ) as display_name,
    coalesce(
      nullif(trim(u.raw_user_meta_data ->> 'avatar_url'), ''),
      nullif(trim(u.raw_user_meta_data ->> 'picture'), '')
    ) as avatar_url
  into v_target
  from auth.users u
  inner join public.approved_users a
    on a.email = lower(u.email)
   and a.status = 'approved'
  where lower(u.email) = v_email
  limit 1;

  if v_target.id is null then
    raise exception 'No approved Price Checker user found for that email.';
  end if;

  if v_target.id = v_caller_id then
    raise exception 'You are already the owner of this note.';
  end if;

  if exists (
    select 1
    from public.note_collaborators c
    where c.note_id = p_note_id
      and c.user_id = v_target.id
  ) then
    raise exception 'This user is already invited or collaborating on this note.';
  end if;

  insert into public.note_collaborators (
    note_id,
    user_id,
    permission,
    status,
    invited_by
  )
  values (
    p_note_id,
    v_target.id,
    v_permission,
    'pending',
    v_caller_id
  )
  returning public.note_collaborators.invited_at into v_invited_at;

  select coalesce(
    nullif(trim(o.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(o.raw_user_meta_data ->> 'name'), ''),
    lower(o.email),
    'Someone'
  )
  into v_owner_name
  from auth.users o
  where o.id = v_caller_id;

  -- Fire push notification via existing notification_events -> dispatch-notification pipeline
  begin
    insert into public.notification_events (
      event_type,
      target_user_id,
      target_email,
      target_name,
      is_preapproved,
      metadata
    )
    values (
      'note_collaborator_invited',
      v_target.id,
      v_target.email,
      v_target.display_name,
      false,
      jsonb_build_object(
        'note_id', p_note_id,
        'note_title', coalesce(nullif(trim(v_note.title), ''), 'Untitled list'),
        'owner_id', v_caller_id,
        'owner_name', coalesce(v_owner_name, 'Someone'),
        'permission', v_permission
      )
    );
  exception when others then
    raise warning 'invite_note_collaborator_by_email notification failed for %: %', v_target.email, sqlerrm;
  end;

  return query
  select
    v_target.id,
    v_target.email,
    v_target.display_name,
    v_target.avatar_url,
    v_permission,
    'pending'::text,
    v_invited_at;
end;
$$;

revoke all on function public.invite_note_collaborator_by_email(uuid, text, text) from public;
grant execute on function public.invite_note_collaborator_by_email(uuid, text, text) to authenticated;

-- 6b. List pending collaboration invites for the current approved user
create or replace function public.list_my_pending_note_invites()
returns table (
  note_id uuid,
  owner_id uuid,
  owner_name text,
  owner_email text,
  owner_avatar_url text,
  permission text,
  title text,
  mode text,
  color text,
  preview_text text,
  item_count integer,
  invited_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_approved_user() then
    return;
  end if;

  return query
  select
    n.id as note_id,
    n.user_id as owner_id,
    coalesce(
      nullif(trim(o.raw_user_meta_data ->> 'full_name'), ''),
      nullif(trim(o.raw_user_meta_data ->> 'name'), ''),
      split_part(lower(coalesce(o.email, '')), '@', 1),
      'Owner'
    ) as owner_name,
    lower(coalesce(o.email, '')) as owner_email,
    coalesce(
      nullif(trim(o.raw_user_meta_data ->> 'avatar_url'), ''),
      nullif(trim(o.raw_user_meta_data ->> 'picture'), '')
    ) as owner_avatar_url,
    c.permission,
    n.title,
    n.mode,
    n.color,
    public.build_note_preview_text(n.mode, n.plain_text, n.checklist) as preview_text,
    case
      when n.mode = 'checklist' and jsonb_typeof(coalesce(n.checklist, '[]'::jsonb)) = 'array'
        then jsonb_array_length(n.checklist)
      else 0
    end as item_count,
    c.invited_at
  from public.note_collaborators c
  inner join public.user_notes n
    on n.id = c.note_id
   and n.status <> 'trashed'
  left join auth.users o
    on o.id = n.user_id
  where c.user_id = auth.uid()
    and c.status = 'pending'
  order by c.invited_at desc;
end;
$$;

revoke all on function public.list_my_pending_note_invites() from public;
grant execute on function public.list_my_pending_note_invites() to authenticated;

-- 6c. Accept or decline a pending collaboration invite
create or replace function public.respond_to_note_invite(
  p_note_id uuid,
  p_accept boolean
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid := auth.uid();
  v_note_status text;
begin
  if not public.is_approved_user() then
    raise exception 'Approved account required.';
  end if;

  if not exists (
    select 1
    from public.note_collaborators c
    where c.note_id = p_note_id
      and c.user_id = v_caller_id
      and c.status = 'pending'
  ) then
    raise exception 'Pending invite not found or already handled.';
  end if;

  if coalesce(p_accept, false) then
    select n.status into v_note_status
    from public.user_notes n
    where n.id = p_note_id;

    if v_note_status is null or v_note_status = 'trashed' then
      delete from public.note_collaborators
      where note_id = p_note_id and user_id = v_caller_id;
      raise exception 'This note is no longer available.';
    end if;

    perform set_config('app.skip_note_guard', 'on', true);

    update public.note_collaborators
    set
      status = 'accepted',
      accepted_at = now(),
      updated_at = now()
    where note_id = p_note_id
      and user_id = v_caller_id;

    perform set_config('app.skip_note_guard', 'off', true);
    return 'accepted';
  else
    delete from public.note_collaborators
    where note_id = p_note_id
      and user_id = v_caller_id;

    return 'declined';
  end if;
end;
$$;

revoke all on function public.respond_to_note_invite(uuid, boolean) from public;
grant execute on function public.respond_to_note_invite(uuid, boolean) to authenticated;

-- 6d. Batch member profiles for all notes the caller owns or collaborates on
-- (Populates owner display names and overlapping collaborator avatars in 1 query)
create or replace function public.list_my_note_members()
returns table (
  note_id uuid,
  user_id uuid,
  email text,
  display_name text,
  avatar_url text,
  permission text,
  status text,
  is_owner boolean,
  invited_at timestamptz,
  accepted_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid := auth.uid();
begin
  if not public.is_approved_user() then
    return;
  end if;

  return query
  with accessible_notes as (
    select n.id, n.user_id as owner_id, true as caller_is_owner
    from public.user_notes n
    where n.user_id = v_caller_id

    union

    select n.id, n.user_id as owner_id, false as caller_is_owner
    from public.note_collaborators c
    inner join public.user_notes n
      on n.id = c.note_id
     and n.status <> 'trashed'
    where c.user_id = v_caller_id
      and c.status = 'accepted'
  )
  -- Owner rows for every accessible note
  select
    an.id as note_id,
    an.owner_id as user_id,
    lower(coalesce(u.email, '')) as email,
    coalesce(
      nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
      nullif(trim(u.raw_user_meta_data ->> 'name'), ''),
      split_part(lower(coalesce(u.email, '')), '@', 1),
      'Owner'
    ) as display_name,
    coalesce(
      nullif(trim(u.raw_user_meta_data ->> 'avatar_url'), ''),
      nullif(trim(u.raw_user_meta_data ->> 'picture'), '')
    ) as avatar_url,
    'owner'::text as permission,
    'accepted'::text as status,
    true as is_owner,
    null::timestamptz as invited_at,
    null::timestamptz as accepted_at
  from accessible_notes an
  left join auth.users u on u.id = an.owner_id

  union all

  -- Collaborator rows (owners see pending + accepted; collaborators see accepted only)
  select
    c.note_id,
    c.user_id,
    lower(coalesce(u.email, '')) as email,
    coalesce(
      nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
      nullif(trim(u.raw_user_meta_data ->> 'name'), ''),
      split_part(lower(coalesce(u.email, '')), '@', 1),
      'Collaborator'
    ) as display_name,
    coalesce(
      nullif(trim(u.raw_user_meta_data ->> 'avatar_url'), ''),
      nullif(trim(u.raw_user_meta_data ->> 'picture'), '')
    ) as avatar_url,
    c.permission,
    c.status,
    false as is_owner,
    c.invited_at,
    c.accepted_at
  from accessible_notes an
  inner join public.note_collaborators c
    on c.note_id = an.id
  left join auth.users u
    on u.id = c.user_id
  where an.caller_is_owner or c.status = 'accepted';
end;
$$;

revoke all on function public.list_my_note_members() from public;
grant execute on function public.list_my_note_members() to authenticated;

-- 6e. Create a snapshot Share Copy link/code/QR (SHR-XXXXXX)
create or replace function public.create_note_share(
  p_note_id uuid,
  p_expires_in_days integer default 30
)
returns table (
  token text,
  expires_at timestamptz,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid := auth.uid();
  v_note record;
  v_display_name text;
  v_token text;
  v_expires_at timestamptz;
  v_created_at timestamptz;
  v_attempt integer := 0;
begin
  if not public.is_approved_user() then
    raise exception 'Approved account required to share cloud links.';
  end if;

  select n.*
  into v_note
  from public.user_notes n
  where n.id = p_note_id
    and n.status <> 'trashed'
    and (n.user_id = v_caller_id or public.is_accepted_collaborator(n.id));

  if v_note.id is null then
    raise exception 'Note not found or you do not have permission to share it.';
  end if;

  select coalesce(
    nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(u.raw_user_meta_data ->> 'name'), ''),
    split_part(lower(coalesce(u.email, '')), '@', 1),
    'Price Checker User'
  )
  into v_display_name
  from auth.users u
  where u.id = v_caller_id;

  v_expires_at := case
    when p_expires_in_days is not null and p_expires_in_days > 0
      then now() + make_interval(days => least(p_expires_in_days, 365))
    else null
  end;

  loop
    v_attempt := v_attempt + 1;
    v_token := public.generate_note_token('SHR', 6);
    begin
      insert into public.note_shares (
        token,
        note_id,
        owner_id,
        owner_display_name,
        snapshot,
        expires_at
      )
      values (
        v_token,
        v_note.id,
        v_caller_id,
        coalesce(v_display_name, 'Price Checker User'),
        jsonb_build_object(
          'title', v_note.title,
          'mode', v_note.mode,
          'text_doc', v_note.text_doc,
          'plain_text', v_note.plain_text,
          'checklist', v_note.checklist,
          'color', v_note.color
        ),
        v_expires_at
      )
      returning public.note_shares.created_at into v_created_at;
      exit;
    exception when unique_violation then
      if v_attempt >= 8 then
        raise exception 'Could not generate a unique share code. Please try again.';
      end if;
    end;
  end loop;

  return query select v_token, v_expires_at, v_created_at;
end;
$$;

revoke all on function public.create_note_share(uuid, integer) from public;
grant execute on function public.create_note_share(uuid, integer) to authenticated;

-- 6f. Lookup a snapshot Share Copy by token (SHR-XXXXXX)
create or replace function public.get_shared_note(p_token text)
returns table (
  token text,
  owner_display_name text,
  snapshot jsonb,
  created_at timestamptz,
  expires_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_token text := upper(trim(coalesce(p_token, '')));
begin
  if not public.is_approved_user() then
    raise exception 'Approved account required to import cloud share links.';
  end if;

  if v_token = '' then
    raise exception 'Share code is required.';
  end if;

  return query
  select
    s.token,
    s.owner_display_name,
    s.snapshot,
    s.created_at,
    s.expires_at
  from public.note_shares s
  where s.token = v_token
    and s.revoked_at is null
    and (s.expires_at is null or s.expires_at > now())
  limit 1;
end;
$$;

revoke all on function public.get_shared_note(text) from public;
grant execute on function public.get_shared_note(text) to authenticated;

-- 6g. Create a Live Collaboration Invite link/code/QR (INV-XXXXXX)
create or replace function public.create_note_collab_invite(
  p_note_id uuid,
  p_permission text default 'editor',
  p_expires_in_hours integer default 168
)
returns table (
  token text,
  permission text,
  expires_at timestamptz,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid := auth.uid();
  v_permission text := lower(trim(coalesce(p_permission, 'editor')));
  v_note record;
  v_token text;
  v_expires_at timestamptz;
  v_created_at timestamptz;
  v_attempt integer := 0;
begin
  if not public.is_approved_user() then
    raise exception 'Approved account required to create collaboration invites.';
  end if;

  if v_permission not in ('editor', 'viewer') then
    raise exception 'Permission must be editor or viewer.';
  end if;

  select n.id, n.user_id, n.status
  into v_note
  from public.user_notes n
  where n.id = p_note_id;

  if v_note.id is null or v_note.user_id <> v_caller_id then
    raise exception 'Only the note owner can create collaboration invite codes.';
  end if;

  if v_note.status = 'trashed' then
    raise exception 'Restore this note from Trash before sharing an invite.';
  end if;

  v_expires_at := case
    when p_expires_in_hours is not null and p_expires_in_hours > 0
      then now() + make_interval(hours => least(p_expires_in_hours, 24 * 30))
    else null
  end;

  loop
    v_attempt := v_attempt + 1;
    v_token := public.generate_note_token('INV', 6);
    begin
      insert into public.note_collab_invites (
        token,
        note_id,
        owner_id,
        permission,
        expires_at
      )
      values (
        v_token,
        p_note_id,
        v_caller_id,
        v_permission,
        v_expires_at
      )
      returning public.note_collab_invites.created_at into v_created_at;
      exit;
    exception when unique_violation then
      if v_attempt >= 8 then
        raise exception 'Could not generate a unique invite code. Please try again.';
      end if;
    end;
  end loop;

  return query select v_token, v_permission, v_expires_at, v_created_at;
end;
$$;

revoke all on function public.create_note_collab_invite(uuid, text, integer) from public;
grant execute on function public.create_note_collab_invite(uuid, text, integer) to authenticated;

-- 6h. Preview a Live Collaboration Invite before confirming Join (INV-XXXXXX)
create or replace function public.get_note_collab_invite_preview(p_token text)
returns table (
  token text,
  note_id uuid,
  owner_id uuid,
  owner_name text,
  owner_avatar_url text,
  permission text,
  title text,
  mode text,
  color text,
  preview_text text,
  item_count integer,
  already_member boolean,
  is_owner boolean,
  expires_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid := auth.uid();
  v_token text := upper(trim(coalesce(p_token, '')));
begin
  if not public.is_approved_user() then
    raise exception 'Approved account required to join live collaboration.';
  end if;

  if v_token = '' then
    raise exception 'Invite code is required.';
  end if;

  return query
  select
    inv.token,
    n.id as note_id,
    n.user_id as owner_id,
    coalesce(
      nullif(trim(o.raw_user_meta_data ->> 'full_name'), ''),
      nullif(trim(o.raw_user_meta_data ->> 'name'), ''),
      split_part(lower(coalesce(o.email, '')), '@', 1),
      'Owner'
    ) as owner_name,
    coalesce(
      nullif(trim(o.raw_user_meta_data ->> 'avatar_url'), ''),
      nullif(trim(o.raw_user_meta_data ->> 'picture'), '')
    ) as owner_avatar_url,
    inv.permission,
    n.title,
    n.mode,
    n.color,
    public.build_note_preview_text(n.mode, n.plain_text, n.checklist) as preview_text,
    case
      when n.mode = 'checklist' and jsonb_typeof(coalesce(n.checklist, '[]'::jsonb)) = 'array'
        then jsonb_array_length(n.checklist)
      else 0
    end as item_count,
    (
      n.user_id = v_caller_id
      or exists (
        select 1
        from public.note_collaborators c
        where c.note_id = n.id
          and c.user_id = v_caller_id
          and c.status = 'accepted'
      )
    ) as already_member,
    (n.user_id = v_caller_id) as is_owner,
    inv.expires_at
  from public.note_collab_invites inv
  inner join public.user_notes n
    on n.id = inv.note_id
   and n.status <> 'trashed'
  left join auth.users o
    on o.id = n.user_id
  where inv.token = v_token
    and inv.revoked_at is null
    and (inv.expires_at is null or inv.expires_at > now())
  limit 1;
end;
$$;

revoke all on function public.get_note_collab_invite_preview(text) from public;
grant execute on function public.get_note_collab_invite_preview(text) to authenticated;

-- 6i. Accept & join a Live Collaboration Invite (via QR, deep link, or INV-XXXXXX code)
create or replace function public.accept_note_collab_invite(p_token text)
returns table (
  note_id uuid,
  permission text,
  status text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid := auth.uid();
  v_token text := upper(trim(coalesce(p_token, '')));
  v_inv record;
  v_final_permission text;
begin
  if not public.is_approved_user() then
    raise exception 'Approved account required to join live collaboration.';
  end if;

  if v_token = '' then
    raise exception 'Invite code is required.';
  end if;

  select inv.note_id, inv.owner_id, inv.permission
  into v_inv
  from public.note_collab_invites inv
  inner join public.user_notes n
    on n.id = inv.note_id
   and n.status <> 'trashed'
  where inv.token = v_token
    and inv.revoked_at is null
    and (inv.expires_at is null or inv.expires_at > now())
  limit 1;

  if v_inv.note_id is null then
    raise exception 'This collaboration invite is invalid, expired, or revoked.';
  end if;

  if v_inv.owner_id = v_caller_id then
    return query select v_inv.note_id, 'owner'::text, 'owner'::text;
    return;
  end if;

  perform set_config('app.skip_note_guard', 'on', true);

  insert into public.note_collaborators (
    note_id,
    user_id,
    permission,
    status,
    invited_by,
    invited_at,
    accepted_at
  )
  values (
    v_inv.note_id,
    v_caller_id,
    v_inv.permission,
    'accepted',
    v_inv.owner_id,
    now(),
    now()
  )
  on conflict (note_id, user_id) do update
  set
    status = 'accepted',
    accepted_at = coalesce(public.note_collaborators.accepted_at, now()),
    -- Never downgrade an existing accepted editor to viewer via a viewer link
    permission = case
      when public.note_collaborators.status = 'accepted'
           and public.note_collaborators.permission = 'editor'
        then 'editor'
      else excluded.permission
    end,
    updated_at = now()
  returning public.note_collaborators.permission into v_final_permission;

  perform set_config('app.skip_note_guard', 'off', true);
  return query select v_inv.note_id, v_final_permission, 'accepted'::text;
end;
$$;

revoke all on function public.accept_note_collab_invite(text) from public;
grant execute on function public.accept_note_collab_invite(text) to authenticated;

-- 7. 30-Day Trash Auto-Purge Functions & Safe pg_cron Guard

-- 7a. Global purge (called by daily pg_cron job or service_role)
create or replace function public.purge_expired_trashed_notes()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted integer := 0;
begin
  delete from public.user_notes
  where status = 'trashed'
    and trashed_at is not null
    and trashed_at < now() - interval '30 days';

  get diagnostics v_deleted = row_count;

  -- Clean up expired share & collab tokens older than 30 days past expiration
  delete from public.note_shares
  where expires_at is not null
    and expires_at < now() - interval '30 days';

  delete from public.note_collab_invites
  where expires_at is not null
    and expires_at < now() - interval '30 days';

  return v_deleted;
end;
$$;

revoke all on function public.purge_expired_trashed_notes() from public;
grant execute on function public.purge_expired_trashed_notes() to service_role;

-- 7b. Per-user purge fallback (called by client sync on startup/manual sync)
create or replace function public.purge_my_expired_trashed_notes()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted integer := 0;
begin
  if not public.is_approved_user() then
    return 0;
  end if;

  delete from public.user_notes
  where user_id = auth.uid()
    and status = 'trashed'
    and trashed_at is not null
    and trashed_at < now() - interval '30 days';

  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.purge_my_expired_trashed_notes() from public;
grant execute on function public.purge_my_expired_trashed_notes() to authenticated;

-- 7c. Safe pg_cron scheduling (never errors if pg_cron extension is not yet enabled)
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from pg_namespace where nspname = 'cron') then
    execute $unschedule$
      select cron.unschedule(jobid)
      from cron.job
      where jobname = 'purge-expired-trashed-notes';
    $unschedule$;

    execute $schedule$
      select cron.schedule(
        'purge-expired-trashed-notes',
        '0 3 * * *',
        'select public.purge_expired_trashed_notes();'
      );
    $schedule$;
  else
    raise notice 'pg_cron is not enabled yet; skipping daily cron registration. Enable pg_cron in Supabase Dashboard -> Database -> Extensions (or run: create extension if not exists pg_cron;) and re-run this script.';
  end if;
end;
$$;

-- 8. Enable Supabase Realtime on Lists & Notes tables (idempotent)

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.user_note_labels;
    exception when duplicate_object then
      null;
    end;

    begin
      alter publication supabase_realtime add table public.user_notes;
    exception when duplicate_object then
      null;
    end;

    begin
      alter publication supabase_realtime add table public.note_collaborators;
    exception when duplicate_object then
      null;
    end;
  end if;
end;
$$;
