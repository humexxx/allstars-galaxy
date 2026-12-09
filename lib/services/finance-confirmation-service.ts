import "server-only";

import { cache } from "react";

import { and, desc, eq, gte, inArray, isNull, lte } from "drizzle-orm";

import { db } from "@/db";
import {
  financePlanConfirmations,
  financePlanDebtConfirmations,
  financePlanDebts,
  financePlans,
} from "@/db/schema";

import {
  nextPeriodStart,
  periodRangeFor,
  periodStartFor,
} from "@/lib/finance/period";
import { isoDay, parseIsoDay } from "@/lib/finance/schedule";

import {
  confirmationsOf,
  confirmationWriteCount,
  debtKeyOf,
  historyOwner,
  noteConfirmationWrite,
} from "./finance-history";
import { ensureOwnedRow } from "./ownership";
import type { ConfirmationData } from "@/schemas/finance-confirmations";
import {
  createConfirmationSnapshot,
  getProjectedStateForMonth,
  getProjectedStateOnDay,
} from "./finance-snapshot-service";
import type {
  ConfirmationWithDebts,
  FinancePlanConfirmation,
  FinancePlanWithLines,
  TodayState,
} from "@/types/finance";

// ---------- helpers ----------

/** Effective anchor day: 0 (confirmations off) behaves like calendar months. */
function anchorOf(day: number): number {
  return day > 0 ? day : 1;
}

/** The calendar day a confirmation row describes (UTC midnight). */
function rowDay(row: { confirmationMonth: string }): Date {
  return parseIsoDay(row.confirmationMonth) ?? new Date(row.confirmationMonth);
}

async function ensurePlanOwnership(
  planId: string,
  userId: string
): Promise<{ confirmationDayOfMonth: number; isMain: boolean }> {
  const plan = await ensureOwnedRow({
    table: financePlans,
    idColumn: financePlans.id,
    id: planId,
    userId,
    entity: "Plan",
  });
  return { confirmationDayOfMonth: plan.confirmationDayOfMonth, isMain: plan.isMain };
}

// ---------- public API ----------

/**
 * The confirmation that sets every plan's baseline — the user's one
 * describing the LATEST day — plus its per-debt balances.
 *
 * `confirmationMonth` holds that day: the calendar day a user confirmed on,
 * or the period start an auto row records the opening of. Ordering by it is
 * ordering by the day the balances describe.
 *
 * Request-cached: every plan on a page calibrates from it.
 */
export function getLatestConfirmation(userId: string): Promise<ConfirmationWithDebts | null> {
  return latestConfirmationAt(userId, confirmationWriteCount());
}

const latestConfirmationAt = cache(async function latestConfirmationAt(
  userId: string,
  // Only a cache key: after a write in this request the read is a new one.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _writes: number
): Promise<ConfirmationWithDebts | null> {
  const owned = confirmationsOf(await historyOwner(userId));
  const newestFirst = [
    desc(financePlanConfirmations.confirmationMonth),
    desc(financePlanConfirmations.confirmedAt),
  ];

  // The debt rows name their confirmation by subquery, so both reads leave
  // together instead of the second waiting for the first's id.
  const [[latest], debtConfirmations] = await Promise.all([
    db
      .select()
      .from(financePlanConfirmations)
      .where(owned)
      .orderBy(...newestFirst)
      .limit(1),
    db
      .select()
      .from(financePlanDebtConfirmations)
      .where(
        inArray(
          financePlanDebtConfirmations.confirmationId,
          db
            .select({ id: financePlanConfirmations.id })
            .from(financePlanConfirmations)
            .where(owned)
            .orderBy(...newestFirst)
            .limit(1)
        )
      ),
  ]);

  return latest ? { ...latest, debtConfirmations } : null;
});

/**
 * The last day the user confirmed their balances themselves (YYYY-MM-DD) —
 * the newest figure that is real. Auto rows record a projection, so they
 * don't count. Net worth's change is measured from here.
 */
export async function getLastConfirmedDay(userId: string): Promise<string | null> {
  const [row] = await db
    .select({ day: financePlanConfirmations.confirmationMonth })
    .from(financePlanConfirmations)
    .where(and(confirmationsOf(await historyOwner(userId)), eq(financePlanConfirmations.source, "user")))
    .orderBy(desc(financePlanConfirmations.confirmationMonth))
    .limit(1);
  return row?.day ?? null;
}

/**
 * Whether the plan still needs a confirmation for the period containing
 * `today` (the reader's calendar day), and what the dialog should pre-fill.
 *
 * A confirmation counts for the period that CONTAINS its day, not by an exact
 * key match — so rows saved under an older anchor day keep counting after the
 * anchor changes, instead of the prompt re-firing beside them.
 */
