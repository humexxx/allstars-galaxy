# CLAUDE.md

This file provides guidance for Claude Code (and any other AI coding agent)
when working on Allstars Galaxy.

> **Heads-up for agents:** docs in this repo are **segmented**. Don't dump
> module-specific knowledge here — put it in `docs/modules/<module>.md`. Don't
> rewrite this file when fixing a typo in a route. The rules and the
> change-to-doc map are in [`docs/AGENTS.md`](docs/AGENTS.md). Read it before
> closing any task that touched code.

## Project Overview

Allstars Galaxy is a personal finance and productivity web app built with
Next.js 16 (App Router), React 19, Supabase (Auth + PostgreSQL), and Drizzle
ORM. Six product modules — Finance, Portfolio, Productivity, Entertainment
(Travel), Admin, Auth — share a single Supabase auth and the same patterns
for actions / services / schemas / types.

Per-module reference docs live in [`docs/modules/`](docs/modules/).

## Documentation map

| File | Owns |
| --- | --- |
| [`README.md`](README.md) | Public-facing overview, quick start, env, links out |
| [`CLAUDE.md`](CLAUDE.md) *(this file)* | Architecture, conventions, env, workflows, release tooling |
| [`docs/AGENTS.md`](docs/AGENTS.md) | **Rules for agents** on segmented doc updates — read every task |
| [`docs/modules/<module>.md`](docs/modules/) | One file per product module: routes, actions, services, schemas, tables |
| [`docs/TYPOGRAPHY.md`](docs/TYPOGRAPHY.md) | Font system + UI typography primitives (required for UI work) |
| [`docs/SPACING.md`](docs/SPACING.md) | Spacing/padding/margin scale + app-shell offsets (required for UI work) |
| [`docs/TROUBLESHOOTING.md`](docs/TROUBLESHOOTING.md) | Environment failures that look like app bugs (DNS/`ENOTFOUND`, iCloud Private Relay) |
| [`/app/actions/AGENTS.md`](app/actions/AGENTS.md) | Server-action patterns (the *how*) |
| [`/lib/services/AGENTS.md`](lib/services/AGENTS.md) | Service-layer patterns (the *how*) |
| [`.claude/skills/`](.claude/skills/) | Playbooks, loaded on demand: `feature-slice`, `database-migration`, `write-tests`, `pre-merge`, `release`, `responsive-ui`, `data-density-ui`, plus the vendored ones in `skills-lock.json` |
| [`.claude/agents/`](.claude/agents/) | The three subagents of the shipping pipeline: `code-reviewer`, `ui-reviewer` (both read-only), `test-writer` |

Each segment owns its scope. Linking between docs is preferred over
duplicating content. When you make a change, edit **only** the segment that
owns the thing you changed — see [`docs/AGENTS.md`](docs/AGENTS.md) for the
exact change-to-doc map.

## Commands

```bash
pnpm dev            # Start dev server (http://localhost:3000)
pnpm build          # Production build
pnpm lint           # ESLint
pnpm check          # tsc + ESLint + Vitest — run before every commit
pnpm test           # Vitest — unit + integration (mocked DB)
pnpm test:watch     # Vitest watch mode
pnpm test:coverage  # Vitest with v8 coverage report
pnpm test:e2e       # Playwright — needs .env.test + running dev server
pnpm test:e2e:ui    # Playwright UI mode
pnpm db:generate    # Generate migration from schema changes
pnpm db:migrate     # Apply pending migrations
pnpm db:studio      # Drizzle Studio (http://localhost:4983)
pnpm db:seed        # Seed database
pnpm apps:capture   # Retake the More apps covers (public/apps) from the live sites
```

### Testing

- **Vitest** (`*.test.ts(x)` co-located with source) runs in Node by default
  and mocks `@/db` at the import boundary — no real Supabase needed. See
  [`vitest.config.ts`](vitest.config.ts) and [`vitest.setup.ts`](vitest.setup.ts)
  (the setup stubs the `server-only` marker so server modules can be imported
  from the test runner, and gives jsdom a `matchMedia` that matches nothing —
  a wide screen with motion allowed; a test that needs a phone stubs its own).
