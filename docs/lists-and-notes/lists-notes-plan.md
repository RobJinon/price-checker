# Lists & Notes Feature — Architecture & Implementation Plan (v4)

> [!NOTE]
> **Planning Phase Only (Awaiting Final Go-Ahead):** Open the interactive feature showcase in [lists-notes-preview.html](./lists-notes-preview.html) alongside this plan before confirming we should begin Step 1.

---

## 1. Confirmed Decisions Summary

| Area | Confirmed Choice |
| :--- | :--- |
| **Feature Name** | **Lists & Notes** (internal slug: `notes` -> `app/(tabs)/notes.tsx`, `components/notes/`, `context/notes-context.tsx`, `supabase/notes.sql`) |
| **Cloud Sync & Collab Access** | **Approved accounts only** (`public.is_approved_user()`). Guests & `pending` users use Lists & Notes **100% locally offline** (including JSON backup export/import) and auto-merge upon approval. |
| **Rich Text Editor** | **Option A — Offline `react-native-webview` WYSIWYG editor** (inline Bold, Italic, Sm / Body / H2 / H1 while typing, synced with `useAppTheme()`, zero CDN dependency). Cards render native `<Text>` spans for 60fps scrolling. |
| **Local Storage** | **`AsyncStorage` + local sync outbox** behind a swappable `services/notes-local-storage.ts` interface (can migrate to `expo-sqlite` later without changing Context/UI). |
| **Sharing & Collaboration** | **Both supported separately:** (1) **Collaborators (`UserPlus`)** for live multi-user editing via Supabase Realtime, and (2) **Share Copy (`Share2`)** for snapshot Link / Short Code (`SHR-...`) / QR / Plain Text imports. |
| **Adding Collaborators** | **Exact email lookup only** (privacy-safe: no browsable directory of other users' emails) **+ Collab Invite Link / Short Code (`INV-...`) & QR**. |
| **Collaborator Roles** | **Both `Can edit` (`editor`) and `View only` (`viewer`)** permissions. |
| **Invite Notifications** | **Yes** — email invites trigger a push notification via existing `public.notification_events` + `dispatch-notification` Edge Function, deep-linking straight to **Pending Invites**. |

---

## 2. Expandable Swipe-Up Bottom Tab Bar (Updated UI Layout)

Currently [app/(tabs)/_layout.tsx](../../app/(tabs)/_layout.tsx) renders 5 fixed tabs (`Cart`, `Products`, elevated `Scanner` FAB, `Stores`, `Settings`).

- **Custom Tab Bar:** `<Tabs tabBar={(props) => <ExpandableTabBar {...props} />}>` built with **`react-native-gesture-handler`** (`Gesture.Pan()`) + **`react-native-reanimated` v4** (already installed).
- **Stacked & Centered Pull Handle with Clear FAB Spacing:**
  - Centered horizontal swipe line indicator (`w-10 h-1 rounded-full`) stacked **vertically above** the centered `"Swipe up for more"` label (never side-by-side).
  - Generous **bottom margin (`mb-4` / ~16–18px clearance)** below the `"Swipe up for more"` label so the raised circular **Scanner** button (`-mt-4` / `-mt-5`) never clips behind or overlaps the text.
  - Shows a subtle red indicator dot next to the handle label (and a numeric badge on the **Lists & Notes** tile inside the expanded tray) whenever the user has **Pending Invites**.
- **Hidden Overflow Routes:** Register `notes` in `(tabs)/_layout.tsx` with `options={{ href: null }}` so the expandable tab bar remains visible while using **Lists & Notes**. All 5 existing tab headers (`Cart`, `Products`, `Scanner`, `Stores`, `Settings`) remain **completely untouched**—users reach **Lists & Notes** via the swipe-up bottom tab bar (and notification/QR deep links).
- **Extensible Registry (`constants/tab-destinations.ts`):** Overflow items render in a matching 5-column row at the **exact same icon size and label proportions** as the primary 5 tabs (`24px` icon + `11px` label + matching badge positioning), with a **transparent active background** (highlighting active state via icon & label brand tint just like the primary tabs) so future tools drop into the tray cleanly.
- **Android System Gesture Safety:** `Gesture.Pan()` listens across the entire tab bar surface (well above Android's bottom gesture edge) plus supports 1-tap toggle on the pull handle.

---

## 3. Core Google Keep Experience

### 3.1 Unified Note Data Model
Each note supports instant switching between **Text Mode** and **Checklist Mode**, plus per-item timestamps for clean collaborative merging:

```ts
export type NoteColorId =
  | 'default' | 'coral' | 'peach' | 'sand' | 'mint'
  | 'sage' | 'fog' | 'dusk' | 'blossom' | 'clay';

export type NoteMode = 'text' | 'checklist';
export type NoteStatus = 'active' | 'archived' | 'trashed';
export type CollaboratorPermission = 'editor' | 'viewer';
export type CollaboratorInviteStatus = 'pending' | 'accepted';

export type ChecklistItem = {
  id: string;        // UUIDv4 (enables per-item conflict merge)
  text: string;
  checked: boolean;
  indent?: 0 | 1;    // Optional 1-level Keep sub-item
  updatedAt: string; // ISO timestamp for concurrent offline merges
};

export type RichTextBlock = {
  id: string;
  size: 'sm' | 'md' | 'lg' | 'xl'; // Small, Body, H2, H1
  spans: { text: string; bold?: boolean; italic?: boolean }[];
};

export type NoteCollaborator = {
  userId: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  permission: CollaboratorPermission;
  inviteStatus: CollaboratorInviteStatus;
};

export type PendingNoteInvite = {
  noteId: string;
  ownerId: string;
  ownerName: string;
  ownerAvatarUrl: string | null;
  permission: CollaboratorPermission;
  title: string;
  mode: NoteMode;
  color: NoteColorId;
  previewText: string;
  itemCount: number;
  invitedAt: string;
};
```

### 3.2 Option A — Offline WebView WYSIWYG Text Editor
- Self-contained offline HTML/CSS/JS `contenteditable` editor embedded inside `components/notes/note-rich-text-editor.tsx` (`react-native-webview`) — zero CDN or internet dependency.
- Live-synced with `useAppTheme()` and the active note color preset so Light, Dark, AMOLED, and Tinted themes render seamlessly.
- Native React Native formatting toolbar pinned above the keyboard: **Bold (`B`)**, **Italic (`I`)**, and **Text Size (`Sm` / `Body` / `H2` / `H1`)**.
- **Note cards** render `RichTextBlock[]` natively via nested `<Text>` spans for 60fps scrolling.

### 3.3 Exact Google Keep Checklist Behavior & Mode Switching
- **Enter** creates & focuses the next unchecked item; **Backspace** on an empty item removes it and focuses the previous item; **+ List item** appends below unchecked items.
- **Checking an item** moves it into a collapsible **"N Checked items"** section at the bottom with strikethrough; unchecking moves it back up.
- **Drag-to-Reorder Handle:** A clean **3-horizontal-lines drag grip icon** sits beside each unchecked checkbox (no up/down arrows) for smooth vertical drag-to-reorder + quick menu actions (**Uncheck all** / **Delete checked items**).
- **Text ↔ Checklist toggle:** Text → Checklist splits every line/block (`<div>`, `<p>`, `<br>`, and embedded `\n` newlines, ignoring empty lines) into its own separate unchecked checklist item while preserving inline text within each line; Checklist → Text merges items into separate text lines (prompting if checked items exist).

### 3.4 Feed, Search, Grid/List, Swipe-to-Delete, Confirmations, Sidebar Drawer, Archive & Trash
- **Header:** Mix B [ScreenHeader](../../components/screen-header.tsx) with left hamburger button (carrying a red count badge when invites are pending) + swipe-from-left-edge drawer support, manual Sync button, Grid/List toggle (2-column Masonry vs. single-column List), and Sort popover (`Default`, `Date modified`, `Date created`).
- **List-View Swipe Controls (`ReanimatedSwipeable`):** In **List view**, swiping left on any note card smoothly reveals a red **Delete** button (or **Leave** for collaborative notes owned by someone else). Tapping it opens a confirmation dialog before performing the action.
- **Destructive Action Confirmations (`useAlertDialog().showConfirm()`):**
  - **Move to Trash** (with an explicit warning if the note has collaborators: *"Moving to Trash removes it for everyone and deletes it after 30 days."*).
  - **Delete forever** & **Empty Trash**.
  - **Leave shared note** (for collaborators: *"You will lose access unless the owner invites you again."*).
- **Sidebar Drawer:**
  - **All Lists & Notes**
  - **Shared & Live Collab** *(accepted collaborative lists you own or joined)*
  - **Pending Invites** *(with live red count badge for unaccepted email invites)*
  - **Labels** *(collapsible list with counts, **Edit** button for inline rename/delete, and **+ Create new label** at bottom)*
  - **Archive**
  - **Trash** *(30-day auto-delete notice banner, countdown per card, **Restore**, **Delete forever**, **Empty Trash**)*
  - **Import / Join by Link or Code** *(paste a share link, collab invite link, or short code remotely without scanning a QR)*
  - **Scan Share / Invite QR** *(1-tap shortcut directly to the main Scanner tab)*
  - **Export & Import Backup** + **Sync Status & Manual Sync Now** footer
- **Floating Add Button (FAB):** Bottom-right `+` button with speed-dial (**New Checklist** / **New Text Note**).

---

## 4. Collaboration Invites, Pending Inbox & Unified QR Scanning

### 4.1 How Users See & Respond to Pending Invites
Email invites follow an explicit **`pending` → `accepted` / declined** flow so other people's notes never appear uninvited in your feed:

1. **Email Invite Flow (Exact Email Only):**
   - Owner taps `UserPlus` → enters an exact email → selects **`Can edit`** or **`View only`** → taps **Send Invite**.
   - Server RPC `invite_note_collaborator_by_email` validates the target email belongs to an approved account (never leaking a list of other users), creates a `note_collaborators` row with `status = 'pending'`, and inserts a `'note_collaborator_invited'` event into `public.notification_events`.
   - The owner sees a **`Pending`** pill next to that collaborator and can adjust their role or cancel the invite anytime.
2. **Where Recipients See Unaccepted Invites (4 Cohesive Touchpoints):**
   - **Push Notification:** Existing `dispatch-notification` sends an Expo Push alert (*"Alex Rivera invited you to edit Weekend BBQ Shopping List"*). Tapping it deep-links directly to **Pending Invites**.
   - **Expandable Tab Bar & Tray Tile:** A red dot appears beside the swipe-up handle text and a numeric count badge appears on the **Lists & Notes** tile inside the swipe-up tray (matching `Cart` and `Settings` badges).
   - **Top-of-Screen Banner:** Inside **Lists & Notes**, whenever `pendingInvites.length > 0`, a banner shows *"1 pending collaboration invite — Review →"*.
   - **Sidebar `Pending Invites` View:** Lists each pending invite card with owner avatar/name, note title, role badge (`Can edit` / `View only`), preview items, and **`Accept & Join`** / **`Decline`** buttons.
   - **Realtime Update:** Because `note_collaborators` is in `supabase_realtime`, incoming invites pop into the banner and badge live without restarting the app!
3. **Collab Invite Link, Short Code & QR (Instant Join):**
   - Inside the Collaborators dialog, the owner can generate a **Collab Invite Link / Short Code (`INV-XXXXXX`) & QR** (`price-checker://notes/collab/INV-...`).
   - Whether the recipient scans the QR in person, taps the link in chat, or pastes the `INV-XXXXXX` code into **Import / Join by Link or Code**, they preview the note via `get_note_collab_invite_preview(p_token)` and tap **"Join Live Collaboration"** (`accept_note_collab_invite(p_token)`) to join immediately with `status = 'accepted'` (skipping Pending Invites).

### 4.2 Where Users Scan Share & Invite QRs (Unified Main Scanner!)
- **Yes — everything uses the existing main `Scanner` tab ([app/(tabs)/index.tsx](../../app/(tabs)/index.tsx))!**
  - Your `CameraView` already has `'qr'` enabled in `barcodeScannerSettings`—zero duplicated camera code or extra permission dialogs.
  - Inside `handleBarcodeScanned`, `parseListsNotesQr(result.data)` runs **before** `findProductByBarcode(result.data)`:
    1. **Snapshot Share QR** (`price-checker://notes/share/<token>` or dev/alpha variants) → opens **`SharedNoteImportDialog`** (*Import Copy to My Lists & Notes*).
    2. **Live Collab Invite QR** (`price-checker://notes/collab/<token>` or dev/alpha variants) → opens **`CollabInviteJoinDialog`** (*Join Live Collaboration* — gated to approved accounts).
    3. **All other barcodes/QRs** → runs your exact existing product lookup flow untouched.
- **Remote Import / Join Without Scanning QR (`import-by-code-dialog.tsx`):** Since users often share lists remotely across chats (Messenger, WhatsApp, SMS) and cannot scan a QR in person, the Sidebar Drawer and Pending Invites view include **Import / Join by Link or Code**. Standardized short-code prefixes (**`SHR-XXXXXX`** for Snapshot Copies and **`INV-XXXXXX`** for Live Collab Invites) make pasting either a full link (`price-checker://notes/share/SHR-...` or `price-checker://notes/collab/INV-...`) or a bare short code 100% unambiguous—automatically opening the matching preview confirmation dialog (`expo-clipboard` powers 1-tap Copy & Paste).
- **Convenient QR Shortcut Inside Lists & Notes:** Both the Sidebar Drawer and the **Pending Invites** screen also include a **"Scan Share / Invite QR"** button that navigates straight to the main `Scanner` tab (`router.push('/(tabs)')`).
- **Chat Links & OS Camera App:** Dedicated Expo Router deep-link screens (`app/notes/share/[token].tsx` and `app/notes/collab/[token].tsx`) mean tapping a link sent in Messenger/WhatsApp (or scanning with the phone's built-in camera) also opens Price Checker straight into the Import / Join confirmation sheet!

### 4.3 Shared Note Content vs. Personal Per-User State
- **Shared live across collaborators:** `title`, `mode`, `text_doc`, `checklist`, `color`, `updated_at`, `updated_by`.
- **Personal per user (stored per collaborator row):** `is_pinned`, `is_archived`, `label_ids`, `sort_order`.
- **Owner-only Trash:** Only the **Owner** can trash a shared note (with a warning confirmation); **Collaborators** see **"Leave shared note"** instead of Trash.
- **`View only` Enforcement:** Viewers see a clean *"View-only access • Live updates sync automatically"* banner, can still pin/archive/label the note personally, and cannot edit content (enforced both in UI and in Postgres RLS!).
- **Live Presence + Per-Item Checklist Merge:** Realtime Presence channel `note:<noteId>` shows *"Maria is editing..."*, and offline concurrent checklist edits merge by item `id` + `updatedAt` so checkmarks are never lost.

---

## 5. Offline-First Storage & Approved-Only Sync Flow

```mermaid
flowchart LR
  Action["User Edit / Check / Pin / Delete"] --> Local["1. Instant AsyncStorage Save (0ms)"]
  Local --> Gate{"Approved Account?"}
  Gate -- "No (Guest / Pending)" --> LocalOnly["Stay Local-Only (Full Offline Notes + JSON Backup)"]
  Gate -- "Yes" --> Outbox["2. Append to Sync Outbox + Tombstones"]
  Outbox --> Net{"Online?"}
  Net -- "No" --> OfflineBadge["Badge: Offline / N Queued"]
  Net -- "Yes (1.5s Debounce / Reconnect / Manual Sync)" --> Push["3. Push Upserts & Deletes to Supabase"]
  Push --> DB["Supabase Postgres (RLS: is_approved_user)"]
  DB --> Pull["4. Delta Pull + Per-Item Checklist Merge"]
  DB -. "Supabase Realtime (notes, collaborators, Presence)" .-> Pull
  Pull --> Local
```

- **Sign-In / Approval Merge:** Local notes created before sign-in/approval automatically adopt `ownerId = user.id` and sync on first approved sign-in.
- **Sign-Out Isolation:** `AuthProvider.registerBeforeSignOut()` unsubscribes Realtime channels and scopes local cache per account so switching accounts never leaks private or shared notes.

---

## 6. Supabase Schema, RLS, Notifications & 30-Day Trash Purge

### New Migration: `supabase/notes.sql`
1. **`public.user_note_labels`** — User's personal labels (`id`, `user_id`, `name`, `sort_order`, `created_at`, `updated_at`, unique `(user_id, lower(name))`).
2. **`public.user_notes`** — Note content + owner personal state (`id`, `user_id`, `title`, `mode`, `text_doc jsonb`, `plain_text`, `checklist jsonb`, `color`, `is_pinned`, `status` `'active' | 'archived' | 'trashed'`, `trashed_at`, `label_ids uuid[]`, `sort_order`, `version`, `updated_by`, `created_at`, `updated_at`).
3. **`public.note_collaborators`** — Collaborator memberships, invite lifecycle & collaborator's personal state:
   - `note_id uuid references public.user_notes(id) on delete cascade`
   - `user_id uuid references auth.users(id) on delete cascade`
   - `permission text not null default 'editor' check (permission in ('editor', 'viewer'))`
   - `status text not null default 'pending' check (status in ('pending', 'accepted'))`
   - `is_pinned boolean not null default false`, `is_archived boolean not null default false`, `label_ids uuid[] not null default '{}'`, `sort_order int not null default 0`
   - `invited_by uuid references auth.users(id)`, `invited_at timestamptz not null default now()`, `accepted_at timestamptz`
   - `primary key (note_id, user_id)`
4. **`public.note_shares`** — Snapshot share links, short codes & QRs (`token text primary key` with standardized **`SHR-XXXXXX`** prefix, `note_id`, `owner_id`, `owner_display_name`, `snapshot jsonb`, `expires_at`, `revoked_at`, `created_at`).
5. **`public.note_collab_invites`** — Live Collab Invite links, short codes & QRs (`token text primary key` with standardized **`INV-XXXXXX`** prefix, `note_id`, `owner_id`, `permission`, `expires_at`, `revoked_at`, `created_at`).

### Key RPCs & Security (`public.is_approved_user()`)
- Recursion-safe `SECURITY DEFINER` helpers: `is_note_owner(p_note_id)`, `is_accepted_collaborator(p_note_id)`, `can_edit_shared_note(p_note_id)`.
- **`user_notes` RLS:** Only owner or **`accepted`** approved collaborators can `SELECT`; only owner or **`accepted` `editor`** collaborators can `UPDATE` (with `BEFORE UPDATE` trigger blocking non-owners from modifying `user_id`, `status = 'trashed'`, `trashed_at`, or owner's `is_pinned`/`label_ids`); only owner can `DELETE`.
- **`invite_note_collaborator_by_email(p_note_id uuid, p_email text, p_permission text)`:** Validates caller owns the note and is approved, matches exact case-insensitive email in `approved_users` (`status = 'approved'`) joined with `auth.users`, inserts `status = 'pending'`, and emits `'note_collaborator_invited'` to `public.notification_events`.
- **`list_my_pending_note_invites()`:** Returns summary metadata for the caller's `status = 'pending'` invites without exposing full unaccepted notes into the main feed.
- **`respond_to_note_invite(p_note_id uuid, p_accept boolean)`:** Accepts (`status = 'accepted'`, `accepted_at = now()`) or declines (deletes pending row).
- **`get_shared_note(p_token text)`**, **`get_note_collab_invite_preview(p_token text)`**, & **`accept_note_collab_invite(p_token text)`:** Secure token lookup/preview/redemption for Snapshot Share (`SHR-...`) and Live Collab Invite (`INV-...`) QRs, deep links, and pasted short codes—ensuring users always preview title, owner, permission, and sample items before confirming join.
- **Label Cleanup Trigger:** `AFTER DELETE ON public.user_note_labels` removes the deleted label UUID from both `user_notes.label_ids` and `note_collaborators.label_ids` for that user.
- **30-Day Trash Auto-Purge (Safe `pg_cron` Guard):** Daily Supabase `pg_cron` job deleting trashed notes older than 30 days—wrapped in an extension existence check (`pg_extension` / `cron` schema guard) so running `supabase/notes.sql` succeeds cleanly even if `pg_cron` isn't enabled yet—paired with a 1-line SQL snippet to enable `pg_cron` plus a client-side startup/sync cleanup guard.
- **Notifications Pipeline Update (`supabase/notes.sql` + `supabase/functions/dispatch-notification/index.ts`):**
  - Extend `public.notification_events.event_type` check constraint to include `'note_collaborator_invited'`.
  - Add handler in `dispatch-notification/index.ts` that looks up the invited user's enabled `user_push_tokens` and dispatches an Expo Push notification (`title: "List Collaboration Invite"`, `body: "<Owner> invited you to <edit/view> <Title>"`, `data: { type: 'note_collaborator_invited', route: '/(tabs)/notes', view: 'invites', noteId }`) without leaking internal admin notes.
  - Wire deep-link tap handling in `lib/notification-helpers.ts` & `context/notifications-context.tsx` to navigate straight to `/(tabs)/notes?view=invites`.

---

## 7. Codebase Placement Map & Package Impact

Aligned with [PROJECT_STRUCTURE.md](../../PROJECT_STRUCTURE.md):

| Layer | Planned Files |
| :--- | :--- |
| **Routes (`app/`)** | `app/(tabs)/_layout.tsx`, `app/(tabs)/notes.tsx`, `app/notes/share/[token].tsx`, `app/notes/collab/[token].tsx` |
| **Navigation UI** | `components/navigation/expandable-tab-bar.tsx`, `constants/tab-destinations.ts` |
| **Notes UI (`components/notes/`)** | `notes-header.tsx`, `notes-filter-bar.tsx`, `notes-sidebar-drawer.tsx`, `pending-invites-view.tsx`, `note-card.tsx`, `notes-masonry-list.tsx`, `notes-fab.tsx`, `note-editor-dialog.tsx`, `note-rich-text-editor.tsx` (Option A WebView), `note-checklist-editor.tsx`, `note-color-picker.tsx`, `note-presence-bar.tsx`, `collaborators-dialog.tsx`, `label-manager-dialog.tsx`, `share-note-dialog.tsx`, `import-by-code-dialog.tsx`, `shared-note-import-dialog.tsx`, `collab-invite-join-dialog.tsx`, `backup-import-export-dialog.tsx` |
| **Scanner & Notification Updates** | `app/(tabs)/index.tsx` (QR interception), `lib/notification-helpers.ts` & `context/notifications-context.tsx` (invite tap deep-link) |
| **Context (`context/`)** | `context/notes-context.tsx` (mounted below `AuthProvider` and `NotificationsProvider` in `app/_layout.tsx`) |
| **Hooks (`hooks/`)** | `hooks/use-notes-sync.ts` (debounced push, reconnect/foreground sync, manual sync, Realtime & Presence) |
| **Pure Helpers (`lib/`)** | `lib/notes-helpers.ts` (filtering, sorting, masonry layout, Text↔Checklist conversion, per-item checklist merge, 30-day trash countdown, QR parser, JSON backup validator) |
| **Services (`services/`)** | `services/notes-local-storage.ts`, `services/notes-backup.ts` |
| **Constants & Types** | `constants/note-colors.ts`, `data/notes-types.ts` |
| **Backend (`supabase/`)** | `supabase/notes.sql`, `supabase/functions/dispatch-notification/index.ts` |

### Packages to Install (1 EAS Native Rebuild Covers All)
- **Pure JS:** `qrcode` + `@types/qrcode` (SVG QR rendering with existing `react-native-svg`)
- **Native Expo Modules (`pnpm expo install`):** `react-native-webview`, `expo-clipboard` (1-tap Copy & Paste for share/collab links & codes), `expo-file-system`, `expo-sharing`, `expo-document-picker`, `@react-native-community/netinfo`

---

## 8. Phased Implementation Checkpoints

Each step concludes with `pnpm tsc --noEmit`, verification notes, and a Conventional Commit summary:

1. **Step 1 — Supabase SQL & Invite Notification Dispatcher:** Author `supabase/notes.sql` (tables, approved-only RLS, exact-email invite RPC, pending invites RPC, `get_shared_note` + `get_note_collab_invite_preview` + `accept_note_collab_invite` RPCs using `SHR-`/`INV-` tokens, `supabase_realtime`, safely guarded `pg_cron` 30-day purge, `notification_events` constraint extension) and update `supabase/functions/dispatch-notification/index.ts` for `'note_collaborator_invited'`.
2. **Step 2 — Packages, Types, Colors & Pure Helpers:** Install packages (including `expo-clipboard` in the single EAS rebuild batch), create `data/notes-types.ts`, `constants/note-colors.ts`, `constants/tab-destinations.ts`, `lib/notes-helpers.ts`, and `services/notes-local-storage.ts`.
3. **Step 3 — Offline-First Context, Approved-Only Sync & Notification Deep-Links:** Build `hooks/use-notes-sync.ts`, `context/notes-context.tsx`, mount in `app/_layout.tsx`, and wire `'note_collaborator_invited'` deep-link routing in `lib/notification-helpers.ts` & `context/notifications-context.tsx`.
4. **Step 4 — Expandable Swipe-Up Bottom Tab Bar:** Build `components/navigation/expandable-tab-bar.tsx` (stacked centered pull handle + clear Scanner FAB spacing + matching 5-column icon size with transparent active background + pending invites badge) and wire into `app/(tabs)/_layout.tsx` with hidden `notes` route.
5. **Step 5 — Lists & Notes Screen, Sidebar Drawer, Pending Invites, Labels, Archive & Trash:** Build `app/(tabs)/notes.tsx`, search, Grid/List masonry toggle, List-view swipe-left Delete/Leave controls (`ReanimatedSwipeable`), `useAlertDialog()` delete/leave/empty-trash confirmations, Sort menu, Pinned/Others grouping, Shared & Live Collab view, Pending Invites banner + inbox (`Accept` / `Decline`), collapsible Labels + Label Manager, Archive, Trash (30-day banner/restore/delete forever), and FAB.
6. **Step 6 — Note Editor (Option A WebView WYSIWYG + Keep Checklist + Colors):** Build the full editor with Bold/Italic/Sm/Body/H2/H1 toolbar, exact Keep checklist mechanics (with 3-horizontal-lines drag-to-reorder handle), Text↔Checklist switching, color picker, personal label assignment, `View only` enforcement, and Trash/Leave confirmations.
7. **Step 7 — Collaborators (`Add by Exact Email` + Collab Link/Code/QR) & Live Presence:** Build `collaborators-dialog.tsx` (exact email invite, `Can edit` / `View only` role management, pending status, cancel/remove/leave, Collab Invite Link/`INV-...` code/QR) + `note-presence-bar.tsx`.
8. **Step 8 — Share Copy, Remote Import/Join by Code, Main Scanner QR & Backup Export/Import:** Build `share-note-dialog.tsx` (`SHR-...` link/code/QR), `import-by-code-dialog.tsx` (remote paste/entry without QR), `shared-note-import-dialog.tsx`, `collab-invite-join-dialog.tsx`, deep-link screens (`app/notes/share/[token].tsx`, `app/notes/collab/[token].tsx`), `backup-import-export-dialog.tsx`, and wire unified QR interception in `app/(tabs)/index.tsx`.
9. **Step 9 — Verification & Docs Sync:** End-to-end testing across Approved vs. Guest/Pending, Offline→Online merge, Realtime multi-device edits, Pending Invite push notifications, 30-day trash purge, Main Scanner QRs, and JSON backups; update `PROJECT_STRUCTURE.md` & `GEMINI.md`.

---

## 9. Ready for Your Go-Ahead

Everything is now aligned in both the plan and interactive preview. Reply with **"Proceed"** (or any final tweaks) and we'll start **Step 1** (`supabase/notes.sql` + `dispatch-notification`).
