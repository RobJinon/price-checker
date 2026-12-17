# Project Context

## Overview
- **Purpose:** Cross-platform mobile barcode-scanning and price-checking application that tracks and compares product prices across multiple stores and vendors.
- **Tech Stack:** Expo (SDK 57), React Native (0.86, New Architecture), TypeScript, Expo Router, NativeWind (Tailwind CSS), React Native Reusables, React Native Reanimated (v4), React Native Gesture Handler, React Native WebView (`react-native-webview`), Expo Camera (`expo-camera`), Expo Clipboard (`expo-clipboard`), Expo File System / Sharing / Document Picker (`expo-file-system`, `expo-sharing`, `expo-document-picker`), NetInfo (`@react-native-community/netinfo`), `qrcode` + `react-native-svg`, Expo Image / Picker / Manipulator (`expo-image`, `expo-image-picker`, `expo-image-manipulator`), Expo Notifications (`expo-notifications`, `expo-device`) + Firebase FCM v1, Expo Updates (`expo-updates`) + EAS Update, Lucide React Native, Supabase (Postgres, Storage, Google OAuth, RLS, RPCs, Realtime, Presence, Database Webhooks, Deno Edge Functions + Gmail SMTP via `npm:nodemailer@6`), `pnpm`, EAS Build.
- **Architecture Reference:** Always consult `PROJECT_STRUCTURE.md` before adding or refactoring features so new files follow existing layer boundaries, provider nesting order, and naming conventions.

## Directory Structure
- `app/` — Expo Router file-based layouts and screens (`_layout.tsx`, `auth/callback.tsx`, `notes/share/[token].tsx`, `notes/collab/[token].tsx`, `(tabs)/_layout.tsx`, `(tabs)/cart.tsx`, `(tabs)/products.tsx`, `(tabs)/index.tsx` Scanner, `(tabs)/stores.tsx`, `(tabs)/notes.tsx`, `(tabs)/settings/index.tsx`, `(tabs)/settings/theme.tsx`, `(tabs)/settings/users.tsx`).
- `components/` — React Native Reusables primitives (`components/ui/`), shared cross-domain form widgets (`components/` root), and feature-scoped UI (`components/auth/`, `components/navigation/`, `components/notes/`, `components/scanner/`, `components/products/`, `components/stores/`, `components/cart/`, `components/settings/`, `components/updates/`).
- `context/` — Global React Context providers (`theme-context.tsx`, `alert-dialog-context.tsx`, `auth-context.tsx`, `notifications-context.tsx`, `notes-context.tsx`, `products-context.tsx`, `cart-context.tsx`, `app-update-context.tsx`).
- `hooks/` — Reusable stateful hooks (`use-keyboard-dialog-offset.ts`, `use-product-lookup.ts`, `use-off-product-image.ts`, `use-barcode-scanner.ts`, `use-camera-focus-exposure.ts`, `use-push-notifications.ts`, `use-vendor-logo-picker.ts`, `use-app-update-preview.ts`, `use-notes-sync.ts`).
- `lib/` — Pure stateless helpers (`product-pricing.ts`, `user-helpers.ts`, `vendor-helpers.ts`, `notification-helpers.ts`, `app-update-helpers.ts`, `notes-helpers.ts`, `theme.ts`, `theme-helpers.ts`, `utils.ts`).
- `services/` — External third-party API, storage, and local persistence/backup wrappers (`openFoodFacts.ts`, `vendor-logo-storage.ts`, `app-update-size.ts`, `notes-local-storage.ts`, `notes-backup.ts`).
- `utils/` — Core infrastructure singletons (`supabase.ts`).
- `constants/` & `data/` — Static lookup tables/parsers (`product-units.ts`, `themes.ts`, `note-colors.ts`, `tab-destinations.ts`) and core domain types/legacy seed arrays (`mock-products.ts`, `mock-vendors.ts`, `notes-types.ts`).
- `supabase/` — SQL migrations, RLS policies, RPCs, triggers (`user_roles_and_approval.sql`, `notifications.sql`, `vendor_logos.sql`, `notes.sql`), and Deno Edge Functions (`supabase/functions/dispatch-notification/index.ts`).
- `docs/` — Planning docs and exported implementation references.

## Common Commands
- **Dev server:** `pnpm expo start --dev-client` (append `--tunnel` if testing across separate networks)
- **Type check & diagnostics:** `pnpm tsc --noEmit` and `pnpm dlx expo-doctor`
- **Install dependencies:** `pnpm install` or `pnpm expo install <package>`
- **Native builds (EAS):** `eas build --profile development --platform android` (`preview` for alpha, `production` for release)
- **Supabase Edge Functions:** `pnpm dlx supabase functions deploy <function-name> --no-verify-jwt` (or deploy via Supabase Dashboard)

