# Settings

> **Status:** Active
> **Last reviewed:** 2026-12-30

## Overview
Personal portal preferences: the Finance category's net-worth milestones, and
for admins the AI category.

## Routes
- `/portal/settings` — preferences page; the section rail
  is `Tabs orientation="vertical"` with real panels, vertical from `lg` (a
  horizontal scroll rail below — beside the app sidebar a second rail left the
  pane 220px wide). `settings/loading.tsx` draws the same frame, its milestones skeleton shaped like the editor. An
  account with one category gets no rail, only its card; the loading page knows an admin
  from `useReaderRole` (`components/portal/reader-role.tsx`, set by the portal layout) and
  draws the rail for them from the start. An
  admin (by real role) also gets an **AI** category: the travel assistant's
  model, the month's spend against the plan's API credit, and the API key's
  expiry

## Server actions — `/app/actions/`
- `user-preferences.ts` — `setFinanceMilestonesAction`, `ActionResult<number[]>`
- `ai-settings.ts` — `updateAiSettingsAction` (model and/or key expiry; `requireAdminCached`, revalidates the portal layout), `ActionResult<AiSettings>`

## Services — `/lib/services/`
- `user-preferences-service.ts` — `getUserPreferences` (returns defaults when the user has no row) / `setFinanceMilestones` (upsert)
- `ai-service.ts` — `getAiSettings` (defaults when there is no row; a retired model reads as the default, `DEFAULT_AI_MODEL`: Claude Haiku 5.5 since 2026-12-09; a call answered by a model outside the list is priced at the dearest rates, `aiRates`), `updateAiSettings` (upsert of the one row), `recordAiUsage` (one Claude call's tokens and cost), `getAiSpendSince(userId, since)` (what an account has spent, for the daily limit), `getAiUsageSummary(timeZone, today)` (today and the last six calendar months, reader's zone)

## Schemas — `/schemas/`
- `user-preferences.ts` — `setFinanceMilestonesSchema` / `SetFinanceMilestonesInput`; the cap, `MAX_MILESTONES`, is in `lib/finance/milestones.ts` so the form can read it without zod
- `ai-settings.ts` — `updateAiSettingsSchema` / `UpdateAiSettingsData` (a model from `AI_MODEL_IDS`, an effort from `AI_EFFORT_IDS`, a date or null)

## Types — `/types/`
- `preferences.ts` — `UserPreferences` (the service still owns the default values)
- `ai.ts` — `AiSettings`, `AiSpend`, `AiUsageSummary`

## Components
`components/settings/` — `milestones-form.tsx` (`FinanceSettings`: the milestone chips, the field that adds one, a reset behind `ConfirmAction`); `ai-settings.tsx` (`AiSettingsPane`: one popover holding the model list and an effort `Slider`, a dialog for a model per feature, spend with a `Progress` against the credit, earlier months, key status and an expiry `DateField`); `settings-shell.tsx` takes `ai`, adds the category only when it is present and fetches its pane then. `components/portal/ai-key-expiry-notice.tsx` is the admins' reminder dialog; `ai-key-expiry-gate.tsx` decides whether one is due, streamed by `app/portal/layout.tsx` behind the shell.

## DB tables — `db/schema.ts`
- `user_preferences` — one row per user, created lazily on first write; absence of a row means "all defaults" (the service layer owns the default values). Migration 0087 drops the two retired mascot columns; apply it once the release that carries it is live, because code up to v0.39.0 names them in every query
- `ai_settings` — app-wide, at most one row (`id = 1`, checked), created on the first save: `model`, `effort`, `feature_models` (feature id → model id, `effort:<feature id>` → effort), `api_key_expires_on`, `updated_by`
- `ai_usage` — one row per Claude API call: feature, model, token counts (fresh, cache write, cache read, output) and `cost_usd`

## Notes
- **Net-worth milestones** (`user_preferences.finance_milestones`, jsonb) are a
  GLOBAL preference, not plan data — one list applies to every plan's chart.
  `NULL` means "never customised" and falls back to
  `DEFAULT_FINANCE_MILESTONES` in [`lib/finance/milestones.ts`](../../lib/finance/milestones.ts)
  (client-safe, because `user-preferences-service` is `server-only` and the
  chart needs the same defaults). An empty array IS a choice — no reference
  lines — so only `null` falls back. Labels render on ONE row and are never
  dropped, by explicit product decision: the user picks the list, so the count
  is theirs; `MAX_MILESTONES` (12) is the guard rail.
- Conventional Commits scope: `portal` (no dedicated `settings` scope yet — add it to `commitlint.config.mjs` if the module grows).
- Reached from the user dropdown ([`components/nav-user.tsx`](../../components/nav-user.tsx)), not the sidebar nav sections.
- **AI spend is the app's own count.** An individual Claude Console account
  cannot read its balance or key expiry through the Admin API, so each call's
  `usage` is priced at the list rates in [`lib/ai/models.ts`](../../lib/ai/models.ts)
  (cache writes 1.25× input) and summed by calendar month against
  `MONTHLY_AI_CREDIT_USD` ($100, Max 5x). Console's balance is the exact
  figure. The key's expiry is typed in by an admin; `lib/ai/key-expiry.ts`
  turns it into reminder stages (30, 20 and 10 days out, then daily, then
  daily once expired), each named after the expiry date so a new key starts
  over, and each shown once per browser (`localStorage`).
- Assistants (2026-11-20): one `assistantClient()` (60s timeout, one retry) for all four; no model call starts within 20s of the routes' 120s limit, and tokens of a cut or failed stream are recorded. A travel undo receipt restores only while the row still carries the `updatedAt` the Apply left.

- **A model and an effort per feature** (2026-12-09). The model picker's last entry, **Models by feature**, opens a dialog where one feature takes a model and an effort of its own (`AI_FEATURES` in `lib/ai/models.ts`: the four assistants and the spreadsheet check); Default hands either back to the app's, and the Model row's description names the features that differ. Both live in `ai_settings.feature_models`: a feature's id keys its model, `effort:<feature>` its effort. Saved one choice at a time (`updateAiSettingsAction({ featureModel: { feature, model | null } })` or `{ featureEffort: { feature, effort | null } }`), read through `featureModel(settings, feature)` and `featureEffort(settings, feature)` by every route that calls a model. Why it exists: measured on a real sheet, the spreadsheet check took about 50 s on Haiku and 13–28 s on Sonnet, while the chats are fine on Haiku.
- **Effort and warm-up** (2026-12-09). Every assistant call runs at the effort an admin picks beside the model (`ai_settings.effort`, `AI_EFFORTS` in `lib/ai/models.ts`: low, medium or high; null reads as `DEFAULT_AI_EFFORT`, low). The spreadsheet comparison uses it too. `converse` marks the system prompt as a cache point of its own, and opening any chat window posts to `/api/assistant/warm` (`{ assistant }`), which writes that cache with a `max_tokens: 0` request (`warmAssistant`: no output, only the cache write is billed, booked under the assistant's own feature) so the first message does not pay for it. Tools and system are the same bytes for every user, so one warm-up per assistant, model and effort serves everybody for four minutes (`warm-claim.ts`, per server instance).
