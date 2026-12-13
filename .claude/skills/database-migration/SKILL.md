---
name: database-migration
description: Change the Allstars Galaxy database schema with Drizzle. Use when adding or altering a table, column, index, enum or foreign key in db/schema.ts, or when pnpm db:migrate refuses, hangs or skips a migration. The database is shared with production.
---

# Database migration

The one database serves production, which runs the code on `main`. A migration
is applied before its code is released, so it must leave the released code
working. The rules and their reasons are in `CLAUDE.md` → *Database Changes*,
*Running migrations* and *Security*; this is the order to do it in.

## 1. Is it safe to apply ahead of the release?

- Add only: a new table, a new nullable column, a new column with a default,
  a new index.
- Never drop or rename what `main` still reads. Do it in two releases: add and
  switch the code, release, then remove.
- A new `NOT NULL` column has a default.

If it is not safe this way, stop and say so before generating anything.

## 2. Edit `db/schema.ts`

- A new table ends in `.enableRLS()` (`db/schema.test.ts` fails otherwise) and
  has `createdAt` / `updatedAt`.
- Foreign keys state their `onDelete`.
- Index every foreign key a query filters or joins on.

## 3. Generate and read the SQL

```bash
pnpm db:generate
```

Read the new file in `migrations/`. If it rewrites a table (`ALTER COLUMN ...
TYPE`, a new foreign key on a large table), put this at its top:

```sql
SET statement_timeout = 0;
SET lock_timeout = '30s';
```

## 4. Ask, then apply

Applying writes to production's database: confirm with the owner first, every
time. Then:

- Stop the dev server if the migration changes a column type or adds a foreign
  key (its open queries hold the lock and the migration waits forever).
- `pnpm db:migrate`. It prints what it will apply and refuses when an entry is
  older than the database's newest (another branch migrated first): move that
  entry's `when` in `migrations/meta/_journal.json` past the newest and run it
  again.

## 5. Close

- `pnpm tsc --noEmit && pnpm vitest run db/`
- Add the table to its `docs/modules/<module>.md` → *DB tables*.
- Commit `db/schema.ts` and `migrations/` together, scope `db`.
