# Portfolio

> **Status:** Active (page redesigned to mirror plan-editor layout)
> **Last reviewed:** 2026-12-30

## Overview
Tracks the user's real portfolio: transactions (buys/withdrawals), historical
snapshots, and the catalog of investment methods (vehicles) with risk/ROI
metadata. Interest math is shared with [Finance](./finance.md).

## Routes
- `/portal/finance/portfolio` — main portfolio view
- `/portal/investment-methods` — 308 to `/portal/finance/portfolio` via `redirects()` in `next.config.ts` (the catalog lives in its Methods tab; a page-level redirect lost its status to the streaming loading.tsx)

## Server actions — `/app/actions/`
- `transactions.ts` — `createTransactionAction` (replaces the legacy `/api/transactions` route)
- `portfolio-snapshots.ts` — create manual snapshots of portfolio value (`ActionResult<{ snapshotsCreated }>`)
- `admin-transactions.ts` — admin-only approve/reject of transactions (see [Admin](./admin.md))
- `allocations.ts` — `setAllocationsAction`, `repriceContributionsAction`, `createPriceAssetAction`, `setManualPriceAction`, `updateMethodAction`; gated on **owning the method**, not merely on being an admin. `setManualPriceAction` prices only `manual` assets, and only for a real (non-impersonating) admin or a caller who owns every method allocating the asset
- `price-refresh.ts` — `refreshPricesAction`: the chart's **Refresh** button; refreshes the prices behind the caller's own methods (`ActionResult<PriceRefreshOutcome>`: `current` with `newerAt`, or `refreshed` with `fetched` / `missed`)

Every action returns `ActionResult<X>` (see `app/actions/AGENTS.md`).

