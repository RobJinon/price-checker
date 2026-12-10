# Plan: New Account Email Notifications (Owner, Developer, Admin)

> **Status:** Draft / Planning (not yet implemented)
> **Goal:** Send an email notification to approved `owner`, `developer`, and `admin` users whenever a brand-new account signs into the app for the first time, with a per-user opt-out toggle in Settings.

---

## Agreed Requirements

1. **Trigger condition:** Every new account that signs in for the first time (`AFTER INSERT ON auth.users`), regardless of whether the email was pre-approved or is pending approval.
2. **Email provider / domain:** None set up yet. Plan defaults to **Brevo** (free tier: 300 emails/day, simple REST API, supports verifying a single personal/Gmail sender address without requiring a custom domain). Provider logic will be isolated in a small `sendEmail()` helper so switching to **Resend** (with a custom domain) later is a one-function swap.
3. **Recipients & delivery:** Send **one email** with `To` and `CC`, including **all available details** about the new account.
4. **Opt-out toggle:** Notify every approved `owner`, `developer`, and `admin` by default, with a toggle in the app allowing each of them to opt out individually.

---

## Architecture Overview

Handled server-side via Supabase so email API keys never touch the Expo client and notifications fire reliably across Android, iOS, and web:

```text
New Google Sign-In
  └─► INSERT into auth.users
        └─► Postgres Trigger (AFTER INSERT)
              └─► INSERT into public.new_user_notification_logs (status = 'queued')
                    └─► Supabase Database Webhook (with x-webhook-secret header)
                          └─► Supabase Edge Function: notify-new-user
                                ├─► Queries public.approved_users for opted-in owner/developer/admin
                                ├─► Sends email via Brevo REST API (To + CC)
                                └─► Updates log row to 'sent' | 'skipped' | 'failed'
```

**Why use `public.new_user_notification_logs` + Database Webhook?**
- Supabase Dashboard Database Webhooks work directly on `public.*` tables (not `auth.users`).
- Provides an automatic audit/delivery log and deduplication (`user_id` unique constraint).
- Email delivery errors can never block or break a user's Google sign-in.

---

## Existing Codebase Context

- **Auth & Roles SQL:** `supabase/user_roles_and_approval.sql`
  - Table: `public.approved_users` (`email`, `role` in `('owner', 'developer', 'admin', 'editor')`, `status` in `('approved', 'pending', 'banned')`, `note`, `updated_at`, `updated_by`)
  - RPC: `public.get_my_access()` returns `is_approved`, `is_banned`, `role`, `status`
- **Auth Context:** `context/auth-context.tsx`
  - Google OAuth via `signInWithGoogle()`
  - Calls `supabase.rpc('get_my_access')` in `refreshApproval()`
  - `canManageUsers = canEdit && (role === 'owner' || role === 'developer' || role === 'admin')`
- **Settings Screen:** `app/(tabs)/settings/index.tsx`
  - Has an **Administration** section gated by `canManageUsers` (currently contains the **User Management** navigation row).

---

## Implementation Plan

### 1. Database Migration (`supabase/new_user_email_notifications.sql`)

1. **Add opt-out column to `public.approved_users`:**
   - `notify_on_new_user boolean not null default true`
2. **Update `public.get_my_access()`:**
   - Include `notify_on_new_user boolean` in the returned table (defaulting to `true`).
3. **Add `public.set_my_new_user_notifications(enabled boolean)` RPC:**
   - `security definer` function.
   - Verifies caller is an authenticated, approved `owner`, `developer`, or `admin` (can reuse `public.assert_user_manager()`).
   - Updates only the caller's own `notify_on_new_user` column in `public.approved_users`.
4. **Create `public.new_user_notification_logs` table:**
   - Columns:
     - `id uuid primary key default gen_random_uuid()`
     - `user_id uuid not null unique`
     - `email text not null`
     - `full_name text`
     - `avatar_url text`
     - `provider text`
     - `access_status text not null` (`'pending' | 'approved' | 'banned'`)
     - `assigned_role text`
     - `note text`
     - `recipients_to text[]`
     - `recipients_cc text[]`
     - `status text not null default 'queued'` (`'queued' | 'sent' | 'skipped' | 'failed'`)
     - `error_message text`
     - `created_at timestamptz not null default now()`
     - `sent_at timestamptz`
   - Enable RLS with no client policies (service role only).
