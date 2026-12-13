import "server-only";

import { eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { appState } from "@/db/schema";

/**
 * Record a job's last run (and its error, if it failed) under `key`.
 *
 * An upsert: the old find-then-insert raced a second run into a primary-key
 * violation.
 */
export async function setAppState(
  key: string,
  value: string,
  error: string | null = null
): Promise<void> {
  const updatedAt = new Date();
  await db
    .insert(appState)
    .values({ key, value, error, updatedAt })
    .onConflictDoUpdate({ target: appState.key, set: { value, error, updatedAt } });
}

/** The value stored under `key`, or null when nothing has been recorded. */
export async function getAppStateValue(key: string): Promise<string | null> {
  const row = await db.query.appState.findFirst({
    where: eq(appState.key, key),
    columns: { value: true },
  });
  return row?.value ?? null;
}

/**
 * Take `key` for the UTC day of `now`; false when the day is already taken.
 *
 * A conditional upsert, so two runs at once cannot both get through: the
 * second waits on the first's row lock, then fails the condition.
 */
export async function claimAppStateDay(key: string, now: Date): Promise<boolean> {
  const value = now.toISOString();
  const day = value.slice(0, 10);
  const claimed = await db
    .insert(appState)
    .values({ key, value, error: null, updatedAt: now })
    .onConflictDoUpdate({
      target: appState.key,
      set: { value, updatedAt: now },
      setWhere: sql`${appState.value} IS NULL OR left(${appState.value}, 10) <> ${day}`,
    })
    .returning({ key: appState.key });
  return claimed.length > 0;
}

/**
 * Take `key` unless it was taken less than `cooldownMs` ago; false while it
 * cools down. The same conditional upsert as `claimAppStateDay`, so two
 * clicks at once cannot both get through.
 */
export async function claimAppStateCooldown(key: string, now: Date, cooldownMs: number): Promise<boolean> {
  const cutoff = new Date(now.getTime() - cooldownMs).toISOString();
  const claimed = await db
    .insert(appState)
    .values({ key, value: now.toISOString(), error: null, updatedAt: now })
    .onConflictDoUpdate({
      target: appState.key,
      set: { value: now.toISOString(), updatedAt: now },
      setWhere: sql`${appState.updatedAt} IS NULL OR ${appState.updatedAt} < ${cutoff}::timestamptz`,
    })
    .returning({ key: appState.key });
  return claimed.length > 0;
}

const refusedSignupKey = (userId: string): string => `refused_signup:${userId}`;

/**
 * An account the OAuth callback turned away while signups were closed. Its
 * auth row outlives the refusal (only Supabase can remove it), so the callback
 * asks here on every later sign-in for as long as signups stay closed. Signing in
 * while they are open forgets it (`forgetRefusedSignup`).
 */
export async function rememberRefusedSignup(userId: string): Promise<void> {
  await setAppState(refusedSignupKey(userId), new Date().toISOString());
}

/** Signups opened again: whoever was turned away is welcome, for good. */
export async function forgetRefusedSignup(userId: string): Promise<void> {
  await db.delete(appState).where(eq(appState.key, refusedSignupKey(userId)));
}

export async function wasRefusedSignup(userId: string): Promise<boolean> {
  return (await getAppStateValue(refusedSignupKey(userId))) !== null;
}
