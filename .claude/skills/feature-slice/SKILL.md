---
name: feature-slice
description: Add a feature to Allstars Galaxy end to end, in the order and shape this codebase uses - types, Zod schema, service, server action, components, page with its loading skeleton, tests and module doc. Use when building a new feature, route, server action or service, or adding a module.
---

# Feature slice

Each layer has one owner document. Read the one for the layer you are in; do
not copy its content here or into the code.

| Step | Where | Read |
| --- | --- | --- |
| 1. Types | `types/<feature>.ts`, exported from `types/index.ts` | `CLAUDE.md` → *Types* |
| 2. Schema | `schemas/<feature>.ts` (`xSchema` + `XData`) | `CLAUDE.md` → *Schemas* |
| 3. Table | `db/schema.ts` | the `database-migration` skill |
| 4. Service | `lib/services/<feature>-service.ts` | `lib/services/AGENTS.md` |
| 5. Action | `app/actions/<feature>.ts` | `app/actions/AGENTS.md` |
| 6. UI | `components/<feature>/` | `docs/TYPOGRAPHY.md`, `docs/SPACING.md`, the `responsive-ui` skill |
| 7. Page | `app/portal/<feature>/page.tsx` + `loading.tsx` | `CLAUDE.md` → *New Feature* |
| 8. Tests | beside each file | the `write-tests` skill |
| 9. Doc | `docs/modules/<module>.md` | `docs/AGENTS.md` |

## The parts that go wrong

- **The gate is the first line.** A module's page opens with
  `requireModulePage(module)` and its actions with
  `requireModuleContext(module)`; anything else user-scoped with
  `requireEffectiveContext()`. Then every query takes `ctx.effectiveUserId`.
  Parsing input or calling a provider before the gate is a bug.
- **The action returns, it does not throw.** `safe(label, …)` and
  `Promise<ActionResult<X>>`, as in `app/actions/AGENTS.md`.
- **The service owns the query and the ownership filter.** More than one write
  is one `db.transaction`, using `tx` for every statement inside it.
- **"Today" is the reader's.** `getRequestToday()` on the server; a client
  component that formats an instant passes `useReaderTimeZone()`.
- **A page without its own `loading.tsx` shows no skeleton.** Shape it like
  the page.
- **A new module** also needs its entry in the module-access list, a
  `docs/modules/<module>.md` from `_TEMPLATE.md`, and its commit scope in
  `commitlint.config.mjs`.

## Done when

`pnpm check` and `pnpm build` pass, the page was opened in a browser at phone
and desktop width, and the module doc has one new line per thing added.