5. **Create `AFTER INSERT ON auth.users` trigger:**
   - Extracts `id`, `email`, `full_name`/`name`, `avatar_url`/`picture`, `raw_app_meta_data ->> 'provider'`.
   - Looks up `public.approved_users` by lowercase email to capture pre-approved `status`, `role`, and `note` (defaults to `access_status = 'pending'`).
   - Inserts a `queued` row into `public.new_user_notification_logs` (`on conflict (user_id) do nothing`).

### 2. Supabase Edge Function (`supabase/functions/notify-new-user/index.ts`)

1. **Webhook verification:**
   - Reject requests missing or mismatching `x-webhook-secret` against `Deno.env.get('WEBHOOK_SECRET')`.
2. **Recipient query (using `SUPABASE_SERVICE_ROLE_KEY`):**
   - Fetch from `public.approved_users` where:
     - `status = 'approved'`
     - `role in ('owner', 'developer', 'admin')`
     - `notify_on_new_user = true`
   - Recipient split:
     - **`To`:** Opted-in `owner` emails (falls back to first opted-in developer/admin if all owners opted out).
     - **`CC`:** Opted-in `developer` and `admin` emails.
   - If zero recipients are opted in, mark log row `status = 'skipped'` and return `200`.
3. **Email content (HTML + plain-text fallback):**
   - **Subject:** `[Price Checker] New Account Signed In: <Full Name or Email> (<Pending Approval | Pre-approved>)`
   - **Body details:**
     - Avatar image (with initials fallback)
     - Full Name & Email address
     - Current Access Status badge (`Pending Approval`, `Pre-approved`, or `Banned`) + pre-assigned Role & Note (if any)
     - Auth Provider (e.g., `google`)
     - Supabase User ID (UUID)
     - First Sign-In Timestamp (local timezone + UTC)
     - Reminder: *"Open Price Checker → Settings → User Management to approve, assign a role, or manage this account."*
4. **Email dispatch (`sendEmail()` helper):**
   - Calls Brevo `POST https://api.brevo.com/v3/smtp/email` using `BREVO_API_KEY`, `NOTIFICATION_FROM_EMAIL`, `NOTIFICATION_FROM_NAME`.
   - Updates `public.new_user_notification_logs` with `status = 'sent'`, `sent_at = now()`, `recipients_to`, `recipients_cc` (or `status = 'failed'` + `error_message` on failure).

### 3. Mobile App UI (`Opt-Out Toggle`)

1. **`context/auth-context.tsx`:**
   - Add `notifyOnNewUser: boolean` state (loaded from `get_my_access()`, defaults to `true`).
   - Add `setNotifyOnNewUser(enabled: boolean): Promise<boolean>` calling `supabase.rpc('set_my_new_user_notifications', { enabled })` with optimistic update, rollback on error, and alert/haptics.
2. **`app/(tabs)/settings/index.tsx`:**
   - Inside the existing **Administration** section (`canManageUsers`), add a toggle row below **User Management** using `@/components/ui/switch`:
     - **Label:** `New Account Email Alerts`
     - **Description:** `Receive an email when a new user signs in for the first time`

---

## One-Time Setup & Verification Checklist

- [ ] Create free Brevo account, verify sender email address, and copy API key.
- [ ] Run `supabase/new_user_email_notifications.sql` in Supabase Dashboard → SQL Editor.
- [ ] Set Edge Function secrets: `BREVO_API_KEY`, `NOTIFICATION_FROM_EMAIL`, `NOTIFICATION_FROM_NAME`, `WEBHOOK_SECRET`.
- [ ] Deploy Edge Function: `supabase functions deploy notify-new-user --no-verify-jwt`.
- [ ] Configure Supabase Database Webhook: `public.new_user_notification_logs` (`INSERT`) → Edge Function URL with header `x-webhook-secret`.
- [ ] Test opt-out toggle in **Settings → Administration** (persists across reload).
- [ ] Test with a fresh Google account sign-in and verify email delivery, `To`/`CC` headers, opt-out exclusion, and `new_user_notification_logs` row.

---

## Open Decisions to Confirm Before Implementing

- Confirm **`To` vs `CC` split** (currently planned as `To = Owners`, `CC = Developers & Admins`).
- Confirm **display timezone** for the sign-in timestamp in the email (e.g., `Asia/Manila` / PHT).
- Any additional changes/requirements to incorporate before implementation starts.