- **Playwright** (`e2e/*.spec.ts`) drives the real app at `http://localhost:3000`.
  Requires a dedicated Supabase test user — copy [`.env.test.example`](.env.test.example)
  to `.env.test` and fill `TEST_USER_EMAIL` / `TEST_USER_PASSWORD`. The auth
  fixture logs in once and persists `storageState` to `playwright/.auth/user.json`
  (gitignored). Per-test cleanup goes through `DATABASE_URL` from `.env` and is
  exposed as **per-module fixtures** in [`e2e/fixtures.ts`](e2e/fixtures.ts):
  `cleanFavorites`, `cleanTrips`, `cleanFinancePlans`, `cleanBoard`,
  `cleanRoadPaths`, plus a `resetUserData` catch-all. Opt into the helpers
  your spec needs in `test.beforeEach`/`afterAll`.
- Specs run with `workers: 1` because they share one Supabase user; parallel
  runs would race on shared tables.
- Coverage: `pnpm test:coverage` (powered by `@vitest/coverage-v8`). The
  service + action layers sit above 80% statements / 85% lines as of the last
  audit.
- CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs lint, `tsc`,
  vitest **and `pnpm build`** with placeholder env (`SKIP_ENV_VALIDATION=1`).
  The build is the only check that catches a server/client boundary mistake or
  a module-scope env throw, so nothing may read a secret at import time — the
  cron routes read `CRON_SECRET` per request for exactly this reason.

## Architecture

```
app/actions/         Server actions (mutations, authenticated)
app/api/             API routes + webhooks
app/portal/          Authenticated pages
components/ui/       shadcn/ui primitives
components/          Feature components
lib/services/        Business logic & data access
types/               Shared TypeScript types
schemas/             Zod validation schemas
db/schema.ts         Drizzle schema (single source of truth)
db/index.ts          Database client
migrations/          Auto-generated SQL migrations
```

## Tech Stack

- **Platform**: cross-platform (developed on Windows / PowerShell + macOS); shell scripts in `.husky/` use POSIX `sh` and require Git Bash on Windows
- **Runtime**: Node 22+
- **Framework**: Next.js 16 (App Router), React 19 (Server Components)
- **Language**: TypeScript (strict mode)
- **Styling**: Tailwind CSS v4
- **UI**: shadcn/ui, Lucide React
- **Auth/DB**: Supabase (Auth + PostgreSQL)
- **ORM**: Drizzle ORM
- **Validation**: Zod
- **Forms**: React Hook Form + Zod

## Code Conventions

### Typography
**Read [`docs/TYPOGRAPHY.md`](docs/TYPOGRAPHY.md) and
[`docs/SPACING.md`](docs/SPACING.md) before writing or modifying any UI.** The
app uses **Geist Sans** (UI, body and figures, with `tabular-nums`) and
**Geist Mono** (code and identifiers only). Prefer the primitives in `@/components/ui/typography` (`Heading`,
`Text`, `Eyebrow`, `Code`, `Mono`) over raw `text-* font-* tracking-*` chains.
Never introduce another font family. The smallest sanctioned size is `text-2xs`
(10px); never use arbitrary `text-[Npx]`. For spacing, reuse the Tailwind scale —
never arbitrary `[...]` padding/margin/gap (see SPACING.md).

