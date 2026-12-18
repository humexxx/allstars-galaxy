# Allstars Galaxy

Personal finance and productivity web app. Plan and confirm monthly cashflow,
track a real investment portfolio, run a kanban board and long-term goals, and
plan trips with shareable itineraries — all behind a single Supabase auth.

Built with **Next.js 16 (App Router)**, **React 19** (Server Components),
**Tailwind v4**, **shadcn/ui**, **Drizzle ORM**, **Supabase**, and **Zod**.

## Modules

| Module | What it does | Doc |
| --- | --- | --- |
| Finance | Plans (incomes / expenses / debts) with monthly confirmation & health scoring; a trading journal (calendar, analytics, AI assistant) the plans count | [docs/modules/finance.md](docs/modules/finance.md) |
| Portfolio | Real portfolio: transactions, snapshots, investment methods | [docs/modules/portfolio.md](docs/modules/portfolio.md) |
| Productivity | Daily kanban board + road paths: habits on a weekly schedule (streaks, calendar) and goals with milestones | [docs/modules/productivity.md](docs/modules/productivity.md) |
| Entertainment | Trip planner with public share links (one trip, or several behind a single link), live sports scores, standings and F1 news, and packs of YouTube channels with their daily videos | [docs/modules/entertainment.md](docs/modules/entertainment.md) |
| Wellness | Calorie calculator: daily target and macros for a goal | [docs/modules/wellness.md](docs/modules/wellness.md) |
| Integrations | Per-account integrations; book a barbershop appointment (BEWE), order your usual Papa John's | [docs/modules/integrations.md](docs/modules/integrations.md) |
| Admin | User management, transaction approvals, impersonation | [docs/modules/admin.md](docs/modules/admin.md) |
| Auth | Supabase email auth + server action wrappers | [docs/modules/auth.md](docs/modules/auth.md) |

The public landing (`/`) shows the product drawn rather than photographed: a
sample dashboard in the hero and a mosaic of the modules, each with a small
drawing of its screen (`components/landing/landing-vignettes.tsx`), all read
from one module list (`components/landing/modules.ts`).

## Quick start

```bash
git clone https://github.com/humexxx/allstars-galaxy.git
cd allstars-galaxy
cp .env.example .env   # fill in Supabase URL, keys, and DATABASE_URL / DIRECT_URL
pnpm install           # also wires the husky commit-msg hook
pnpm db:migrate        # apply migrations against your DB
pnpm dev               # http://localhost:3000
```

Requires **Node 22+** and **pnpm 11+**.

## Scripts

```bash
pnpm dev          # dev server (http://localhost:3000)
pnpm build        # production build
pnpm start        # production server
pnpm lint         # ESLint
pnpm db:generate  # generate Drizzle migration from db/schema.ts
pnpm db:migrate   # apply pending migrations (stop dev server first for type changes)
pnpm db:studio    # Drizzle Studio (http://localhost:4983)
pnpm db:seed      # seed the database
```

## Environment

See [`.env.example`](.env.example) for the full template. Minimum:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY`
- `DATABASE_URL` — Supabase transaction pooler (port `6543`), used by the app
- `DIRECT_URL` — Supabase session pooler (port `5432`), used by `drizzle-kit`
- `CRON_SECRET` — protects `/api/cron/daily`
- `ALLOW_SIGNUPS` — `true` opens new accounts; anything else keeps them closed,
  and the landing's calls to action point at login instead

## Releases

This repo uses **Conventional Commits** + **release-please**. Push to `develop`
with messages like `feat(finance): …` or `fix(travel): …` and release-please
opens a Release PR that bumps `package.json`, updates `CHANGELOG.md`, and tags
the release. The version label in the sidebar reads `NEXT_PUBLIC_APP_VERSION`
which is injected from `package.json` at build time — every release rebuild
surfaces the new version automatically.

Full format and scope rules: [CLAUDE.md → Commit messages & releases](CLAUDE.md#commit-messages--releases).

## Documentation

- [CLAUDE.md](CLAUDE.md) — architecture, conventions, env, workflows (the source
  of truth for contributors and agents).
- [docs/modules/](docs/modules/) — one short doc per product module.
- [docs/TYPOGRAPHY.md](docs/TYPOGRAPHY.md) — Geist + UI typography primitives
  (required reading before touching UI).
- [docs/SPACING.md](docs/SPACING.md) — spacing scale + app-shell offsets
  (required reading before touching UI).
- [docs/AGENTS.md](docs/AGENTS.md) — **rules for agents** on how to keep this
  documentation in sync as code changes (segmented updates, no rewrites).
- [.claude/skills/](.claude/skills/) and [.claude/agents/](.claude/agents/) —
  the agent playbooks (feature slice, DB migration, tests, pre-merge review,
  release, UI) and the reviewers they start.

## License

Private and confidential.
