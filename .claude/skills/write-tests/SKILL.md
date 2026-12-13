---
name: write-tests
description: Write Vitest unit tests and Playwright specs the way Allstars Galaxy does - co-located files, the database mocked at the import boundary, jsdom opted into per file, one shared test account for e2e. Use when adding tests, when a change has no test that would catch its regression, or when a test fails for reasons that look like the setup.
---

# Writing tests

## Vitest (`pnpm test`, or `pnpm vitest run <file>`)

- The test sits beside its file: `thing-service.ts` → `thing-service.test.ts`.
- Node is the default environment. A component test starts with
  `// @vitest-environment jsdom` on its first line.
- `vitest.setup.ts` already stubs `server-only`, makes `unstable_cache` a
  pass-through and gives jsdom a `matchMedia` that matches nothing. Do not
  repeat them.
- No test reaches Supabase. Mock the database where it is imported, before
  importing the code under test:

```ts
const queue: unknown[][] = [];
const select = vi.fn(() => {
  const chain: Record<string, unknown> = {};
  for (const step of ["from", "innerJoin", "where"]) chain[step] = vi.fn(() => chain);
  chain.orderBy = vi.fn(() => Promise.resolve(queue.shift() ?? []));
  return chain;
});
vi.mock("@/db", () => ({ db: { select: () => select() } }));

import { getThings } from "./thing-service";
```

- A service that uses `db.transaction` gets a mock that calls its callback
  with a `tx` double, so the test can assert the writes went through `tx`.
- An action test mocks its gate (`@/lib/services/module-access-service` or
  `@/lib/services/impersonation`) and its service, then asserts: refused when
  the gate throws, refused on bad input before the service is called, and the
  service called with `ctx.effectiveUserId`.
- Outbound HTTP is `vi.stubGlobal("fetch", …)`. Never call a real provider:
  several have quotas of a few requests a minute or a month.
- Time: pass `today` / `now` in. Where the code reads the clock,
  `vi.useFakeTimers()` and `vi.setSystemTime(...)`.

### What to pin

The refusal, the boundary, the ownership filter and the failure path, in that
order of value. A test named for a behaviour ("refuses a disabled method") is
worth more than one named for a function. Break the code once to see the test
fail.

`db/wire.test.ts` is the model for a behaviour no mock can show: it runs the
real driver against a fake Postgres.

## Playwright (`pnpm test:e2e`)

- Needs `.env.test` and the dev server on `:3000`. It signs in as the one test
  account and writes to the real database, so it is run on request, not as a
  routine check.
- `workers: 1`: specs share that account.
- Clean up through the fixtures in `e2e/fixtures.ts` (`cleanTrips`,
  `cleanFinancePlans`, `cleanBoard`, …) in `beforeEach` / `afterAll`. A spec
  that creates a new kind of row adds its fixture there.

## Before finishing

`pnpm vitest run <files you touched>` and `pnpm tsc --noEmit`.
