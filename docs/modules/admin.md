# Admin

> **Status:** Active
> **Last reviewed:** 2026-12-31

## Overview
Admin-only operations: user management (roles and which modules each account
may use), transaction approval queue, and impersonation (with audit trail).

## Routes
- `/portal/admin/users` — user management
- `/portal/admin/transactions` — transaction approval queue
- `/portal/admin/integration-requests` — integrations accounts suggested, newest first, with a status select per row (actions and service in [integrations.md](integrations.md))

## Server actions — `/app/actions/`
- `admin-users.ts` — update user roles; returns `{ success: false, error }` for invalid input, a self-demote or an unknown user. `setUserModuleAction` turns one module on or off for an account
- `admin-transactions.ts` — approve/reject transactions (delegates to `transaction-service`)
- `portfolio-snapshots.ts` — admin-only manual snapshot tools (delegates to `snapshot-service`)
- `impersonation.ts` — start/stop admin impersonation (writes to audit log); these two redirect, so they are the only actions that may throw

## Services — `/lib/services/`
- `admin-service.ts` — user/transaction queries and mutations
- `user-service.ts` — user profile and auth state
- `transaction-service.ts` — `approveTransactionById` / `rejectTransactionById` (both refuse with "Transaction is no longer pending" when another admin settled the row between the read and the write)
- `snapshot-service.ts` — `createManualSnapshotsForAllPortfolios` / `deleteManualSnapshotsForAllPortfolios`
- `impersonation.ts`
- `module-access-service.ts` — `getDisabledModules` (request-cached), `isModuleEnabled`, `requireModulePage(module)` (a module page's gate: redirects to `/portal`), `requireModuleContext(module)` (a module action's gate: throws `ModuleDisabledError`), `setModuleEnabled` (one `array_remove` / `array_append` statement, so two toggles at once both land)

## Schemas — `/schemas/`
- `user.ts`
- `transaction.ts`
- `admin.ts` — `updateUserRoleSchema`, `setUserModuleSchema`, `adminTransactionIdSchema`, `adminTransactionFiltersSchema` (the transactions page's search params)
- `impersonation.ts` — `impersonationSchema`

## Types — `/types/`
- `user.ts`
- `transaction.ts`

## Components
`components/admin/` — user tables, role editors, impersonation banner. `users/user-modules-dialog.tsx`: a switch per module, each saving on its own; the table shows "N off" beside the role. `integration-requests/requests-table.tsx`: the suggestions, each status saving on its own and shown at once.

## DB tables — `db/schema.ts`
- `users` — user profiles (FK to Supabase `auth.users`). `disabled_modules text[]` (migration 0065) — the modules turned OFF for the account; empty means everything on
- `impersonation_logs` — audit trail of admin actions while impersonating

## Notes
- **Module access.** `lib/access/modules.ts` lists the modules (Plans, Portfolio, Trading Journal, Board, Road Paths, Travel Planner, Sports). A module an admin turns off for an account stays in that account's nav, greyed out (`visibleSections(role, impersonating, disabledModules)` marks it `locked`), and leaves the ⌘K menu; its pages redirect to the dashboard, its actions and assistant route refuse it (403), its dashboard card is not drawn, and the plans leave its money out (no portfolio, no trading). It follows the EFFECTIVE account, so an admin impersonating someone sees what they see. Stored as the OFF list so a module added later starts on for everyone.
- Conventional Commits scope: *(no dedicated scope — use `auth` for role changes, `portfolio` for transaction approvals, or add `admin` to [`commitlint.config.mjs`](../../commitlint.config.mjs))*
- All actions in this module open with `requireAdmin()` from `@/lib/services/auth-server`.
- Impersonation must always write to `impersonation_logs` — never bypass.
- Impersonation ends on *Stop impersonating*, when the 30-minute cookie expires, or on sign-out (`signOutAction` clears the cookie — see [Auth](./auth.md)).
- Admin actions return `ActionResult` like every other action: a thrown message is hidden by Next.js in production, so "You cannot demote yourself" never reached the admin. The UI calls them through `runAction`, and both confirm dialogs stay open with a pending label until the action settles.
- `app/portal/admin/users/loading.tsx` and `admin/transactions/loading.tsx` draw their page (search / filter row + table card, via `components/admin/admin-table-skeleton.tsx`); `app/portal/admin/error.tsx` is the module error boundary.
- The role-change dialog's copy is driven by `ROLE_META[nextRole]`, so promoting to provider no longer reads "Demote to user?".
- **The users table sets any of the three roles** (`USER_ROLES` from `types/user.ts` drives the menu). It used to toggle admin↔user only, which made `provider` unreachable and demoted a provider to admin by accident.
- **The approvals queue filters by a user picker** (`UserSelector` with
  `clearLabel="All users"`), not a free-text user-id box — nobody copies a
  UUID to filter a list. The page loads `getAllUsers()` for it.
- **Queue rows name the method** (column and confirm dialog: "Approve this
  $500.00 withdrawal from Crypto Momentum…"), and an admin's own entry —
  approved on save with no approver — reads "Auto-approved" instead of a dash.
- **Phone layouts.** The queue is a list below a 48rem card (labelled Approve
  / Reject buttons beside the amount); the users table moves the role badge
  under the name below `sm` and truncates long emails, so the actions menu
  stays on screen. The role menu closes before its confirm opens
  (`DropdownMenu modal={false}`, no `preventDefault`) — held open, it stayed
  painted under the dialog and left the page inert after Cancel.
- More Apps covers (2026-12-31): each known app has our own capture in `public/apps/`, taken by `pnpm apps:capture` (`scripts/capture-apps.ts`, which holds the list of addresses); run it when a landing changes. A new Firebase app is added by hand to `apps-data.ts` and to that list. Only an app without a capture asks microlink.
- More Apps screenshots (2026-11-20): a screenshot is cached for a day; a failed lookup keeps the last good one, and the instance leaves that url alone for an hour, so a spent 50/day quota is not asked again on every visit. At most three run at once. `VERCEL_API_TOKEN` and `CRON_SECRET` are read per call, never in the import-time env schema.
- **A module that is off is not in the menu** (2026-12-02). `visibleSections` leaves out the pages of a module turned off for the account (sidebar, header tabs, ⌘K), and a section with nothing left; they used to stay, greyed out. Its pages and actions still refuse the account as before. What the app offers is on the public `/modules` page (`app/modules/page.tsx`), linked from the landing. While impersonating, the header shows one pill: who, and the way out.
- **Features, granted per account** (2026-12-06). Beside the modules (on until turned off), an account has features that are OFF until an admin turns them on, because they cost the owner something: `users.enabled_features text[]` (migration 0072), the list in `lib/access/features.ts` (`ai`, the assistants). The users table's *Access…* dialog (`UserModulesDialog`) has a Features section; `setUserFeatureAction` (`setUserFeatureSchema`) writes through `setFeatureEnabled`, `getEnabledFeatures` reads the request-cached access row. `canUseAssistant` (async) is true for an admin, or for the REAL user holding `ai`, on a server with a key; an admin's switch reads on and cannot be changed. A granted account spends the app's API credit and its usage shows in Settings → AI under its user id. It is held to `DAILY_AI_LIMIT_USD` (`lib/ai/models.ts`) in any 24 hours: every route that calls the model asks `aiLimitReached` first and answers 429 (`aiLimitResponse`) once the account's `ai_usage` reaches it; admins are not held to it.