export async function getConfirmationStatus(
  plan: FinancePlanWithLines,
  userId: string,
  today: Date = new Date()
): Promise<{
  isDue: boolean;
  monthAnchor: string;
  projectedState: TodayState | null;
  existingConfirmation: FinancePlanConfirmation | null;
}> {
  const period = periodRangeFor(today, anchorOf(plan.confirmationDayOfMonth));
  // Only the main plan is confirmed: the others are what-ifs on its past.
  if (plan.confirmationDayOfMonth === 0 || !plan.isMain) {
    return {
      isDue: false,
      monthAnchor: isoDay(period.start),
      projectedState: null,
      existingConfirmation: null,
    };
  }

  const [[existing = null], projectedState] = await Promise.all([
    // The period's newest: both ends are calendar days, as the column is.
    db
      .select()
      .from(financePlanConfirmations)
      .where(
        and(
          confirmationsOf(await historyOwner(userId)),
          gte(financePlanConfirmations.confirmationMonth, isoDay(period.start)),
          lte(financePlanConfirmations.confirmationMonth, isoDay(period.end))
        )
      )
      .orderBy(desc(financePlanConfirmations.confirmationMonth))
      .limit(1),
    // Pre-fill = the projected position ON today: that is what a confirmation
    // records, so saving the pre-fill unchanged doesn't move anything.
    getProjectedStateOnDay(plan, userId, today),
  ]);

  return {
    isDue: !existing,
    monthAnchor: isoDay(period.start),
    projectedState,
    existingConfirmation: existing,
  };
}

/**
 * Save (upsert) a confirmation of the balances ON `today` — the reader's
 * calendar day — and write a paired snapshot tagged `confirmation`.
 *
 * The row is keyed by that day, which is also the plan's new as-of day:
 * anything dated on/before it is in the confirmed balances, anything after
 * it is still to come. Confirming again the same day replaces the row.
 */
export async function saveConfirmation(
  userId: string,
  input: ConfirmationData,
  today: Date = new Date()
): Promise<FinancePlanConfirmation> {
  const { isMain } = await ensurePlanOwnership(input.planId, userId);
  if (!isMain) throw new Error("Only the main plan is confirmed");

  const day = isoDay(
    new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()))
  );
  // Debt ids are caller-supplied, so every one must be this plan's.
  const keyById = new Map<string, string>();
  if (input.debtBalances.length > 0) {
    const ids = [...new Set(input.debtBalances.map((d) => d.debtId))];
    const owned = await db
      .select({ id: financePlanDebts.id, debtKey: financePlanDebts.debtKey })
      .from(financePlanDebts)
      .where(and(eq(financePlanDebts.planId, input.planId), inArray(financePlanDebts.id, ids)));
    if (owned.length !== ids.length) throw new Error("Debt not found");
    for (const d of owned) keyById.set(d.id, debtKeyOf(d));
  }

  const conf = await db.transaction(async (tx) => {
    // A row older code wrote for this day, without an owner, becomes the user's.
    await tx
      .update(financePlanConfirmations)
      .set({ userId })
      .where(
        and(
          isNull(financePlanConfirmations.userId),
          eq(financePlanConfirmations.planId, input.planId),
          eq(financePlanConfirmations.confirmationMonth, day)
        )
      );
    const [row] = await tx
      .insert(financePlanConfirmations)
      .values({
        userId,
        planId: input.planId,
        confirmationMonth: day,
        confirmedSavings: input.confirmedSavings,
        confirmedInvestments: input.confirmedInvestments,
        notes: input.notes ?? null,
        source: "user",
      })
      .onConflictDoUpdate({
        target: [
          financePlanConfirmations.userId,
          financePlanConfirmations.confirmationMonth,
        ],
        set: {
          planId: input.planId,
          confirmedSavings: input.confirmedSavings,
          confirmedInvestments: input.confirmedInvestments,
          notes: input.notes ?? null,
          // A manual confirm over an auto-rolled row promotes it to "user".
          source: "user",
          confirmedAt: new Date(),
        },
      })
      .returning();

    // Replace any prior per-debt confirmations for this confirmation.
    await tx
      .delete(financePlanDebtConfirmations)
      .where(eq(financePlanDebtConfirmations.confirmationId, row.id));

    if (input.debtBalances.length > 0) {
      await tx.insert(financePlanDebtConfirmations).values(
        input.debtBalances.map((d) => ({
          confirmationId: row.id,
          debtId: d.debtId,
          debtKey: keyById.get(d.debtId) ?? d.debtId,
          confirmedBalance: d.confirmedBalance,
        }))
      );
    }

    return row;
  });
  noteConfirmationWrite();

  // Written outside the transaction, so a failure here does not roll the
  // confirmation back. Nothing heals a missing one (no cron writes plan
  // snapshots): the period shows no checkpoint until it is confirmed again.
  try {
    // Stamped now, held inside the reader's own day. The confirmation is
    // keyed to that day and the chart buckets the snapshot by its instant:
    // an evening west of Greenwich is already tomorrow in UTC, and on the
    // last evening of a period that put the checkpoint in the next one.
    // Two confirmations late the same evening share the clamped instant;
    // the history reads them newest-written first.
    const dayEnd = today.getTime() + 24 * 60 * 60 * 1000 - 1;
    await createConfirmationSnapshot(
      input.planId,
      userId,
      new Date(Math.min(Math.max(Date.now(), today.getTime()), dayEnd))
    );
  } catch (err) {
    console.error("createConfirmationSnapshot after saveConfirmation failed:", err);
  }

  return conf;
}

