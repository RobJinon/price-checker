# Price Checker — Project Structure & Architecture Reference

This document maps how the `price-checker` codebase is organized, how components and logic are divided across layers, and where new files should live when updating or adding features.

---

## 1. Top-Level Directory Map

```text
price-checker/
├── app/                  # Expo Router screens, layouts, and navigation hierarchy
├── components/           # UI primitives, shared form inputs, and feature-scoped UI
│   ├── ui/               # React Native Reusables design-system primitives
│   ├── auth/             # Auth modals and OAuth branding
│   ├── navigation/       # Expandable swipe-up bottom tab bar
│   ├── notes/            # Lists & Notes workspace, editor, checklists, collab, QR & backup UI
│   ├── scanner/          # Barcode camera overlays, controls, and scan result dialogs
│   ├── products/         # Product cards, comparison dialogs, and manual entry forms
│   ├── stores/           # Store list UI, filters, and vendor CRUD dialogs
│   ├── cart/             # Shopping cart UI, measure controls, and price override dialogs
│   ├── settings/         # Account card, theme customization, app updates, and user management UI
│   └── updates/          # Global EAS OTA update modal (prompt, progress, restart, error)
├── context/              # Global React Context providers (state + side effects)
├── hooks/                # Reusable stateful React hooks (camera, keyboard, sync, API lookups)
├── lib/                  # Pure stateless helpers (filtering, pricing, notes, roles, theme, cn)
├── services/             # External API, storage, and local persistence/backup wrappers
├── utils/                # Infrastructure singletons (Supabase client)
├── constants/            # Static lookup tables, color presets, tab registry, and parsers
├── data/                 # Core TypeScript domain types and legacy seed/mock datasets
├── supabase/             # SQL migrations, RLS policies, RPCs, and Edge Functions
│   └── functions/        # Deno Edge Functions (notification dispatcher)
├── docs/                 # Planning docs and exported implementation references
├── assets/               # App icons, splash screens, and static media
├── google-services.json  # Combined Firebase Android config (dev, alpha, production)
├── app.config.ts         # Dynamic Expo config (dev / alpha / production variants)
├── app.json              # Static Expo config, plugins, permissions, and EAS projectId
├── eas.json              # EAS Build & Update profiles
├── PROJECT_STRUCTURE.md  # Architecture and layer placement reference
└── GEMINI.md             # Project rules, workflow preferences, and technical constraints
```

> **Path alias:** `@/*` resolves to the repository root (configured in `tsconfig.json` and `components.json`). Always import internal modules using `@/...`.

---

## 2. Routing, Layouts & Provider Tree (`app/`)

`price-checker` uses **Expo Router** file-based routing with typed routes enabled.

```text
app/
├── _layout.tsx                 # Root layout: mounts all global providers + Stack + global overlays
├── +html.tsx                   # Web static rendering HTML shell
├── +not-found.tsx              # Fallback 404 route
├── auth/
│   └── callback.tsx            # OAuth redirect landing screen (redirects to /(tabs))
├── notes/
│   ├── share/
│   │   └── [token].tsx         # Deep-link landing route for Snapshot Share links (SHR-XXXXXX)
│   └── collab/
│       └── [token].tsx         # Deep-link landing route for Live Collab Invite links (INV-XXXXXX)
└── (tabs)/
    ├── _layout.tsx             # Expandable swipe-up bottom tab bar (5 primary tabs + hidden overflow routes)
    ├── cart.tsx                # Shopping cart screen
    ├── products.tsx            # Tracked products catalog screen
    ├── index.tsx               # Center tab: live barcode & Lists/Notes QR scanner screen
    ├── stores.tsx              # Stores/vendors directory screen
    ├── notes.tsx               # Overflow route (href: null): Google Keep-inspired Lists & Notes workspace
    └── settings/
        ├── _layout.tsx         # Nested Stack for Settings sub-pages
        ├── index.tsx           # Account overview, Administration entry, preferences, sign-out
        ├── theme.tsx           # Appearance mode, surface style, curated presets & custom HSL/Hex picker
        └── users.tsx           # Owner/Developer/Admin user management screen
```

### Global Provider Order (`app/_layout.tsx`)

Providers are nested in strict dependency order—any new provider must be placed below the contexts it consumes:

```text
GestureHandlerRootView
 └─ AppThemeProvider                 # Root NativeWind vars() + AsyncStorage persistence + React Navigation ThemeProvider
     └─ AlertDialogProvider          # Global showAlert / showConfirm modals
         └─ AuthProvider             # Consumes useAlertDialog
             └─ NotificationsProvider # Consumes useAuth & useAlertDialog (push + Realtime)
                 └─ NotesProvider    # Consumes useAuth & useNotifications (offline-first Lists & Notes + Realtime/Presence)
                     └─ ProductsProvider # Consumes useAuth (guards writes & deletes)
                         └─ CartProvider # Consumes useProducts + renders store/pack picker Dialog
                             └─ AppUpdateProvider # Consumes useAppTheme + wraps expo-updates lifecycle
                                 ├─ ThemedStatusBar
                                 ├─ Stack ((tabs), auth/callback, notes/share/[token], notes/collab/[token])
                                 ├─ AuthPromptDialog   # Global guest / pending / banned prompt
                                 ├─ AppUpdateDialog    # Global OTA update prompt, progress & restart modal
                                 └─ PortalHost         # Required by @rn-primitives portals (inherits theme vars())
```

### Tab Bar Conventions (`app/(tabs)/_layout.tsx` & `components/navigation/expandable-tab-bar.tsx`)
- Primary 5 tabs in order: `cart`, `products`, `index` (elevated circular Scanner FAB), `stores`, `settings`. All 5 existing tab headers remain untouched.
- Overflow destinations (starting with `notes` → **Lists & Notes**) are registered in `constants/tab-destinations.ts` and mounted in `app/(tabs)/_layout.tsx` with `options={{ href: null }}`.
- `ExpandableTabBar` preserves the original slim 5-tab bar height and renders a minimal frameless floating grab bar (`w-9 h-1`) centered `6px` above the raised Scanner FAB inside a negative-margin `pointerEvents="box-none"` overlay (so Android touches stay within bounds without stealing screen height), with `"Swipe up for more"` hidden at rest and smoothly peeking every `8s` while collapsed, expanding via `Gesture.Pan()` + Reanimated v4 into a matching 5-column inline overflow tray at identical `24px` icon / `11px` label scale with a transparent active background and live `pendingInvitesCount` / active-list indicator.
- Primary tab badges use `options={{ tabBarBadge: count > 0 ? count : undefined }}` (`cart` via `useCart().totalItemsCount`, `settings` via `useNotifications().pendingUsersCount` for managers).
- Screens inside `app/` act as **thin orchestrators**: they own local UI state (search query, selected filter, open dialog state), pull data from contexts/hooks, and delegate rendering to `components/<feature>/`.

---

## 3. Component Architecture (`components/`)

Components are divided into **three tiers**:

