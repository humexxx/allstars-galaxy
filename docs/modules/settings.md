# Settings

> **Status:** Active
> **Last reviewed:** 2026-12-16

## Overview
Personal portal preferences. Appearance holds the decorative module mascot (a
small overworld hero doing whatever the module on screen is about) — whether
it shows, and which character plays it — shown after the content of module pages: mining gold on
Plans, watering a money tree on Portfolio, calling a chart on the Trading
Journal, moving a card to Done on the Board, ticking each day's signpost on
Road Paths, playing the sport on screen on Sports, reading a map on Travel.

## Routes
- `/portal/settings` — preferences page (appearance toggles); the section rail
  is `Tabs orientation="vertical"` with real panels, vertical from `lg` (a
  horizontal scroll rail below — beside the app sidebar a second rail left the
  pane 220px wide). `settings/loading.tsx` draws the rail and one card. An
  admin (by real role) also gets an **AI** category: the travel assistant's
  model, the month's spend against the plan's API credit, and the API key's
  expiry

## Server actions — `/app/actions/`
- `user-preferences.ts` — `setShowContextAvatarAction` (toggle the module mascot), `setMascotCharacterAction` (who plays it), `ActionResult`
- `ai-settings.ts` — `updateAiSettingsAction` (model and/or key expiry; `requireAdminCached`, revalidates the portal layout), `ActionResult<AiSettings>`

## Services — `/lib/services/`
- `user-preferences-service.ts` — `getUserPreferences` (returns defaults when the user has no row) / `setShowContextAvatar` / `setMascotCharacter` (upserts; a stored character the app no longer knows reads as the default)
- `ai-service.ts` — `getAiSettings` (defaults when there is no row; a retired model reads as the default, `DEFAULT_AI_MODEL`: Claude Haiku 5.5 since 2026-12-09; a call answered by a model outside the list is priced at the dearest rates, `aiRates`), `updateAiSettings` (upsert of the one row), `recordAiUsage` (one Claude call's tokens and cost), `getAiSpendSince(userId, since)` (what an account has spent, for the daily limit), `getAiUsageSummary(timeZone, today)` (today and the last six calendar months, reader's zone)

## Schemas — `/schemas/`
- `user-preferences.ts` — `setShowContextAvatarSchema` / `SetShowContextAvatarData`, `setMascotCharacterSchema` / `SetMascotCharacterData` (one of `MASCOT_CHARACTERS`)
- `ai-settings.ts` — `updateAiSettingsSchema` / `UpdateAiSettingsData` (a model from `AI_MODEL_IDS`, an effort from `AI_EFFORT_IDS`, a date or null)

## Types — `/types/`
- `preferences.ts` — `UserPreferences` (the service still owns the default values), `MASCOT_CHARACTERS` / `MascotCharacter` / `DEFAULT_MASCOT_CHARACTER` / `MASCOT_CHARACTER_LABELS` (the cast: Explorer, Robot, Cat, Beagle, Ninja, Fighter, Messi, Einstein, Buffett — all drawn for this app)
- `ai.ts` — `AiSettings`, `AiSpend`, `AiUsageSummary`