### Dates
Format through [`lib/utils/date.ts`](lib/utils/date.ts) (always `en-US`). A
`YYYY-MM-DD` value is a calendar day and formats the same everywhere. An
**instant** (a timestamp) formatted in a client component must pass the
reader's zone — `formatDay(value, useReaderTimeZone())` — or the server (UTC)
and the browser render different days every evening west of Greenwich and
hydration fails. Server code gets "today" from `getRequestToday()` /
`getRequestTodayIso()` (`lib/utils/request-today.ts`, the `tz` cookie), never
from `new Date()` passed down to a client. Until the browser has written that
cookie (a device's first request) "today" is UTC's; the header writes it and
refreshes once. A render that WRITES by "today" checks `readRequestTimeZone()`
first and only reads while it is null.

### Chart colours
`--chart-1..5` in [`app/globals.css`](app/globals.css) are a **categorical**
series palette — five distinct hues in a fixed order, encoding *identity* (which
plan, which trip). They are deliberately **not** a light-to-dark ramp of one hue:
that encodes magnitude, and it made two adjacent plans indistinguishable
(ΔE 7.1 in normal vision, against a ≥15 floor).

Assign slots in order, never cycle them, and never hand-pick a replacement:
the palette is validated (lightness band, chroma floor, colour-vision
separation, contrast). Re-run the validator from the `dataviz` skill before
changing any slot, in **both** modes — the dark steps are chosen for the dark
surface, not derived from the light ones.

### Chart motion
Every chart arrives the same way, and none is left on recharts' defaults (a
1.5s ease that also ignores reduced motion). A recharts series spreads
`useChartDraw(seriesCount)(order)` from
[`components/ui/chart-motion.ts`](components/ui/chart-motion.ts): a 900ms sweep
on the app's one clock ([`components/ui/motion-clock.ts`](components/ui/motion-clock.ts):
durations and easings), each series a beat after the last, then a short move
when a range or filter changes. A chart drawn by hand uses the `chart-sweep` /
`chart-grow` / `chart-pop` / `chart-fade` utilities in
[`app/globals.css`](app/globals.css) (`--chart-at` is a part's own delay);
below the fold, wrap it in `DrawOnView` so it plays when it is seen. The plan
chart keeps its own choreography on the same clock
(`components/finance/dashboard-motion.ts`).

### Skeletons
A dashboard card's skeleton carries `data-skeleton-wave`: its bars share one
band of light fixed to the viewport (`skeleton-wave` in
[`app/globals.css`](app/globals.css)) instead of pulsing each on its own. A
skeleton is drawn in the shape of what it stands for — the ring, the ticks, the
week's seven marks, a curve where a chart goes — never as one grey block.

### Roles
Three, and the role answers exactly one question — may this account create
investment methods? `user` (client) no, `provider` yes, `admin` yes plus
impersonation and the admin area. **Which** methods somebody runs is NOT in the
role: that is `investment_methods.owner_user_id`. `UserRole` in
[`types/user.ts`](types/user.ts) is the single definition — the union was once
spelled out by hand in ten files, which is how a role ends up half-added.

### UI gotchas that only show up on screen
Both live in [`docs/SPACING.md`](docs/SPACING.md) and both read as perfectly
sensible markup:
- `Card` already supplies vertical padding. Adding `pt-6` to `CardContent`
  *doubles* the top gap instead of setting it.
- `Card` clips its children. A badge meant to straddle its edge must be a
  sibling, not a child, or it renders sliced in half.
- A control that deletes, revokes or resets in one click is wrapped in
  `ConfirmAction` (`components/ui/confirm-action.tsx`; pass `open` when a menu
  item asks, `pending` when the question should stay up until the delete
  lands); a control hidden until
  hover uses `pointer-fine:` so a touch screen still shows it.
- **Nothing lifts on hover, anywhere in the app.** No `hover:shadow-*`, no
  `hover:-translate-y-*`, no card that grows: elevation on hover is out. What
  answers the pointer instead is a darker ring (`hover:ring-foreground/25`), a
  background tint (`hover:bg-muted/40`), or a small move inside the element (an
  arrow that steps forward, a photo that draws nearer inside its own frame). A shadow that is always there (a floating button, a
  popover) is not this.
- A phone is used with one hand: navigation is the dock at the bottom
  (`MobileDock`), a page's main action goes in `ThumbBar`, and anything
  pinned to the bottom uses `bottom-safe-N`, which already clears the dock.
  A new primary action left only in a page header is out of reach.
- A page inside something (one plan, one trip) gives a phone its way back,
  name and secondary actions through `PhoneHeader`
  (`components/portal/phone-header.tsx`), which fills the app's top bar and
  pins it; the page's own header row is then `max-md:hidden`. Without it the
  bar holds a logo and scrolls away.
- To line figures up across a row of cards, pin them to the bottom
  (`mt-auto`); never try to equalise header heights, and keep variable content
  *above* the figures.

### Environment troubleshooting
`sh ~/.claude/scripts/diagnose-dns.sh` — machine-level, kept outside the repo
because the fault is not this project's. See
[`docs/TROUBLESHOOTING.md`](docs/TROUBLESHOOTING.md).

### Language
All code, comments, and documentation in **English**.

### Types
- Shared types → `/types` (export from `/types/index.ts`)
- Validation types → same file as Zod schema in `/schemas`
- Database types: `typeof table.$inferSelect`
- Validation types: `z.infer<typeof schema>`
- Always explicit return types on functions

### Schemas
- Location: `/schemas` folder
- Naming: `[name]Schema` + `[Name]Data` (`z.infer`). Add an `[Name]Input`
  (`z.input`) only when the schema transforms, defaults or coerces — that is
  what the action accepts; the service takes the parsed `…Data`.
- Export both schema and inferred type
- Shared primitives live in `schemas/common.ts`: `idSchema` (never an inline
  `z.string().uuid()`), `isoDateSchema`, `moneySchema`

### Database Changes
1. Edit `db/schema.ts` — a new table ends in `.enableRLS()` (see **Security**)
2. `pnpm db:generate`
3. `pnpm db:migrate` (see "Running migrations" below for caveats)
4. Commit schema + migrations together

### Running migrations
`drizzle-kit` uses `DIRECT_URL` (session pooler, port 5432). The Next.js app at
runtime uses `DATABASE_URL` (transaction pooler, port 6543). Both URLs differ
**only in the port number**. See `.env.example`.

**Before running migrations that change column types or add foreign keys, stop
the dev server.** Active queries from `pnpm dev` take `AccessShareLock` on
tables and block `ALTER COLUMN SET DATA TYPE` (which needs `AccessExclusiveLock`).
Symptom: `drizzle-kit migrate` appears to hang on a spinner — it is actually
waiting on a lock with no timeout. Index-only migrations (`CREATE INDEX
IF NOT EXISTS`) are safe to run with the dev server up.

For DDL that rewrites tables, prefix the generated SQL with raised timeouts:
```sql
SET statement_timeout = 0;
SET lock_timeout = '30s';
```
Supabase caps `statement_timeout` at ~8s by default on pooled connections, which
will cancel a long-running `ALTER COLUMN ... USING (...)` mid-flight.

The pre-flight check in `drizzle.config.ts` will refuse to run if `DIRECT_URL`
is missing and `DATABASE_URL` points at the transaction pooler.

drizzle applies a migration only when its journal `when` is newer than the
newest `created_at` in `drizzle.__drizzle_migrations` — never by count, name
or hash. The one database is migrated from several branches, so
`pnpm db:migrate` ([`scripts/db-migrate.ts`](scripts/db-migrate.ts)) plans by
that rule (`scripts/migration-plan.ts`): it lists another branch's applied
migrations, and refuses to run when an entry of yours is older than the
database's newest, because drizzle would skip it forever. Move that entry's
`when` past the newest and run it again.

**The database is shared with production**, which runs the code on `main`. A
migration applied ahead of its release must keep that code working: add, never
drop or rename, and give new `NOT NULL` columns a default.

### Security
- Every server action opens with an auth gate — never trust the caller:
  - **User-scoped actions** → `requireEffectiveContext()` from
    `@/lib/services/impersonation`, then scope every query to
    `ctx.effectiveUserId` (this is what honours an active impersonation
    session).
  - **A product module's pages and actions** (plans, portfolio, trading,
    board, road paths, travel, sports) open with `requireModulePage(module)` /
    `requireModuleContext(module)` from `@/lib/services/module-access-service`
    instead: the same context, refused when an admin turned the module off for
    the account. A new module page or action that skips it is reachable by an
    account that should not see it. See [`docs/modules/admin.md`](docs/modules/admin.md).
  - **Method-owner actions** → `requireProvider()` from
    `@/lib/services/auth-server` gates the *creation* of investment methods.
    Everything about a method that already exists is gated on OWNERSHIP
    (`investment_methods.owner_user_id`), not on the role — see
    [`docs/modules/auth.md`](docs/modules/auth.md) for why the role answers
    only that one question.
  - **Admin-only actions** → `requireAdmin()` / `requireAdminCached()` from
    `@/lib/services/auth-server`.
  - **Plain "is signed in" checks** → `requireAuth()` / `requireAuthCached()`
    from the same module.