### Tier 1 — Design-System Primitives (`components/ui/`)
32 **[React Native Reusables](https://reactnativereusables.com/)** components backed by `@rn-primitives/*` and NativeWind (`accordion`, `alert`, `alert-dialog`, `aspect-ratio`, `avatar`, `badge`, `button`, `card`, `checkbox`, `collapsible`, `context-menu`, `dialog`, `dropdown-menu`, `hover-card`, `icon`, `input`, `label`, `menubar`, `native-only-animated-view`, `popover`, `progress`, `radio-group`, `select`, `separator`, `skeleton`, `switch`, `tabs`, `text`, `textarea`, `toggle`, `toggle-group`, `tooltip`).
- Always prefer `@/components/ui/*` over raw React Native primitives so dark/light theme tokens stay consistent.
- Add new primitives with the RNR CLI rather than hand-rolling duplicates.

### Tier 2 — Shared Cross-Domain Form Controls (`components/` root)
Reusable business widgets shared across multiple feature domains:
| File | Responsibility | Used By |
| :--- | :--- | :--- |
| `components/screen-header.tsx` | Unified Mix B screen header (themed icon tile / back button + uppercase stat eyebrow + bold title + right action slot) | All 5 tab screens (`cart-header`, `products`, `index`, `stores-header`, `settings/index`) & Settings sub-pages (`settings/users`, `settings/theme`) |
| `components/unit-select.tsx` | Grouped unit picker (Weight / Volume / Count & Packaging) | `manual-add-product-dialog`, `add-product-form` |
| `components/vendor-avatar.tsx` | Rounded-square store logo/picture avatar (`expo-image`, `contain` + padding on white backing) with themed store-initials fallback (`xs`/`sm`/`md`/`lg`) | `vendor-card`, `vendor-form-dialog`, `active-store-banner`, `store-picker-dialog`, `cart-total-footer`, `cart-context`, `product-store-prices-section`, `vendor-input` |
| `components/vendor-category-select.tsx` | Store category selector (`VENDOR_CATEGORIES`) | `vendor-input`, store forms |
| `components/vendor-input.tsx` | Store autocomplete + inline quick-create category/location fields | `manual-add-product-dialog`, `add-product-form` |

### Tier 3 — Feature-Scoped Components (`components/<feature>/`)
Every feature tab/domain has its own folder and follows a consistent **Screen Decomposition Pattern**:
1. **`<feature>-header.tsx`** — Top title bar, summary counter, and primary action button(s).
2. **`<feature>-filter-bar.tsx`** — Search `Input` with clear button + horizontal pill filter chips.
3. **`<entity>-card.tsx`** — Presentational list item card with badges and action callbacks.
4. **`*-dialog.tsx`** — Modal forms/workflows (create, edit, detail, delete, moderation).
5. **Dialog sub-components** — Focused sub-views extracted when a dialog has distinct sections or is reused across modals (e.g. `role-selector`, `user-moderation-actions`, `product-dialog-header`, `product-store-prices-section`).
6. **`<feature>-types.ts`** — Feature-local TypeScript types (e.g. `user-management-types.ts` for RPC row shapes).

#### Current Feature Breakdown

| Folder | Files | Responsibilities & Reuse Notes |
| :--- | :--- | :--- |
| `components/auth/` | `auth-prompt-dialog.tsx`, `google-icon.tsx` | Global modal for guest sign-in, pending-approval refresh, and banned account notices (mounted once in `app/_layout.tsx`). |
| `components/navigation/` | `expandable-tab-bar.tsx`, `editor-nav-drawer.tsx` | Gesture-driven swipe-up bottom tab bar preserving the 5 primary tabs and revealing extensible 5-column overflow destinations from `constants/tab-destinations.ts` (including an `"Open"` active-list indicator while a note is open in Lists & Notes), plus the matching slide-up navigation drawer inside an open Note Editor so users can switch tabs without closing their active note. |
| `components/notes/` | `notes-header.tsx`, `notes-filter-bar.tsx`, `notes-sidebar-drawer.tsx`, `pending-invites-view.tsx`, `note-card.tsx`, `notes-masonry-list.tsx`, `note-actions-sheet.tsx`, `notes-fab.tsx`, `notes-toast.tsx`, `note-editor-dialog.tsx`, `note-rich-text-editor.tsx`, `note-checklist-editor.tsx`, `note-color-picker.tsx`, `note-presence-bar.tsx`, `note-qr-code.tsx`, `collaborators-dialog.tsx`, `label-manager-dialog.tsx`, `share-note-dialog.tsx`, `import-by-code-dialog.tsx`, `shared-note-import-dialog.tsx`, `collab-invite-join-dialog.tsx`, `backup-import-export-dialog.tsx` | Complete Google Keep-inspired Lists & Notes workspace: offline WebView WYSIWYG editor, Keep nested checklist with 3-line drag grip (horizontal drag to nest/unindent + vertical parent-group drag hiding child items while moving + parent/child check cascade), unified lift-and-drag note reordering across Grid & List views (hold + drag to rearrange with edge auto-scroll, or hold + release to open the Bottom Action Sheet with 10-color picker, inline label toggles, Pin/Archive/Collab/Share/Delete/Restore), List-view `ReanimatedSwipeable` Delete/Leave, swipeable floating Undo toast, sidebar drawer, pending invites inbox, live presence, exact-email & `INV-` collaboration, `SHR-` snapshot sharing, remote code import, SVG QR rendering, and JSON backup tools. `shared-note-import-dialog` and `collab-invite-join-dialog` are reused across Notes, Main Scanner (`app/(tabs)/index.tsx`), and deep-link routes (`app/notes/*`). |
| `components/scanner/` | `viewfinder-overlay.tsx`, `camera-controls.tsx`, `focus-indicator.tsx`, `exposure-slider.tsx`, `manual-focus-control.tsx`, `scanned-product-dialog.tsx`, `add-product-form.tsx`, `add-vendor-price-form.tsx` | Camera chrome + post-scan dialog. `add-vendor-price-form` is also reused inside `components/products/product-detail-dialog.tsx`. (`exposure-slider` & `manual-focus-control` are standalone modular controls available alongside `hooks/use-camera-focus-exposure.ts`.) |
| `components/products/` | `product-card.tsx`, `product-detail-dialog.tsx`, `manual-add-product-dialog.tsx`, `product-dialog-header.tsx`, `product-store-prices-section.tsx` | Product catalog list & price comparison UI. `product-dialog-header` and `product-store-prices-section` are shared between `product-detail-dialog` and `scanned-product-dialog`. |
| `components/stores/` | `stores-header.tsx`, `stores-filter-bar.tsx`, `vendor-card.tsx`, `vendor-form-dialog.tsx`, `delete-vendor-dialog.tsx` | Complete screen decomposition for `app/(tabs)/stores.tsx`. |
| `components/cart/` | `cart-header.tsx`, `active-store-banner.tsx`, `cart-item-card.tsx`, `cart-total-footer.tsx`, `store-picker-dialog.tsx`, `price-override-dialog.tsx` | Complete screen decomposition for `app/(tabs)/cart.tsx`. |
| `components/settings/` | `account-card.tsx`, `notification-settings-card.tsx`, `app-update-card.tsx`, `theme-preview-card.tsx`, `theme-gradient-slider.tsx`, `theme-custom-color-picker.tsx`, `user-management-types.ts`, `users-filter-bar.tsx`, `managed-user-card.tsx`, `manage-user-dialog.tsx`, `role-selector.tsx`, `user-moderation-actions.tsx`, `add-approved-email-dialog.tsx` | Account profile card, per-device push toggle, & OTA app update card (`settings/index.tsx`), live theme preview & zero-dependency SVG gradient HSL/Hex + tint intensity sliders (`settings/theme.tsx`), plus full user approval, role hierarchy, ban, delete, and pre-approve suite (`settings/users.tsx`). |
| `components/updates/` | `app-update-dialog.tsx` | Global modal guiding users through OTA update confirmation, live download progress, cart-clear warning, programmatic restart, and retryable errors (mounted once in `app/_layout.tsx`). |

---

## 4. State Management & Contexts (`context/`)

Each context exports `<Domain>Provider` and a strict `use<Domain>()` hook that throws if used outside its provider.

| File | Hook | Owns |
| :--- | :--- | :--- |
| `context/theme-context.tsx` | `useAppTheme()` | Persisted `ThemePreferences` (`mode`, `presetId`, `customHex`, `surfaceStyle`) via `AsyncStorage`, NativeWind `setColorScheme()` sync, root `vars()` injection above `PortalHost`, `expo-system-ui` root background sync, dynamic `navTheme`, and resolved hex `colors` (`primary`, `primaryForeground`, `brandText`, surfaces) for JS props. |
| `context/alert-dialog-context.tsx` | `useAlertDialog()` | Imperative global `showAlert()` and `showConfirm()` dialogs (supports async `onConfirm` with loading spinner). |
| `context/auth-context.tsx` | `useAuth()` | Supabase Google OAuth (`expo-web-browser` + PKCE + variant redirect URI), session restoration, `get_my_access` RPC check + deleted-user validation, role hierarchy constants (`UserRole`, `ROLE_RANK`, `ROLE_OPTIONS`, `formatRoleLabel`), derived permissions (`isAuthenticated`, `isApproved`, `isBanned`, `canEdit`, `canDeleteProduct`, `canDeleteVendor`, `canManageUsers`), `requireAuth()`, `signInWithGoogle()`, `signOut()`, `handleAccountRevoked()`, `registerBeforeSignOut()`. |
| `context/notifications-context.tsx` | `useNotifications()` | Push token registration/cleanup for all signed-in non-banned users (`upsert_my_push_token` / `delete_my_push_token`), per-device new-user push alert toggle, live `pendingUsersCount` + Supabase Realtime updates for managers, personal account lifecycle events (`approved`, `role_changed`, `unapproved`, `banned`, `unbanned`, `deleted`), `lastNoteInviteEventAt` for incoming list collab invites, plus notification tap deep-linking. |
| `context/notes-context.tsx` | `useNotes()` | Offline-first Lists & Notes state with 0ms `AsyncStorage` persistence, account-scoped isolation (`guest` vs `userId`), automatic guest→approved-user adoption, 30-day Trash expiration purge, Note/Label CRUD, approved-only Supabase sync/Realtime/Presence delegation (`useNotesSync`), collaboration & share RPC wrappers, and offline JSON backup import. |
| `context/products-context.tsx` | `useProducts()` | Supabase fetch & CRUD for `vendors` (including logo upload/cleanup via Storage), `products`, and `product_prices`; local state sync; auth & role assertions (`assertAuthenticated`, `canDeleteProduct`, `canDeleteVendor`). |
| `context/cart-context.tsx` | `useCart()` | In-memory shopping cart (`items`, `selectedVendorId`, qty/weight conversion helpers, pack-size resolution, `totalAmount`, `totalItemsCount`) + global store-picker / pack-option prompt dialog. |
| `context/app-update-context.tsx` | `useAppUpdate()` | `expo-updates` OTA lifecycle (`useUpdates()`, throttled foreground checks, session dismissal memory, manual check, download progress, themed `reloadAsync()`), plus build/update metadata for Settings and `__DEV__` preview delegation. |

**Rule of thumb:** Put state in `context/` only when multiple tabs/screens or the tab bar need it (like `totalItemsCount` for the Cart badge, or auth/role status). Keep screen-local UI state (search text, selected modal item) inside the screen or dialog component.

---

## 5. Hooks, Helpers, Services, Constants & Data

Strict separation of concerns across supporting folders:

| Folder | What Belongs Here | Current Files |
| :--- | :--- | :--- |
| `hooks/` | Stateful React hooks encapsulating device APIs, animations, subscriptions, or async lifecycles | `use-keyboard-dialog-offset.ts`, `use-product-lookup.ts`, `use-off-product-image.ts`, `use-barcode-scanner.ts`, `use-camera-focus-exposure.ts`, `use-push-notifications.ts`, `use-vendor-logo-picker.ts`, `use-app-update-preview.ts`, `use-notes-sync.ts` |
| `lib/` | Pure, stateless TypeScript helpers (no React hooks, no Supabase calls): sorting, filtering, formatting, badge styling, permission checks, theming | `product-pricing.ts`, `user-helpers.ts`, `vendor-helpers.ts`, `notification-helpers.ts`, `app-update-helpers.ts`, `notes-helpers.ts`, `theme.ts`, `theme-helpers.ts`, `utils.ts` (`cn`) |
| `services/` | External HTTP/third-party API, storage, and local persistence/backup wrappers | `openFoodFacts.ts` (Open Food Facts v3 lookup + in-memory `Map` cache), `vendor-logo-storage.ts` (Supabase `vendor-logos` Storage upload & best-effort cleanup), `app-update-size.ts` (`u.expo.dev` `assetRequestHeaders` + authenticated `HEAD` OTA asset size estimator + in-memory cache), `notes-local-storage.ts` (swappable `AsyncStorage` local store + outbox/tombstones), `notes-backup.ts` (`expo-file-system` v57 `File`/`Paths` + `expo-sharing` + `expo-document-picker` JSON backup export/import) |
| `utils/` | Core app infrastructure singletons | `supabase.ts` (`supabase` client with `AsyncStorage`, PKCE, and `AppState` token auto-refresh) |
| `constants/` | Static option lists, enums, lookup maps, and parsers | `product-units.ts` (`PRODUCT_UNITS`, `PRODUCT_UNIT_SECTIONS`, `parseOpenFoodFactsQuantity`), `themes.ts` (`THEME_PRESETS`, `THEME_MODE_OPTIONS`, `SURFACE_STYLE_OPTIONS`, `DEFAULT_THEME_PREFERENCES`), `note-colors.ts` (10 dual-calibrated note color presets), `tab-destinations.ts` (primary + swipe-up overflow tab registry) |
| `data/` | Shared core domain types and legacy mock/seed arrays | `mock-products.ts` (`Product`, `VendorPrice`), `mock-vendors.ts` (`Vendor`, `VendorCategory`, `VENDOR_CATEGORIES`), `notes-types.ts` (Lists & Notes domain, collaboration, sync outbox, and JSON backup types) |

---

## 6. Backend & Authorization (`supabase/`)

Backend SQL scripts and Edge Functions live in `supabase/`:
- `supabase/user_roles_and_approval.sql` — role hierarchy, approval status, and admin user management RPCs
- `supabase/notifications.sql` — push token storage, unified notification events, Realtime policies, and signup / account-lifecycle / deletion triggers
- `supabase/vendor_logos.sql` — `public.vendors.logo_url` column + URL format check, public `vendor-logos` Storage bucket (2 MB, JPEG/PNG/WebP), and `storage.objects` RLS policies (`public.is_approved_user()`)
- `supabase/notes.sql` — Lists & Notes tables (`user_note_labels`, `user_notes`, `note_collaborators`, `note_shares`, `note_collab_invites`), approved-only RLS with recursion-safe helpers, owner-trash & role-escalation triggers, label-cleanup trigger, `SHR-`/`INV-` token generator, collaboration & share RPCs, `supabase_realtime` registration, `'note_collaborator_invited'` event constraint extension, and safely guarded daily `pg_cron` 30-day trash purge
- `supabase/functions/dispatch-notification/index.ts` — Database Webhook handler sending Gmail SMTP emails (with manager BCC on role/moderation changes) & Expo Push notifications (including `'note_collaborator_invited'` on Android `'list-invites'` channel)

### Database Tables & Storage
- **Catalog:** `public.vendors`, `public.products`, `public.product_prices`
- **Lists & Notes:** `public.user_note_labels`, `public.user_notes`, `public.note_collaborators`, `public.note_shares` (`SHR-XXXXXX`), `public.note_collab_invites` (`INV-XXXXXX`)
- **Access Control:** `public.approved_users` (`email`, `role`, `status`, `note`, `updated_at`, `updated_by`) joined against `auth.users` on `lower(email)`.
- **Notifications:** `public.user_push_tokens` (per-device Expo Push Tokens) and `public.notification_events` (`'new_user_signup'`, `'user_approved'`, `'user_role_changed'`, `'user_unapproved'`, `'user_banned'`, `'user_unbanned'`, `'user_deleted'`, `'note_collaborator_invited'` events with `previous_role` and `metadata`).
- **Storage:** Public `vendor-logos` bucket (`<vendorId>/<timestamp>.<ext>`) for cache-busted store logos and storefront photos.

### Role & Permission Model
| Role | Rank | Capabilities |
| :--- | :---: | :--- |
| `owner` | 4 | Full access; can manage all roles including assigning/modifying `owner` |
| `developer` | 3 | Catalog edit/delete + manage `admin` & `editor` + approve pending users |
| `admin` | 2 | Catalog edit/delete + manage `editor` + approve pending users |
| `editor` | 1 | Add & edit products, stores, and prices (no deletes, no user management) |

- **Statuses:** `'approved'`, `'pending'` (default for new `auth.users` not in `approved_users`), `'banned'` (synced with `auth.users.banned_until` + `auth.sessions` revocation).
- **App flag for privileged staff:** `canManageUsers` in `context/auth-context.tsx` is `true` for approved `owner`, `developer`, and `admin` accounts.

### Existing Supabase RPCs (`SECURITY DEFINER`)
- `public.is_approved_user()` — RLS check for catalog writes
- `public.get_my_access()` — Called by `AuthProvider` after sign-in
- `public.assert_user_manager()` — Internal guard requiring approved `owner`/`developer`/`admin`
- `public.admin_list_users()` — Full outer join of `auth.users` + `public.approved_users`
- `public.admin_upsert_user_access(...)` — Approve, role-change, unapprove, or ban with rank checks
- `public.admin_delete_user(...)` — Permanently removes from `approved_users` and `auth.users`
- `public.can_delete_vendor()` — RLS guard for deleting `vendors`, `products`, and `product_prices`
- `public.is_user_manager()` — RLS helper for approved `owner`/`developer`/`admin` accounts
- `public.count_pending_users()` — Single source of truth for pending user count (Edge Function + tab badge)
- `public.upsert_my_push_token(...)`, `public.delete_my_push_token(...)`, `public.set_my_push_enabled(...)` — Per-device push token lifecycle RPCs
- `public.is_note_owner(...)`, `public.is_accepted_collaborator(...)`, `public.can_edit_shared_note(...)` — Recursion-safe RLS helpers for collaborative Lists & Notes
- `public.invite_note_collaborator_by_email(...)`, `public.list_my_pending_note_invites()`, `public.respond_to_note_invite(...)`, `public.list_my_note_members()` — Exact-email collaboration invite, pending inbox, accept/decline, and batch member-profile RPCs
- `public.create_note_share(...)`, `public.get_shared_note(...)`, `public.create_note_collab_invite(...)`, `public.get_note_collab_invite_preview(...)`, `public.accept_note_collab_invite(...)` — Tokenized (`SHR-XXXXXX` / `INV-XXXXXX`) Snapshot Copy and Live Collab Invite RPCs
- `public.purge_expired_trashed_notes()` & `public.purge_my_expired_trashed_notes()` — 30-day Trash auto-purge RPCs (scheduled daily via `pg_cron` + per-user sync fallback)

---

## 7. Key UI & Technical Conventions

1. **Keyboard-Aware Dialogs (Reanimated v4):**
   Never wrap `<DialogContent>` in `Animated.createAnimatedComponent`. Strip `<DialogContent>` styles (`border-0 bg-transparent p-0 shadow-none`) and animate an inner `<Animated.View style={animatedDialogStyle}>` powered by `useKeyboardDialogOffset()` from `hooks/use-keyboard-dialog-offset.ts`.
2. **Confirmations & Error Alerts:**
   Use `useAlertDialog()` (`showAlert` / `showConfirm`) instead of `Alert.alert` so alerts match NativeWind light/dark themes.
3. **Auth Gating:**
   Wrap privileged UI interactions with `useAuth().requireAuth(action, 'feature description')` or check `canEdit` / `canManageUsers` / `canDeleteProduct` / `canDeleteVendor`.
4. **Tactile Feedback:**
   Use `expo-haptics` (`selectionAsync` for taps/toggles, `notificationAsync` for success/warning/destructive completions).
5. **File Naming:**
   Kebab-case for all files (`my-new-component.tsx`, `use-my-hook.ts`, `my-helpers.ts`), PascalCase for React components/types, camelCase for functions/hooks.
6. **Expo Notifications & Account Moderation:**
   - Omit `sound` in `Notifications.setNotificationChannelAsync()` on Android so the OS uses the default notification sound (passing `sound: 'default'` triggers a missing custom sound error in SDK 57). Keep `sound: 'default'` in Expo Push API payloads.
   - Always unlink device push tokens before sign-out / account switching via `AuthProvider.registerBeforeSignOut()`.
   - Bans apply to user accounts only—never ban a physical device. Keep admin `note` fields and acting admin emails internal (not exposed in user-facing emails/alerts).
7. **Supabase Edge Functions & TypeScript:**
   Deno functions in `supabase/functions/` are excluded from root `tsconfig.json` so Deno imports (`npm:...`) do not conflict with React Native type checks.
8. **Dynamic Theming & Contrast:**
   - Use semantic theme tokens (`bg-primary`, `text-primary-foreground`, `text-brand-text`, `border-primary`) and `useAppTheme().colors` for brand accents instead of hardcoded `emerald` / `#10b981`. Keep semantic status/role indicators (`Approved`, `Pending`, `Banned`, role badges) fixed so statuses remain unambiguous across custom themes.
   - Wrap Lucide icons inside `<Button>` with `<Icon as={...} />` from `@/components/ui/icon` so they inherit `TextClassContext` (`text-primary-foreground`) in both light and dark modes.
   - `AppThemeProvider` must stay above `PortalHost` and always pass NativeWind `vars(...)` from the initial render so dialogs/portals inherit live variables without remounting. Keep `tailwind.config.js` `content` scanning `app`, `components`, `context`, and `lib`.
9. **Vendor Logos & `expo-image`:**
   - Always use `<VendorAvatar />` (`components/vendor-avatar.tsx`), which sizes `expo-image` via `style={{ width: '100%', height: '100%' }}` inside a NativeWind wrapper (avoiding NativeWind v4 `className` interop quirks), uses `contentFit="contain"` + padding on `bg-white` so dark/transparent brand wordmarks remain unclipped and legible in dark mode, and falls back to store initials (`getVendorInitials`).
   - Process uploads through `hooks/use-vendor-logo-picker.ts` (`ImageManipulator.manipulate()`, max 512px, preserving PNG transparency for gallery logos) and `services/vendor-logo-storage.ts` (cache-busted paths + safe external-URL exclusion on cleanup).
10. **Button & Centered Text Weights (Android Text Clipping):**
    - Do not apply `font-medium`, `font-semibold`, or `font-bold` inside `<Button>` labels (`buttonTextVariants` in `components/ui/button.tsx` omits `font-medium`), `<Pressable>` action buttons, or centered empty-state headings—on Android without custom bundled font files, non-400 `fontWeight` causes text measurement to clip the trailing word.

---

## 8. Build Variants & Configuration

`app.config.ts` dynamically transforms `app.json` based on `process.env.APP_VARIANT` (set in `eas.json`):

| EAS Profile | `APP_VARIANT` | App Name | Android Package | URL Scheme |
| :--- | :--- | :--- | :--- | :--- |
| `development` | `development` | `Price Checker (Dev)` | `com.robjinon.pricechecker.dev` | `price-checker-dev` |
| `preview` | `alpha` | `Price Checker (Alpha)` | `com.robjinon.pricechecker.alpha` | `price-checker-alpha` |
| `production` | *(unset)* | `Price Checker` | `com.robjinon.pricechecker` | `price-checker` |

- **EAS Project ID & Variant:** `extra.eas.projectId` in `app.json`; `extra.appVariant` and `android.googleServicesFile` in `app.config.ts`.
- **OTA Update Check Policy:** `updates.checkAutomatically` is set to `"ON_ERROR_RECOVERY"` in `app.json` so native startup skips auto-downloading on normal launches (keeping crash recovery active) and defers update confirmation to `AppUpdateProvider`.
- **Package Manager:** Always use `pnpm` (`pnpm expo install <pkg>` for native Expo modules).

---

## 9. Quick Guide: Where to Put New Code

When adding or updating a feature, follow this placement map:

| Need | Target Location |
| :--- | :--- |
| New screen or route | `app/(tabs)/...` (or nested stack under a tab, like `app/(tabs)/settings/`) |
| Feature-specific UI (header, filter bar, card, dialog) | `components/<feature>/` |
| UI shared across 2+ features | `components/` (domain widget) or `components/ui/` (design primitive) |
| Global state shared across tabs / tab bar badges | `context/<domain>-context.tsx` (mount in `app/_layout.tsx` respecting dependency order) |
| Device API, subscription, or reusable stateful logic | `hooks/use-<name>.ts` |
| Pure formatting, filtering, sorting, or permission logic | `lib/<domain>-helpers.ts` |
| Third-party API client | `services/<provider>.ts` |
| Static options / enums | `constants/<topic>.ts` |
| Supabase SQL migrations, triggers, RLS, RPCs | `supabase/<feature>.sql` |
| Supabase Edge Functions | `supabase/functions/<function-name>/index.ts` |

---

## 10. Feature Implementation Workflow

When adding or updating multi-layer features in this repository, follow this standard cadence:

1. **Design & Walkthrough First (No Premature Edits):**
   Inspect impacted files against this reference, map changes layer-by-layer, surface edge cases and design choices, and confirm the plan before modifying code.
2. **Step-by-Step Layered Delivery:**
   Execute one checkpoint at a time—typically **Supabase SQL → Edge Function / External Setup → App Helpers/Hooks/Context → UI Screens/Components → Verification**—running `pnpm tsc --noEmit` after TypeScript steps.
3. **Commit Checkpoints:**
   Summarize changes, modified/untracked files, and a Conventional Commit message between steps so git history stays clean and easy to review.
4. **User-Run External & Build Steps:**
   Package installs (`pnpm install` / `pnpm expo install`), EAS native builds, Supabase SQL Editor runs, Firebase/EAS credential uploads, and Edge Function deployments are executed by the maintainer with clear copy-paste commands and verification queries.
5. **Keep Docs in Sync:**
   Update `PROJECT_STRUCTURE.md` (and `GEMINI.md` if tech stack, rules, or workflow conventions change) whenever new layers, tables, RPCs, or architectural patterns ship.