## Components
`components/settings/` — `preferences-form.tsx` (optimistic Switch row, a radio grid of `HeroPortrait`s to pick the character, and a live mascot preview played by it, the finance scene imported on its own so the other scenes stay out of the settings bundle); `ai-settings.tsx` (`AiSettingsPane`: one popover holding the model list and an effort `Slider`, a dialog for a model per feature, spend with a `Progress` against the credit, earlier months, key status and an expiry `DateField`); `settings-shell.tsx` takes `ai` and adds the category only when it is present. `components/portal/ai-key-expiry-notice.tsx` is the admins' reminder dialog, mounted by `app/portal/layout.tsx`. The mascot itself is [`components/portal/context-avatar.tsx`](../../components/portal/context-avatar.tsx), a thin entry over [`components/portal/mascot/`](../../components/portal/mascot/): `toon.tsx` (the rig: one soft bean that is head and body, its face high on the side it looks to, two stub arms, two large feet; `Ball` / `Wear` / `Face` are what a look paints with), `looks.tsx` (`LOOKS`: per character a palette, the bean per face, and what grows out of it or rides behind), `characters.tsx` (`Hero` / `HeroHead` / `HeroPortrait`: near hand at (-0.8, -15), feet at (0, 0); colours are a look's own hexes, dimmed under `.dark` by `--ctxa-lit`), `kit.tsx` (re-exports the hero; the stage, a patch of ground textured per tone that fades into the page; the scalloped conifers, tufts and flowers scenes dress it with; the palette as `--ctxa-*` custom properties re-tinted under `.dark`, and the keyframe helpers `loop` / `arc` / `stepFrames`) and one scene per variant: `finance-scene.tsx` (mines a gold-veined boulder and carries the nuggets to a chest, posed by `FinanceMood`), `sports-scene.tsx` (one short loop per `SportId`: a goal, a field goal, a jump shot, a batting cage, a slap shot, rallies against a wall, a lap, a wave, a ranked game) and `travel-scene.tsx` (a map at a crossroads, suitcase packed, destinations in a thought bubble). Pure SVG + CSS keyframes (no client JS); every part of a scene is keyed to one generated timeline on a `--ctxa-cycle` clock, each scene prefixes its classes because scenes share the page's styles, and animations stop under `prefers-reduced-motion` on a pose that still reads. [`components/portal/module-mascot.tsx`](../../components/portal/module-mascot.tsx) is the server mount: it reads the preferences and renders the variant, played by the chosen character, or nothing. The character travels as a prop — `ContextAvatar` → scene → `Hero` — because server components share no context.

## DB tables — `db/schema.ts`
- `user_preferences` — one row per user, created lazily on first write; absence of a row means "all defaults" (the service layer owns the default values); `mascot_character` (text, default `explorer`) is who plays the mascot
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
- Each module owns rendering the mascot, always inside a `<Suspense fallback={null}>` after the content so no page waits on the preference: `app/portal/finance/plans/layout.tsx` (posed by the main plan — see [finance.md](./finance.md)), the Sports hub and its race and tournament pages (the page knows the sport; the layout does not) and `app/portal/entertainment/travel-planner/layout.tsx` — see [entertainment.md](./entertainment.md) — `app/portal/finance/portfolio/page.tsx` ([portfolio.md](./portfolio.md)), `app/portal/finance/trading/layout.tsx` ([finance.md](./finance.md)) and the Board's and Road Paths' layouts ([productivity.md](./productivity.md)). This module only owns the preference itself. A new variant is a scene file beside the others, a member of `ContextAvatarProps`, and a `<ModuleMascot>` in the module. A new character is an id in `MASCOT_CHARACTERS`, its label, and a `ToonLook` in `mascot/looks.tsx` — no scene changes, no migration (the column is free text, validated by Zod). Since 2026-12-09 the hero is a round cartoon creature (`mascot/toon.tsx`): every surface shaded from a lit side to a dark one, and soft, so it is never still — breathing squashes and stretches it, its weight rolls from foot to foot, ears, tails and antennas swing a beat late, the eyes blink and glance back. A scene moves it through `Hero`'s joint classes (`arm`, `forearm`, `hand`, `nearLeg`, `nearShin`, `nearFoot` and their far twins, `head`) and the kit's `stepFrames` / `kneeFrames` / `armSwingFrames` / `bounceFrames` (the hop of a walk). The body stands ahead of the near arm and carries its face high, so what the hand holds sits under the face; `SEAT` is the transform a scene uses to hang something on the body. The ground under every scene is a patch that fades into the page on all sides, not a block with an edge.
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
- **Only the chosen portrait moves.** The character picker draws nine portraits of a dozen loops each; the eight not chosen carry `data-mascot-still` and stay paused. The scene under them sits in `MascotStage` (`components/portal/page-mascot.tsx`), which pauses a scene until about a third of it shows, as `PageMascot` does at the foot of a page. The threshold matters there: a page's mascot peeks a sliver under the fold by design, and with none every loop ran on a page nobody scrolled.
