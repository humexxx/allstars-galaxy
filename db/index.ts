import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { env } from "@/lib/env";

import * as schema from "./schema";

// No `server-only` marker here on purpose: `db/seed.ts` and other tsx scripts
// import this module outside Next, where the marker package does not resolve.
// The services that wrap it carry the marker, which is where a client import
// would come from anyway.

// Only unset under SKIP_ENV_VALIDATION (a build that never queries). postgres-js
// parses the URL when the client is constructed, so it needs a well-formed one
// even then; a real request without DATABASE_URL still fails on first query.
const connectionString =
  env.DATABASE_URL ?? "postgresql://unset:unset@localhost:5432/postgres";
const url = connectionString.includes("?")
  ? `${connectionString}&sslmode=require`
  : `${connectionString}?sslmode=require`;

if (process.env.NODE_ENV === "development") {
  console.log("🔌 Connecting to DB at:", url.replace(/:[^:@]+@/, ":****@"));
}

// `prepare: false` — prepared statements aren't supported in "Transaction" pool
// mode. The timeouts recycle connections so a stale/half-open pooled connection
// (a Supabase pooler/network blip on a long-idle conn) doesn't make the next
// query hang until the server statement_timeout (~8s) fires — the symptom being
// a trivial query like the portal's user-role lookup "canceling statement due to
// statement timeout".
//
// `max_pipeline: 0` — one query per connection at a time. postgres-js otherwise
// writes the next query onto a connection whose current one has not answered
// yet, and Supabase's transaction pooler does not survive that: the answers of
// the queued queries never arrive. A page that fires more queries at once than
// the pool has connections then waits forever on a few of them, and each
// one takes its connection out of the pool for good. Measured: 9 of 30 lost in
// one burst with the default, 0 of 360 with this.
//
// It needs patches/postgres@3.4.9.patch: unpatched, the driver reserves a
// transaction's connection only on the far side of that pipeline check, so
// with pipelining off every `db.transaction` threw after `begin` had gone out
// and handed the connection back mid-transaction. `db/wire.test.ts` fails
// without the patch; a driver upgrade has to carry it or drop this option.
//
// `fetch_types: false` — the driver otherwise reads pg_type on every new
// connection before the query that opened it, a round trip each. All it buys
// is array parsing, which drizzle's array columns do themselves; an array out
// of a raw `sql` expression arrives as Postgres' text, "{a,b}".
export const client = postgres(url, {
  prepare: false,
  fetch_types: false,
  // Read by the driver, missing from its typings.
  ...({ max_pipeline: 0 } as object),
  // The dashboard asks about 25 things at once. With the driver's default of
  // 10 connections the rest queued behind the first ten, a whole round trip
  // later, however flat the page's reads were.
  max: 20,
  idle_timeout: 20, // drop a connection after 20s idle (recycles stale ones)
  max_lifetime: 60 * 30, // hard-recycle any connection after 30 min
  connect_timeout: 10, // fail fast on connect instead of hanging
});
export const db = drizzle(client, { schema });

/** The handle inside `db.transaction`, which is the same shape as `db`. */
export type DbTx = Parameters<Parameters<typeof db.transaction>[0]>[0];