/**
 * The newest day the plan's balances are already known on: its start, its
 * latest confirmation, or `balances_as_of` (the creation day of a new plan,
 * re-dated by every restatement), whichever is LATEST. A period ending on or
 * before it is already in those balances — and since the calibrated plan
 * starts from that statement, an earlier period's "projected opening" is
 * just today's balances. A legacy row (no `balances_as_of`) states its
 * balances at the start, so its start is the day.
 */
function balancesKnownOn(
  plan: Pick<FinancePlanWithLines, "startMonth" | "balancesAsOf">,
  latest: { confirmationMonth: string } | null
): Date {
  const days = [new Date(plan.startMonth)];
  if (latest) days.push(rowDay(latest));
  const stated = parseIsoDay(plan.balancesAsOf ?? null);
  if (stated) days.push(stated);
  return new Date(Math.max(...days.map((d) => d.getTime())));
}

/**
 * Roll the baseline forward through any CLOSED period the user left
 * unconfirmed. Runs from the daily cron before snapshots.
 *
 *   - The CURRENT period is never auto-confirmed — the user is still prompted.
 *   - Every period strictly between the one holding the plan's newest
 *     statement of its balances (`balancesKnownOn`) and the current period
 *     is closed. Each one with no confirmation DATED INSIDE IT gets a
 *     `source: "auto"` row recording its projected OPENING, keyed by its
 *     period start, chaining the baseline forward one period at a time.
 *     Periods before that statement are never written: a plan created or
 *     restated mid-way used to get one for every period since its start, at
 *     today's balances, which the chart drew as real past.
 *
 * Periods are matched by containment, so rows saved under an older anchor day
 * still count and no duplicate is written beside them.
 * No-op when confirmations are off (`confirmationDayOfMonth === 0`).
 */
export async function autoConfirmSkippedPeriods(
  plan: FinancePlanWithLines,
  userId: string,
  today: Date = new Date()
): Promise<{ confirmationsCreated: number }> {
  const anchor = plan.confirmationDayOfMonth;
  if (anchor === 0 || !plan.isMain) return { confirmationsCreated: 0 };

  const currStart = periodStartFor(today, anchor);

  // Period starts (under the CURRENT anchor) that already hold a confirmation
  // of any source.
  const existing = await db
    .select({ month: financePlanConfirmations.confirmationMonth })
    .from(financePlanConfirmations)
    .where(confirmationsOf(await historyOwner(userId)));
  const confirmedPeriods = new Set(
    existing.map((r) => isoDay(periodStartFor(rowDay({ confirmationMonth: r.month }), anchor)))
  );

  const latest = await getLatestConfirmation(userId);
  const keyById = new Map(plan.debts.map((d) => [d.id, debtKeyOf(d)]));
  const baselineStart = periodStartFor(balancesKnownOn(plan, latest), anchor);

  let confirmationsCreated = 0;
  let cursor = nextPeriodStart(baselineStart, anchor);
  // Hard cap so a misconfigured/very-old plan can't spin forever.
  let guard = 0;
  while (cursor.getTime() < currStart.getTime() && guard < 600) {
    guard += 1;
    const monthKey = isoDay(cursor);
    if (!confirmedPeriods.has(monthKey)) {
      // Projected opening of this skipped period, calibrated from the latest
      // confirmation so far (which includes any auto rows we just wrote).
      const opening = await getProjectedStateForMonth(plan, userId, cursor);
      if (opening) {
        const inserted = await db.transaction(async (tx) => {
          const [row] = await tx
            .insert(financePlanConfirmations)
            .values({
              userId,
              planId: plan.id,
              confirmationMonth: monthKey,
              confirmedSavings: opening.savings.toFixed(2),
              confirmedInvestments: opening.investments.toFixed(2),
              notes: null,
              source: "auto",
            })
            // Any conflict: the user's row for the day, or one older code wrote.
            .onConflictDoNothing()
            .returning();

          // onConflictDoNothing returns nothing when the row already existed
          // (race with a concurrent run) — bail without writing debt rows.
          if (!row) return null;

          if (opening.debts.length > 0) {
            await tx.insert(financePlanDebtConfirmations).values(
              opening.debts.map((d) => ({
                confirmationId: row.id,
                debtId: d.debtId,
                debtKey: keyById.get(d.debtId) ?? d.debtId,
                confirmedBalance: Math.max(0, d.balance).toFixed(2),
              }))
            );
          }
          return row;
        });

        if (inserted) {
          noteConfirmationWrite();
          confirmedPeriods.add(monthKey);
          confirmationsCreated += 1;
          // Audit snapshot tagged `confirmation`, mirroring saveConfirmation.
          try {
            await createConfirmationSnapshot(plan.id, userId, cursor);
          } catch (err) {
            console.error("auto-confirm snapshot failed:", err);
          }
        }
      }
    }
    cursor = nextPeriodStart(cursor, anchor);
  }

  return { confirmationsCreated };
}