- All service queries filter by `userId` for ownership
- **Every `public` table has RLS on and no policies.** Supabase's Data API
  serves those tables to anyone holding the publishable key — which ships in
  the browser bundle — and until migration 0053 it handed out every row. The
  app never goes through that API: Drizzle connects as `postgres`, the tables'
  owner, which RLS does not apply to. So a new table chains `.enableRLS()`
  (`db/schema.test.ts` fails otherwise), and the `anon` / `authenticated`
  roles hold no grants in `public`. Never use `FORCE ROW LEVEL SECURITY` — it
  would lock the app out too.
- Always validate input with Zod
- No secrets in client code

### Patterns
- Drizzle ORM for all DB operations
- Transactions for multi-table changes
- `postgres` is **patched** ([`patches/`](patches/), applied by pnpm on
  install) and runs with pipelining off — the transaction pooler loses
  pipelined answers, and the stock driver cannot open a transaction with it
  off. Both halves are in [`docs/TROUBLESHOOTING.md`](docs/TROUBLESHOOTING.md);
  upgrading the driver means re-making the patch.
- Foreign keys with cascade rules
- Timestamps (createdAt, updatedAt) on all tables
- Use shadcn/ui components from `/components/ui`
- Avoid `any` — use `unknown` with type guards
- Minimal comments (only complex logic)