## Architecture & Constraints
- **Package Manager (`pnpm`):** Always use `pnpm` (with `node-linker=hoisted` in `.npmrc`). Never run `npm install` or commit a `package-lock.json` alongside `pnpm-lock.yaml`.
- **UI & Styling (React Native Reusables + NativeWind):** Use React Native Reusables primitives from `@/components/ui/*` (`Button`, `Dialog`, `Icon`, `Input`, `Label`, `Text`, `Textarea`, `Badge`, `Separator`, `Switch`, `Avatar`) instead of raw React Native components where available so theme tokens and dark/light mode stay consistent. Use `useAlertDialog()` instead of `Alert.alert`.
- **Dynamic Theming:** Use semantic tokens (`bg-primary`, `text-primary-foreground`, `text-brand-text`, `border-primary`) and `useAppTheme().colors` for brand accents rather than hardcoded `emerald` / `#10b981`; keep semantic status/role colors (`Approved`, `Pending`, `Banned`, role badges) fixed. Wrap Lucide icons inside `<Button>` with `<Icon as={...} />` so they inherit `TextClassContext`. Keep `tailwind.config.js` `content` scanning `app`, `components`, `context`, and `lib`, and always pass NativeWind `vars(...)` from frame 0 in `AppThemeProvider` above `PortalHost`.
- **Expo Camera Rules:**
  - Use `CameraView` with `onBarcodeScanned` for real-time video stream barcode scanning without still captures or shutter audio.
  - Set `enableTorch` gated to back camera (`facing === 'back' && torchEnabled`).
  - Zoom range in `expo-camera` is normalized `0` to `1`.
- **Dialogs & Reanimated 4:** Never wrap `<DialogContent>` in `Animated.createAnimatedComponent` (causes missing host instance errors). Strip styles from `DialogContent` and animate an inner `<Animated.View>` card with `marginBottom` driven by `useKeyboardDialogOffset()` (`Keyboard` listeners). Full-screen overlays that open child `<Dialog>` / `<AlertDialog>` modals (such as `NoteEditorDialog` and `NotesSidebarDrawer`) render through `@rn-primitives/portal` (`Portal`) with Android `BackHandler` rather than native `<Modal>` so dialogs always layer cleanly on top.
- **Lists & Notes Conventions:** Cloud sync, Realtime collaboration, and `SHR-`/`INV-` links/QRs are strictly gated to approved accounts (`public.is_approved_user()`); guests and `pending` users work 100% locally offline (including portable JSON backups) and auto-merge upon approval. Keep the expandable swipe-up bottom tab bar (`ExpandableTabBar`) at its original slim 5-tab height with the minimal frameless floating grab bar centered `6px` above the raised Scanner FAB (`8s` periodic `"Swipe up for more"` peek animation) and inline overflow items aligned to the 5-column primary tab grid at matching `24px`/`11px` scale with a transparent active background.
- **Expo Notifications & Account Moderation:**
  - On Android (`expo-notifications` SDK 57), omit `sound` in `Notifications.setNotificationChannelAsync()` to use the system default notification sound—passing `sound: 'default'` triggers a missing custom sound error. Keep `sound: 'default'` in Expo Push API payloads.
  - Unlink device push tokens before sign-out and account switching (`AuthProvider.registerBeforeSignOut()`).
  - Never ban physical devices—bans are strictly account-level so users can switch accounts or sign back in on the same device once unbanned.
  - Keep internal admin `note` fields and specific acting admin identities private in user-facing emails/alerts.
- **Supabase Edge Functions:** Deno functions live in `supabase/functions/` and remain excluded from root `tsconfig.json`.
- **Generated Files:** Never manually modify `android/`, `ios/`, or `node_modules/`.

## Collaboration & Development Workflow
- **Plan First, No Premature Edits:** For new features or multi-file changes, inspect the codebase and `PROJECT_STRUCTURE.md`, walk through the architecture, edge cases, and open decisions **without modifying files** until the user confirms and explicitly gives the go-ahead.
- **Step-by-Step Execution with Checkpoints:** Break multi-layer work into clear, ordered steps (typically **Supabase SQL → Edge Function / External Setup → App Helpers/State/UI → Verification**). Execute one step at a time, run `pnpm tsc --noEmit` after TypeScript changes, and pause for the user's confirmation before starting the next step.
- **Commit-Friendly Summaries:** Summarize changes, modified/untracked files, and a suggested Conventional Commit message (e.g., `feat(notifications): ...`) between steps when requested or before major checkpoints so the user can commit cleanly.
- **User-Run Operations:** Let the user run package installs, EAS native builds, SQL Editor scripts, Firebase/EAS credential setup, and Edge Function deployments unless explicitly asked to run them; provide exact commands and verification queries.
- **Documentation Sync:** Keep `PROJECT_STRUCTURE.md` (and `GEMINI.md` when stack/conventions change) up to date as part of feature completion.