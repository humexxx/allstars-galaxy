---
name: pre-merge
description: The checks and independent review a branch gets right before its pull request is merged in Allstars Galaxy. Use when a pull request is about to merge, or when asked to review the branch, run the review pipeline or get a change ready to ship. Not for every commit.
---

# Pre-merge

Run once, when the pull request is about to merge. Per commit, `pnpm check` and
a look in the browser are enough.

## 1. The machine checks

```bash
pnpm check
pnpm build
```

`pnpm check` is `tsc`, ESLint and Vitest. The build is the only thing that
catches a server/client boundary mistake or a secret read at import time.

## 2. Independent review

Split the diff (`git diff origin/develop...HEAD --stat`) by area and start the
reviewers in one message so they run together:

- **`code-reviewer`**, one per area of real size (data and finance; providers,
  cron and API routes; auth, proxy and portal). Give each its paths and the
  diff range.
- **`ui-reviewer`** when `components/` or a page under `app/` changed.
- **`test-writer`** when new behaviour has no test, with the files and the
  behaviour to pin.

Give them the code, not your summary of it, and not what you expect them to
find. A reviewer told the conclusion returns it confirmed.

## 3. Act on what comes back

A finding is a claim. Reproduce or read each `important` one before changing
anything; fix what holds, in the same branch; say which ones you left and why.
Then run step 1 again.

## 4. What only a person or a browser can see

- Open every touched screen at 375px and at desktop width, light and dark.
- A new raw SQL statement: plan it with `EXPLAIN` (never `ANALYZE`) against
  the real schema.
- A change to `db/index.ts` or the driver: `pnpm vitest run db/`.

## Done when

Checks green, every `important` finding fixed or answered, CI green on the
pull request. Then the `release` skill, if the owner asked for a deploy.