### Commit messages & releases
This repo uses **Conventional Commits** ([spec](https://www.conventionalcommits.org/)),
enforced by `commitlint` via a `husky` `commit-msg` hook. Format:

```
<type>(<scope>): <subject>
```

- **type** (required): `feat`, `fix`, `perf`, `refactor`, `docs`, `style`,
  `test`, `build`, `ci`, `chore`, `revert`
- **scope** (optional, but constrained): `auth`, `db`, `finance`, `portfolio`, `travel`,
  `entertainment`, `landing`, `portal`, `ui`, `deps`, `release`, `ci`, `docs`,
  `config`, `types`, `schemas`, `wellness`, `integrations` — extend the list in [`commitlint.config.mjs`](commitlint.config.mjs) if needed.
- **subject**: imperative, lower-case start, no trailing period, ≤100 chars total header.
- **Breaking change**: append `!` after type/scope (e.g. `feat(db)!: drop legacy column`)
  or include a `BREAKING CHANGE:` footer.

Examples:
- `feat(finance): add monthly income forecast`
- `fix(travel): correct timezone offset on trip dates`
- `refactor(portal): extract plan editor into hook`
- `feat(db)!: rename plans.user_id to plans.owner_id`

**Versioning is automated, and it happens on `main`.** `develop` is where work
lands and where nothing is versioned — a feature merged there is not a release.
Merging `develop` → `main` is the release gesture: `release-please` opens a
Release PR that bumps `package.json` + the manifest and writes `CHANGELOG.md`
from the Conventional Commits since the last tag. Merging **that** PR tags the
commit and cuts the GitHub release, so a tag always points at a commit that is
on `main`. A follow-up PR carries the bump back to `develop`, or the next
release would be computed from a version that is no longer true. See
[.github/workflows/release-please.yml](.github/workflows/release-please.yml).

The bump comes from the commit types — `feat` minor, `fix`/`perf` patch, `!` or
a `BREAKING CHANGE:` footer major. Nobody edits `package.json` by hand.

The sidebar footer shows the running version. It reads
`NEXT_PUBLIC_APP_VERSION`, injected from `package.json` at build time via
[next.config.ts](next.config.ts), so every release rebuild surfaces the new
number without anyone editing a string.

## Environment Variables

Required in `.env` (see `.env.example` for full template):
```
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY
DATABASE_URL    # Supabase transaction pooler (:6543) — used by the app at runtime
DIRECT_URL      # Supabase session pooler (:5432) — used by drizzle-kit only
CRON_SECRET
ALLOW_SIGNUPS  # "true" opens new accounts; anything else (incl. unset) closes them
```

**`ALLOW_SIGNUPS` is fail-closed and app-side only.** It gates `/signup`, the
login page's sign-up link, the landing's calls to action (they point at
`/login` while closed), and the OAuth callback (which rejects an account
created by that very sign-in — OAuth is a signup path too). It does **not** stop
a direct `auth.signUp` call: that runs in the browser against Supabase with the
publishable key. Pair it with Supabase's own *Allow new users to sign up*
toggle, which is the actual enforcement. See [`lib/auth/signups.ts`](lib/auth/signups.ts).

Optional (feature-gated, each sport falls back to mock when unset):
```
# football / soccer
FOOTBALL_DATA_API_KEY   # EPL, La Liga, Bundesliga, Serie A, Ligue 1, UCL,
                        # World Cup, Euro. Free: 10 req/min, X-Auth-Token header.
                        # https://www.football-data.org/client/register

# NBA
BALLDONTLIE_API_KEY     # NBA only (free tier = single sport). 5 req/min.
                        # https://app.balldontlie.io

# market data — prices the assets backing investment methods (margin maths)
MASSIVE_API_KEY         # Massive, formerly Polygon.io (rebranded early 2026).
                        # Crypto, indices, stocks, ETFs, forex from one key.
                        # Free "Basic" tier per asset class: end-of-day data,
                        # 5 req/min, no card. Sent as Authorization: Bearer.
                        # Host is still api.polygon.io-compatible; override with
                        # MASSIVE_API_BASE_URL. https://massive.com
                        # Unset = only keyless CoinGecko (crypto) still quotes.

# padel
PADEL_API_KEY           # Premier Padel + FIP tournaments, last 6 months of
                        # matches free. 50K req/mo. https://padelapi.org

# F1 news
RAPIDAPI_KEY            # Refreshes the stored F1 news archive on the daily
                        # cron. Unset = no refresh (not a cron failure); the
                        # articles already stored keep reading.

# AI assistants (Travel, Sports, Plans)
ANTHROPIC_API_KEY       # Claude API key for the assistants' chats.
                        # Unset = no assistant button. Admins, and accounts an
                        # admin granted the AI feature (Users → Access…), since
                        # every message spends API credit. A Max plan's
                        # monthly API credit covers it (claim it by linking a
                        # Console organization from claude.ai Billing).

# Google Sheets attached to plans
GOOGLE_CLIENT_ID        # OAuth client (type "Web application") in a Google
GOOGLE_CLIENT_SECRET    # Cloud project with the Google Sheets API enabled.
                        # Authorised redirect URI: <origin>/api/google/callback
                        # (http://localhost:3000 and the production origin).
                        # The secret
                        # also keys the stored refresh tokens: rotating it
                        # makes every user connect Google again.
                        # Unset = no Google Sheet card on a plan, no checks.
                        # Also needs ANTHROPIC_API_KEY (the comparison is a
                        # model call, booked as `plan-sheet`).
GOOGLE_PICKER_API_KEY   # Optional, with the two above. A browser API key
                        # restricted to the Google Picker API and the site's
                        # origins (also listed as the OAuth client's
                        # authorised JavaScript origins). Set = the user
                        # chooses the sheet in Google's picker and the app
                        # asks only for `drive.file` (not a sensitive scope,
                        # so no Google verification). Unset = paste a link,
                        # scope `spreadsheets.readonly`. Changing it makes
                        # existing links reconnect.
                        # TODO (open as of 2026-12-09): the Google Cloud
                        # project's OAuth app is still in "Testing". Only
                        # the test users listed under Google Auth Platform
                        # → Audience can connect, and their access expires
                        # every 7 days. Before other accounts use this:
                        # Publish app ("In production"), then submit it for
                        # verification only if GOOGLE_PICKER_API_KEY is left
                        # unset (spreadsheets.readonly is a sensitive scope:
                        # "unverified app" warning, 100-user cap). Also fix
                        # the app name there ("allstarts-galaxy" has a stray
                        # t; Branding).

# integrations (/portal/integrations)
INTEGRATIONS_ENCRYPTION_KEY  # 32 bytes, base64 (`openssl rand -base64 32`).
                        # Seals each account's third-party sign-ins (AES-256-GCM)
                        # before they are stored. Unset = no account can connect;
                        # rotating it = every owner connects again. Read per
                        # call, never at import.
PAPAJOHNS_ORDERS_ENABLED     # "true" lets the Papa John's integration send an
                        # order (paid at the door). Anything else, incl. unset,
                        # prices and confirms but never sends. Fail-closed.

# DORMANT — kept for reference, not used by any service today:
API_SPORTS_KEY          # Free tier hard-locked to seasons 2022-2024, unusable
                        # for current data. ~$100/mo for the All Sports paid
                        # plan if we ever upgrade. https://dashboard.api-sports.io
```

F1 (Jolpica, plus ESPN for the dashboard card and OpenF1 for each session's
results), LoL (Lolesports), tennis and the NFL (ESPN) are key-less — nothing to configure in `.env`. The NBA's games
need `BALLDONTLIE_API_KEY`; its table comes from ESPN, also key-less.

## Common Workflows

### New Feature (existing module)
1. Types in `/types/[feature].ts`
2. Schema in `/schemas/[feature].ts`
3. DB schema in `db/schema.ts` → generate → migrate
4. Service in `/lib/services/[feature]-service.ts`
5. Actions in `/app/actions/[feature].ts`
6. UI in `/components/[feature]/`
7. Page in `/app/portal/[feature]/page.tsx`, with a `loading.tsx` beside it
   shaped like the page. A `loading.tsx` also wraps every route below it, and a
   reload paints it before theirs: a skeleton for one page shares a route group
   with it (`app/portal/(dashboard)/`, `plans/(list)/`,
   `travel-planner/(list)/`). There is no portal-wide fallback, so a route
   without its own shows no skeleton at all.
8. **Update the module doc** — bump *Last reviewed*, add a bullet for the new
   route / action / service / schema / type / table in
   [`docs/modules/<module>.md`](docs/modules/).

### New Module
1. Steps 1–7 above, scoped to the new module.
2. Copy [`docs/modules/_TEMPLATE.md`](docs/modules/_TEMPLATE.md) →
   `docs/modules/<module>.md` and fill it.
3. Register the module in [`docs/modules/README.md`](docs/modules/README.md)
   and in the change-to-doc map inside [`docs/AGENTS.md`](docs/AGENTS.md).
4. Add the module's scope (if new) to
   [`commitlint.config.mjs`](commitlint.config.mjs) `scope-enum`.

### New Server Action
- Open with the auth gate — `requireEffectiveContext()` for user-scoped work,
  `requireAdmin()` for admin-only (see **Security** above)
- Define Zod schema, call service, revalidate paths
- See [`/app/actions/AGENTS.md`](app/actions/AGENTS.md) for the canonical
  pattern.

### Adding UI Components
```bash
pnpm dlx shadcn@latest add [component]
```

### Closing any task (checklist)
Before considering a code change complete:

- [ ] Did I add / remove / rename a route, action, service, schema, type, or
      DB table? → update the relevant
      [`docs/modules/<module>.md`](docs/modules/) (bullet + *Last reviewed*).
- [ ] Did I introduce a new Conventional Commits scope? → add it to
      [`commitlint.config.mjs`](commitlint.config.mjs) **and** mention it in
      the module doc's *Notes*.
- [ ] Did I change env vars, scripts, or platform requirements? → update this
      file and (if user-facing) [`README.md`](README.md).
- [ ] Did I touch a public surface (landing, signup, public trip share)?
      → update [`README.md`](README.md).

Full rules: [`docs/AGENTS.md`](docs/AGENTS.md).