## Services — `/lib/services/`
- `portfolio-service.ts` — portfolio state and composition
- `transaction-service.ts` — transaction CRUD and filtering
- `snapshot-service.ts` — snapshot persistence/queries
- `interest-service.ts` — ROI math (shared with [Finance](./finance.md)); `applyMonthlyInterest(forMonth, beforeDate?)` claims the month and compounds in one transaction. The compounding is a single `UPDATE` with the arithmetic in Postgres (`round(current_value * (1 + roi / 100), 2)`): a read-then-write overwrote a withdrawal approved in between with a value computed from the old balance, and `numeric` rounds exactly where `toFixed` on a float could miss a cent
- `chart-service.ts` — chart data shaping (shared utility)
- `price-service.ts` — quote storage + provider dispatch (`refreshPrices({ assetIds? })`, `getLatestPrices`, `listPriceAssets`, `getPriceAsset`, `createPriceAsset`, `insertManualQuote`); `getHeldQuotes` (the assets behind the owner's book, each with its newest quote time), `refreshHeldPrices` (on-demand refresh, see Notes), `priceCronSchedule` (the price cron, read from `vercel.json`)
- `price-providers/` — one module per source: `massive.ts`, `coingecko.ts`, shared `types.ts`
- `margin-service.ts` — margin maths over derived positions (never stored); its shapes live in `types/margin.ts`. `getManagedOverview` names the owner in every statement, so its reads leave together, and also returns `heldQuotes` and `allocationsByTransaction` from the same rows
- `investment-method-service.ts` — `listAllInvestmentMethods`, `isMethodOwner`, `ownsAnyMethod`, `isAssetOnlyInOwnMethods`, `updateInvestmentMethod` (owner-scoped WHERE, one transaction returning `{ before, after }`) — the queries `allocations.ts` and the portfolio page used to run against `db` directly
- `allocation-service.ts` — policy CRUD, `backfillTransactionAllocations`, `backfillAllOwners`, `getDerivedHoldings(ownerUserId)`, `getAllocationsByTransaction` (the CSV export)
- `margin-service.ts` also exports the pure builders `buildHistoryInput`, `buildInvestors` and `summarizeManagedAssets` (unit-tested without a DB), and `getManagedAssets` (request-cached `ManagedAssets` for the finance plan)

## Schemas — `/schemas/`
- `transaction.ts` — `CreateTransactionData`; `amount` is `moneySchema`
- `snapshot.ts` — `snapshotSourceSchema`
- `allocations.ts` — `SetAllocationsData`, `SetManualPriceData`, `UpdateMethodData`, `CreatePriceAssetInput` (`z.input`, the symbol is upper-cased) / `CreatePriceAssetData`

## Types — `/types/`
- `portfolio.ts` — incl. `AssetOption`, `TransactionAllocationView`, `TransactionTableRow`, `PriceFreshnessData`
- `transaction.ts` — `Transaction` (`$inferSelect`), `TransactionStatus` / `TransactionType` (defined once)
- `chart.ts` — `ChartDataPoint`, `TimeRange`
- `margin.ts` — `MarginOverview`, `InvestorBreakdown`, `MarginHistoryInput`, `MethodAllocationSummary`, `ManagedOverview`, `ManagedAssets`

Removed as dead in the 2026-09-29 pass: `types/api.ts`, `types/snapshot.ts`, `lib/finance/managed-capital.ts`, `allocation-chart.tsx`, `portfolio-assets-table.tsx`, and the unused service functions `getTransactionCurrentValue`, `getManagedContributions`, `getManagedPerformanceSeries`, `getMarginOverview`, `getMarginHistory`, `getInvestorBreakdown`, `getMethodAllocations`, `backfillHistoricalQuotes`.

## Components
- `components/portfolio/portfolio-client.tsx` — page shell: `PageHeader size="compact"` (Default badge, three actions; on a phone hide values and a "..." menu with the export sit in the top bar, `phoneActions`), 4-card KPI grid (an investor: Balance, Last 30 days, Earned in total, Next interest; an owner: `OwnerKpiGrid`), Overview / Holdings (an investor) / Transactions / Methods (an owner) tabs. Registers `Show charts`, `Hide values`, and admin `Manual snapshot` / `Clear manual snapshots` (a `ConfirmAction` that stays up while it runs) into the global dev drawer via `useRegisterDevTool` from `components/dev-tools/`.
- `components/portfolio/investment-methods-view.tsx` — `/portal/investment-methods` view: plan-style header, 4-card KPI grid (Methods, Authors, Avg monthly ROI, Best monthly ROI), inline Risk-profile breakdown bar, grouped-by-author method cards with risk-tinted badges. Registers a `Show disabled methods` toggle in the dev drawer that hot-reveals methods normally filtered out.
- `components/portfolio/` — supporting pieces: transactions table, performance chart (lazy-loaded), add-transaction dialog (`deferred()`, fetched when idle or on the button's hover/focus), manual-snapshot dialog, asset/allocation views.
- `components/portfolio/price-freshness.tsx` — "Prices updated 2 h ago · next in 21 h" + Refresh, in the margin chart's bottom-right corner (`MarginChart status`); exact times per asset in a tooltip that a tap also opens. Its maths is `lib/finance/price-freshness.ts` (pure: cron parsing, next/last run, staleness, overdue, cooldown).
- `components/portfolio/figures.ts` — `formatUnits` (2 decimals from one unit up, 4 significant digits below) and `formatRoi` (2–4 decimals, the stored precision).
- `components/portfolio/performance-series.ts` — `performanceSeries` (the chart's value series, ending at the live total) and `rangeGain` (a range's gain net of deposits and withdrawals). Pure, no `"use client"`, so the server page can call it.
- `app/api/portfolio/export/csv.ts` — `cell` / `signed`, the CSV quoting helpers (a route file may only export handlers). *Removed in the redesign:* `portfolio-header.tsx`, `stats-cards.tsx` (their concerns moved into `portfolio-client.tsx` and the dev drawer).

## DB tables — `db/schema.ts`
- `portfolios` — user's portfolio account
- `transactions` — buy/withdrawal transactions with approval workflow; `source_transaction_id` (the buy a withdrawal draws from) is a foreign key to the table itself since migration 0074, set null on delete
- `portfolio_snapshots` — historical portfolio value; `idx_snapshots_lookup` `(portfolio_id, date desc)` serves every chart and latest-snapshot read (hand-written in migration 0007, declared in `db/schema.ts` since 0074)
- `investment_methods` — investment vehicles with risk/ROI metadata; `owner_user_id` indexed, `updated_at` set by `updateMethodAction`. `monthly_roi` is the fixed return promised to clients; `expected_monthly_roi` (nullable; migration `0063_quiet_spiral`) is what the owner expects the capital to really earn — private to the owner (`methodColumnsFor` in `lib/services/method-columns.ts` returns it only on the viewer's own methods, NULL elsewhere, so a client's portfolio never carries it), edited in the method dialog, and the rate the owner's finance plans grow the managed assets at
- `price_assets` — catalogue of quotable assets (`symbol`, `external_id`, `source`, `last_attempt_at`)
- `price_quotes` — append-only price history, one row per fetch; `(asset_id, fetched_at desc)` index serves the `DISTINCT ON` latest-price read
- `method_allocations` — the policy: what share of incoming money goes to which asset
- `transaction_allocations` — what each contribution actually bought, at that day's price (immutable)
- `app_state` — global key-value (cron state, etc.) — also touched by other modules; `last_manual_price_refresh` is the Refresh cooldown

## Notes

- **The investor table draws coverage as a bar** (2026-12-18) under each
  Owed figure: positions over owed, capped at full. The same quantity as the
  Margin column, as a length.
- **Empty is the same page at zero.** With no portfolio, or nothing approved yet, the page keeps its compact header, its three tabs and its figures at $0.00 (an owner's figures too), with a flat chart from the month's start to today (built by the page) and the transactions table's headers over one empty line. A pending first transaction adds a note above the figures. A zero is neutral, never green. The separate `EmptyPortfolio` page is gone.
- The admin-only "add for a user" picker and the snapshot tools are off while an admin impersonates, as the transaction actions already decided.
- **Logic audit (2026-09-11).** Monthly interest is idempotent per calendar month: the cron consults `last_interest_run` on every day (the 1st included), a failure writes `last_interest_error` instead, and the admin's manual "apply interest" goes through the same month claim (see 2026-10-16). Approve/reject only move a `pending` row (re-approval used to reset accrued value). `PortfolioStats.totalWithdrawn` and `getPortfolioAssets` add approved withdrawals back into profit. `getDerivedHoldings` keeps `closed` buys' units; `backfillTransactionAllocations` and `setMethodAllocations` require a policy that totals 100%. The performance chart no longer fabricates a $0 origin. Daily snapshots skip a portfolio already snapshotted today; `COUNT(*)` is cast to int. The investor summary joins on `investorId`; the admin filter ignores a non-UUID user id; the CSV signs withdrawals.
- **Review fixes (2026-10-16).** `applyMonthlyInterest` claims the month with a conditional upsert of `app_state.last_interest_run` (only a UTC month later than the one on record) inside the compounding transaction, so concurrent runs, a failed record write, or cron + manual snapshot can never compound a month twice; months up to the record count as done, and the manual path claims the snapshot's month (refused if taken or in the future). The manual-snapshot dialog sends "now" for today and the end of the local day for a past day — local midnight dropped that day's transactions. `backfillTransactionAllocations` prices `closed` buys too (same statuses as `getDerivedHoldings`). `isAssetOnlyInOwnMethods` also refuses when another owner's methods hold units of the asset in `transaction_allocations`.
- **The owner-only chart loads on demand.** `MarginChart` is `next/dynamic`
  in `portfolio-client.tsx`, so an investor's bundle does not carry the owner
  dashboard. `getUserPortfolio` / `getPortfolioAssets` are request-cached — every plan projection asks for them.
- **The page reads each thing once (2026-12-15).** Its figures come from
  `portfolioStatsOf(rows)`, over the
  transactions it already loaded; the rows `getManagedOverview` read also give
  the tables' allocations, their prices and how old those are (2026-12-28). The browser receives the holdings worked out
  on the server (`holdingsOf`) and the table rows, not the raw transactions a
  second time, and an admin's user picker gets id, name and email only. The
  method editor, the allocation dialog and the manual-snapshot dialog are
  `next/dynamic`.
- **Methods have an owner.** `investment_methods.owner_user_id` (nullable, FK
  SET NULL) is the admin who runs the method; other users invest through them.
  NULL keeps the old global-catalogue behaviour, and is now also the only case
  with no display credit — the `author` column is gone.
- **`getMethodInvestors(ownerUserId)`** aggregates who holds money in an admin's
  methods, mirroring `getPortfolioAssets` maths exactly so the owner sees the
  same figure the investor sees. Surfaced as an **Investors** tab that only
  appears for users who own methods.
- **Third-party capital stays out of the portfolio KPIs, but its assets count
  in the finance plan.** It is a read-only aggregate, computed on the fly,
  outside the KPI grid. Since 2026-11-03 (owner's decision) a plan that
  includes the portfolio adds the market value of the positions investors'
  money bought (`getManagedAssets`, held flat), not the margin; the liability
  is not subtracted there.
- **Investment Methods lives inside Portfolio** (Methods tab), not its own
  route. `/portal/investment-methods` is a permanent redirect — kept for
  bookmarks; the landing covers Methods inside its Portfolio card — and the
  sidebar entry is gone. The page
  fetches ALL methods (enabled + disabled) because `InvestmentMethodsView`
  filters to enabled itself and has a dev toggle for the rest; the transaction
  form gets the enabled subset. The tabs render **even without a portfolio**,
  so the catalogue stays browsable before you own anything.
- **Owners and investors see different Overviews, and exactly one chart each.**
  An investor's portfolio value IS their position, so they keep
  `PortfolioKpiGrid` and `PerformanceChart`. An owner's "portfolio value" is
  the sum of what they OWE, so showing it as a headline made a badly underwater
  book read as growth — they get `OwnerKpiGrid` (Contributed / Owed, the two
  fixed sides of the book) and `MarginChart`, whose header carries the two
  live figures: today's allocations, large, with the margin under them, each
  measured against last month's point of the series (`DeltaChip`, as on Plans).
  Contributed carries no share — it is the base, so its share is always 100%.
- **`MarginChart` plots allocations and liability on one axis.** The gap
  between the two lines IS the margin; splitting them across two charts would
  make the reader compute it. Filtering by investor or method re-derives the
  series in the browser from the raw contributions — no round trip — which is
  why `getManagedOverview` ships `historyInput` alongside the computed series.
  Both filters are multi-selects (type to find, each pick a removable chip,
  none picked = all); ranges are 3M / 6M / 1Y / 5Y / All, at the card's top.
- **The Managed tab holds the detail**: per-method allocation policy and the
  per-person breakdown. No chart there — there is one chart in the module.
- **Removed with this**: `ManagedCapitalCard` (its split view was the second
  chart), the All-capital/Only-mine scope toggle (it drove a KPI grid and a
  performance chart that owners no longer see), and the two queries feeding
  them.
- **Margin history discounts BACKWARDS from stored `currentValue`**, it does
  not recompute forwards from `initialValue`. The real data compounds 14
  periods across ~11.5 calendar months, so a forward formula disagrees with
  what the interest cron actually applied. Discounting guarantees the series
  lands exactly on the headline — verified: the last point reproduces
  deployed 2,637 / owed 7,278 / margin −4,641 to the dollar.
- **Historical month-end prices are persisted** (`backfillHistoricalQuotes`)
  rather than fetched per render. One provider call covers a whole date range;
  rendering the chart then costs zero API calls, which matters against a 5
  req/min ceiling.
- **A month with no quote carries the last known price forward.** Valuing it at
  zero would draw a cliff that never happened.
- **The `InvestorBreakdown` data is not a pro-rata slice.** Each investor's
  positions come from their own contributions priced on their own dates, so it
  is what their money actually bought. Its `profitLoss` is the OWNER's number:
  the investor's return is fixed and never varies. Its "By person" panel under
  the chart was removed (2026-10-19): the chart's investor filter shows a
  person's margin, and their movements open in the Transactions tab; the data
  still feeds the Investors summary there.
- **Three tabs: Overview, Transactions, Methods.** Managed was folded away once
  its parts had better homes — the headline figures and the chart are the
  Overview for an owner, capital per method is on the method cards, and the
  allocation is in the method editor. What was left was a duplicate. The
  per-person breakdown moved under the chart it explains; the **Reprice
  contributions** action moved to the dev drawer, since the daily cron does it
  and on-demand only matters right after changing an allocation.
  `MarginView` and `MethodInvestorsView` were deleted with it.
- **Transactions lists two tables sharing ONE component.** The owner's own
  history and what other people did in the methods they run
  (`getInvestorTransactions`, which keeps pending and rejected rows so the
  owner sees what is waiting on them). `TransactionsTable` takes a normalised
  `TransactionRow[]` plus `showInvestor` — they were two components with
  different columns, which made the same fact look like two different things
  depending on whose row it was. They stay two *tables* though: mixing
  somebody else's movements into a personal log makes the running totals of
  both meaningless. The owner's own rows are excluded from the second table
  because they already appear in the first.
- **Transactions hide rejected rows, and the Status column shows only when
  needed.** A rejected row moved no money (the admin queue keeps it); a column
  reading "approved" on every line is noise, so it appears only when a row is
  pending or closed. The **Detailed view** toggle was removed (2026-10-19):
  the owner reads the default view, and the investors' detail now lives in
  their rows.
- **Each investor opens to their movements** (chevron on the name): the
  summary row expands into that person's `TransactionsTable`, rejected rows
  left out, so the movement count matches what opens. A name filter sits to
  the right of the Investors heading (case- and accent-insensitive: "maria"
  finds "María"). **Export CSV** stays enabled for an owner with no movements
  of their own, since the file carries the investors' rows.
- **Every transaction row shows the position it created** — units at that
  day's price (`Bought`), what they are worth now, and the P/L. A contribution
  is otherwise just an amount, and the whole point of the model is that the
  amount became specific units at a specific price. `Owed` sits beside it and
  is deliberately unrelated: the investor's return is fixed whatever the P/L
  does.
- **The table renders no border of its own.** It always sits inside a `Card`,
  and its old `rounded-lg border` drew a second box around the first.
- **`hideValues` must reach every amount, including inside charts.**
  `ManagedCapitalCard` was missing the prop, so its three headline figures,
  the split chart's axis and its tooltip stayed readable while the KPI grid
  masked — and since the owner's performance chart renders INSIDE that card,
  it read as the chart leaking. Locked by
  `components/portfolio/managed-capital.test.tsx`, which asserts no `$` survives
  in masked mode. Percentages deliberately stay visible: a share is not a
  balance.
- **CSV export**: `GET /api/portfolio/export`, gated by
  `getEffectiveContext` so an impersonating admin exports what they see;
  signed out it answers 401 JSON instead of throwing `Unauthorized` into a 500.
  Cells starting with `=`, `+`, `-` or `@` are prefixed with a quote — Excel
  and Sheets execute those as formulas.
- **The export carries what the app derives, not just the cash.** For someone
  who runs methods it includes their investors' rows and, per contribution,
  the asset, units, price on the day, worth now and P/L. Exporting only
  amounts while the app derives positions from them hands back a file that
  cannot answer the questions the screen answers.
- **Header, rows and totals all derive from one `COLUMNS` array.** They were
  three hand-written lists of matching length, and they drifted: dropping the
  Author column from two of them left the totals row one cell long, so every
  sum landed under the wrong heading. Deriving all three makes that
  unrepresentable.
- **A contribution split across assets emits one row per asset**, and only the
  first carries the cash figures — otherwise a 50/50 split would count its own
  amount twice in the totals.
- **A method has a public half and a private half, and the editor says so.**
  Clients see the name, risk and above all the **fixed monthly return** — that
  is the entire product from their side. Where the pooled money actually goes
  is internal: it drives the margin and they never see it.
  `MethodEditorDialog` fences the allocation off in its own labelled block
  rather than mixing both into one flat form, because an undifferentiated form
  is how a private figure ends up on a screen it should not be on.
- **Editing is gated on ownership, not on being an admin.** A method is
  somebody's product. The edit control only renders for methods in
  `ownedMethodIds`, and the internal allocation line renders under the same
  condition — locked by
  `components/portfolio/investment-methods-view.test.tsx`, which asserts a
  non-owner sees neither even when the data is present in props.
- **`author` is gone; credit comes from `owner_user_id` alone.** The free-text
  column sat beside the owner relation and could name someone who did not run
  the method — two answers to one question. Dropped in `0035`, along with the
  author grouping and the "Authors" KPI in the catalogue (with one owner it
  always read "1"). The methods grid is now flat, enabled first.
- **The Methods tab is the methods, and nothing else.** The four KPI cards
  (Methods / Open to new money / Avg ROI / Best ROI) and the risk-profile bar
  were summary furniture that pushed the actual answer below the fold. Each
  card now carries the figure that matters: **capital invested in that
  method**, plus investor count and what it is worth today under the promised
  return.
- **Capital is only supplied for methods the viewer runs.** A client browsing
  the catalogue has no business seeing other people's money, so the prop
  simply carries nothing for those cards — asserted in
  `investment-methods-view.test.tsx`.
- **An owner sees every method they run, disabled included.** Hiding half of
  somebody's own catalogue behind the dev toggle made the tab lie about what
  exists. Clients browsing still see only what they can pick — covered by
  `investment-methods-view.test.tsx`.
- **`monthlyRoi` is not a cosmetic field.** It is what
  `transactions.currentValue` compounds at, so changing it moves what the owner
  owes. The dialog says this next to the input.
- **Margin is the owner's private view.** Investors are sold a *fixed* return;
  the owner deploys the pooled capital elsewhere and keeps the difference.
  `margin = assets - liability`, where liability is the investors' compounded
  `currentValue` and assets is `quantity x latest price`. A **negative** margin
  matters most — the promise is outrunning the real return and the owner is
  covering it — so it is never clamped or hidden. Surfaced as a **Margin** tab
  that only exists for method owners.
- **The owner's own stake is capital, not liability** (`splitLiability` in
  [`lib/finance/margin.ts`](../../lib/finance/margin.ts)). You cannot owe
  yourself a fixed return; counting it as debt would understate the margin by
  exactly that stake. It is carried separately as `ownPosition`.
- **Positions are DERIVED, never typed in.** A method declares an allocation
  ("100% Cardano"); each approved contribution is split by that rule and priced
  at the asset's close **on the day it landed**, and the units fall out. The
  price is stored on `transaction_allocations` precisely so it stops being a
  question — the close on 2025-08-31 is a fixed fact.
- **Editing the allocation only moves future money.** Past contributions keep
  the units they bought. Re-deriving them would mean the owner's position
  silently rewrote itself every time they changed their mind.
- **Withdrawals sell units at that day's price**, they do not subtract cash
  from a unit count — hence the signed `quantity`.
- **Contributions are priced by the daily cron**, not only on demand: money
  approved between runs would otherwise be missing from the margin until
  somebody pressed a button. `Reprice` in the UI is the manual escape hatch.
- **Prices refresh daily** at 00:30 via `/api/cron/prices` — 30 minutes after
  `/api/cron/daily` so the two don't contend for pooled connections. Providers:
  **Massive** (ex-Polygon.io, rebranded early 2026 — crypto, indices, stocks,
  ETFs, forex; needs `MASSIVE_API_KEY`; free Basic tier is end-of-day at 5
  req/min) and keyless **CoinGecko** (crypto only). `source = "manual"` is the
  escape hatch for anything neither covers — the cron never touches those.
- **Everything is on Massive, deliberately.** CoinGecko returns live spot and
  Massive returns the previous close; mixing them would value some holdings at
  one instant and the rest at another, making the margin a blend of two
  different moments. The CoinGecko fetcher stays for coins Massive doesn't
  list, but nothing uses it today.
- **Licensed indices are 403 on the free tier** — verified: `I:SPX` is refused,
  `I:NDX` is not. The ETF tracking the same index is free, so the catalogue
  lists **SPY** (S&P 500) and **QQQ** (Nasdaq-100) rather than the indices.
- **The 5 req/min free tier shapes the fetch strategy.** All crypto comes back
  in ONE grouped daily-bar call; everything else is quoted per ticker via
  `/prev` (which resolves the last *trading* day itself, so weekends aren't a
  hole). Assets are ordered stalest-first, and anything past the per-run budget
  is reported in `skipped` rather than dropped silently. "Stalest" is by when
  the asset was last ASKED about (`price_assets.last_attempt_at`, migration
  0081), not last answered: a ticker the provider cannot price used to head
  every run for ever, and four or five of them took the whole budget.
- **Verification pass (2026-10-01), against a hand calculation of every figure.**
  Fixed: *Contributed* was summed from the priced allocations, so a book with
  nothing priced read "$0.00 100%" — it now comes from the transactions
  (`cashFlows`, net of withdrawals), and an unpriced book shows "—" for
  Allocations / Margin plus a "Nothing is priced yet" panel instead of a $0
  line under the owed one. An owner whose methods hold no money, and an
  investor with nothing approved, get an empty state instead of zero cards.
  Withdrawals now feed the margin series (`withdrawnLiability`: the money is
  owed until the month it left; the chart drew March–August ~$1,000 short) and
  the per-person breakdown (net contributed; the units a withdrawal sold leave
  the position). The investor summary's last column is **Margin** (worth −
  owed, as a share of owed — the Margin card's base), not a second "P/L".
- **Clients never see positions.** The page attaches allocations only to
  transactions in methods the viewer runs, `TransactionsTable showPositions`
  drops Bought / Worth now / P/L otherwise, and the CSV drops those columns for
  someone who runs no method. Before this a client saw the units and P/L their
  money bought — the owner's private half of the deal.
- **The performance chart never fabricates zeros.** `getPortfolioPerformanceData`
  (shared, in `chart-service.ts`) returns two $0 points without snapshots;
  `performanceSeries` treats an all-zero series as no history, falls back to
  the approved transactions, and always ends on today's `totalValue`. The
  headline change is `rangeGain` — deposits are not performance.
- **Closed buys count.** A buy drained by withdrawals is `closed`;
  `portfolioStatsOf`, `getPortfolioAssets` and `getMethodInvestors` used to
  drop it while still counting its withdrawals, which turned the cash taken
  out into profit.
- **CSV:** plain numbers are never quote-escaped (`'-500.00` is text a
  spreadsheet cannot sum); own and investor rows both sign withdrawals in
  Amount and Total; investor rows carry Amount and Fee; the totals line counts
  transactions, not split rows; "Owed now" is "Balance now".
- **Tables become lists in narrow containers.** Transactions, investor
  summary, per-person positions and the admin queue switch on CSS container
  queries (`@container` + `@3xl:`/`@2xl:`/`@xl:`), not the viewport — from
  `lg` the sidebar leaves far less than the viewport suggests. The KPI grids
  do the same (`@md:grid-cols-2 @4xl:grid-cols-4`); four cards at 1024 clipped
  every figure.
- **Price freshness (2026-10-19).** Owners only — an investor's value is a fixed
  return, prices never touch it. The label reports the **oldest** quote behind
  the book (the page is only as fresh as that) and the next run from the cron
  line in `vercel.json`; it turns warning-coloured once a run an hour or more
  past failed to replace a quote that could be newer (Hobby crons start
  anywhere inside their hour). **Refresh** goes through `refreshPrices`, scoped
  to the stale held assets. A Massive quote fetched earlier the same UTC day is
  already the newest close it has (the refresh path asks for yesterday's bar),
  so the button only spends requests when the run missed or before it ran —
  otherwise it answers "already the latest" with when newer ones can exist,
  without a provider call. A refresh that does call claims a **global**
  5-minute cooldown in `app_state.last_manual_price_refresh` (conditional
  upsert, like the interest month): the Massive key's 5 req/min are shared by
  every owner and the cron. It does not reprice contributions; that stays the
  cron's job (and the dev drawer's).
- Conventional Commits scope: `portfolio` (in [`commitlint.config.mjs`](../../commitlint.config.mjs) since 2026-10-19); use `finance` if the change is on shared math
- Daily cron at `/api/cron/daily` writes snapshots and applies monthly compound interest on the 1st.
- `createDailySnapshots` must use `inArray(...)` for the "latest snapshot per portfolio" lookup — a raw ``sql`... = ANY(${ids})` `` makes Drizzle emit `ANY(($1, $2))` (a row tuple), which Postgres rejects once there's more than one portfolio. That bug silently broke every daily portfolio snapshot from 2026-05-26 until the `inArray` fix.
- Transactions are created via `createTransactionAction` (server action). The previous `/api/transactions` route handler is gone; cron and webhook routes are the only remaining API routes.
- `PerformanceChart` and the projection charts in [Finance](./finance.md) are lazy-loaded with `next/dynamic({ ssr: false })` to keep recharts out of the initial portal bundle.
- `app/portal/finance/portfolio/loading.tsx` and `app/portal/admin/users/loading.tsx` stream skeletons for the heavy data fetches; `app/portal/finance/portfolio/error.tsx` is the module error boundary.
- The KPI grid renders `StatCard` from `components/ui/stat-card.tsx` (shared house primitive: `Eyebrow` label + `Mono` value + tone-colored sublabel). `lead` draws the one figure the grid is read against a step larger: the investor's *Balance*. In one column the other three are rows of a single card. An owner's two cards have no lead: their headline is the margin chart's, just below.
- The **Dev Tools drawer** (`components/dev-tools/`, mounted in `app/portal/layout.tsx`) is a portal-wide foundation: any page can call `useRegisterDevTool({ id, kind: "toggle" | "action" | "custom", ... })` and the helper shows up in the right-side `Sheet`. The floating wrench trigger only renders in `process.env.NODE_ENV === "development"` — registrations made by pages mounted in production are silently ignored. Context is split (`useDevToolsCommands` for stable register/unregister, `useDevToolsState` for the changing helpers/open) so consumer effects don't re-fire on every registration.
- **Pricing audit** (2026-11-20). Contribution backfill tracks priced rows per (transaction, asset), so a split buy whose second lookup failed is retried; it fetches each asset's history once across all owners within Massive's 5/minute budget, runs before the quote refresh in the prices cron within a share of two calls (a failed backfill never cancels the refresh), and reports non-Massive assets as "historical pricing unsupported". Providers use `upstreamSignal()` and each provider's quotes are saved as they arrive; a malformed CoinGecko body is an error result. Every prices run writes `last_price_run`. The daily snapshot looks for any `system_cron` row that day, not just the latest snapshot.
- **Overview cards and the Methods tab** (2026-12-02). The fourth card is *By method*: one bar split by what the account holds in each method, each method's share and the count of positions (`components/portfolio/method-distribution.ts`, removed 2026-12-06 with the card; shares only, so nothing to mask; past four methods the rest are one slice). *Cost basis* reads *Invested*, with what has been withdrawn. The Methods tab is drawn only for an account that owns a method (`ownsMethods`): an investor's methods are that card.
- **An investor sees what the last 30 days earned** (2026-12-06). `PortfolioKpiGrid` gained a *Last 30 days* card (the cards as they stand are in the next entry). The figure is `recentGain` (`performance-series.ts`): `rangeGain` over `pointsOfLastDays(…, RECENT_DAYS)`, the same window and maths as the chart's 1M range, worked out once on the server (`data.recentGain`). The owner's figures (`OwnerKpiGrid`, `MarginChart`) are unchanged.
- **The investor's overview says each thing once** (2026-12-06). `PortfolioKpiGrid` is *Balance* (what was put in and withdrawn beneath it; no sparkline, no second eye button), *Last 30 days*, *Earned in total*, *Next interest* — what the 1st will credit at today's balance (`components/portfolio/next-interest.ts`, the same rounding per buy as `compoundActiveBuys`, and dated by the UTC day because the run fires at 00:00 UTC; worked out on the server as `data.nextInterest`, an estimate because a deposit or withdrawal before the 1st changes it). The chart is *Balance over time* and no longer repeats the balance: its header reads the selected range's gain and the day it starts. *By method* left the cards; what is held is the Holdings tab.
- **Holdings are their own tab, apart from the movements** (2026-12-06). An investor's tabs are Overview / Holdings / Transactions. A transaction is an event (money went in or out); a holding is where things stand. `components/portfolio/holdings.ts` — `holdingsOf(transactions)` groups the settled buys by method into `Holding` (`kind`, value, share, put in, withdrawn, earned, monthly rate, next credit, and its `lots`, one per contribution; a withdrawal counts against the buy it was taken from). Nothing is stored: no table, no migration. `kind` is `"method"` only today — another kind of holding is another builder feeding the same `HoldingsView` (`components/portfolio/holdings-view.tsx`), not another page. The view is a table, one row per holding (a list below `@2xl`); *Details* opens a dialog with the contributions behind it — they are a holding's detail, not more holdings. The investor's `TransactionsTable` drops its per-buy Balance column (`showBalance={false}`); `method-distribution.ts` is gone, replaced by `holdings.ts`. An owner (`ownsMethods`) has no Holdings tab and keeps the table as it was.
