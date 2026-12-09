import "server-only";

import { and, eq, isNull, or, sql, type SQL } from "drizzle-orm";

import { financePlanConfirmations, financePlanSnapshots, financePlans } from "@/db/schema";

/**
 * The user's one timeline: every snapshot and confirmation is the USER's, not
 * a plan's. Only the main plan writes them; every plan reads them as its
 * past and calibrates from the latest confirmation, so the past is drawn
 * once and each plan only differs from today on.
 *
 * Code older than this wrote rows for every plan and without `user_id`. Those
 * count only when the plan that wrote them is the current main plan, so a
 * what-if plan's own records never reach the timeline.
 *
 * `mainPlanId` left out means "whichever plan is main": the statement finds
 * it itself, so a read does not wait on a lookup of the main plan first.
 */
export type HistoryOwner = { userId: string; mainPlanId?: string | null };

export async function historyOwner(userId: string): Promise<HistoryOwner> {
  return { userId };
}

type Owned = typeof financePlanSnapshots | typeof financePlanConfirmations;

function writtenByMain(table: Owned, owner: HistoryOwner): SQL | undefined {
  if (owner.mainPlanId === null) return undefined;
  if (owner.mainPlanId) return eq(table.planId, owner.mainPlanId);
  return sql`${table.planId} in (select ${financePlans.id} from ${financePlans} where ${financePlans.userId} = ${owner.userId} and ${financePlans.isMain})`;
}

function ownedBy(table: Owned, owner: HistoryOwner): SQL {
  const main = writtenByMain(table, owner);
  const legacy = main ? and(isNull(table.userId), main) : undefined;
  return (legacy ? or(eq(table.userId, owner.userId), legacy) : eq(table.userId, owner.userId)) as SQL;
}

/** The user's snapshots. */
export const snapshotsOf = (owner: HistoryOwner): SQL => ownedBy(financePlanSnapshots, owner);

/** The user's confirmations. */
export const confirmationsOf = (owner: HistoryOwner): SQL => ownedBy(financePlanConfirmations, owner);

let confirmationWrites = 0;

/**
 * How many times this process changed what a user's latest confirmation is.
 * Request-cached reads take it as a key, so a read after a write in the same
 * request (restate, then snapshot) is never the answer from before it.
 */
export function confirmationWriteCount(): number {
  return confirmationWrites;
}

/** Call once a write to confirmations has committed. */
export function noteConfirmationWrite(): void {
  confirmationWrites += 1;
}

/**
 * The debt a line stands for across plans: a copy carries its source's key,
 * and a line with none is its own (every debt from before copies had keys).
 */
export function debtKeyOf(debt: { id: string; debtKey?: string | null }): string {
  return debt.debtKey ?? debt.id;
}

/** The key a recorded balance names: its own, or the debt it was read from. */
export function recordedDebtKey(row: { debtId: string | null; debtKey: string | null }): string | null {
  return row.debtKey ?? row.debtId;
}
