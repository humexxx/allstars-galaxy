import "server-only";

import { cache } from "react";

import { and, eq, isNull, lt, or } from "drizzle-orm";

import { db } from "@/db";
import { financePlanSheets, financePlans, googleConnections, type PlanSheetProposal } from "@/db/schema";
import { assistantClient } from "@/lib/ai/assistant/converse";
import { featureEffort, featureModel } from "@/lib/ai/models";
import { Refusal } from "@/lib/errors/refusal";
import {
  accessTokenScopes,
  GoogleAccessLostError,
  GoogleAuthError,
  googleAccessToken,
  googlePickerConfig,
  openToken,
  PICKED_FILES_SCOPE,
  revokeGoogleToken,
  sealToken,
} from "@/lib/google/oauth";
import {
  parseSpreadsheetId,
  readSpreadsheet,
  SheetReadError,
  spreadsheetHash,
  spreadsheetText,
  spreadsheetUrl,
} from "@/lib/google/sheets";
import { mergeAnswers } from "@/lib/plans/sheet/answers";
import { findSheetDifferences, planDatedAmounts } from "@/lib/plans/sheet/compare";
import type { PlanChangeInput } from "@/schemas/plans-assistant";
import type { PlanChangeLine } from "@/types/plans-assistant";
import type {
  PlanSheetAnswer,
  PlanSheetCheck,
  PlanSheetReview,
  PlanSheetSetup,
  PlanSheetStage,
  PlanSheetState,
} from "@/types/plan-sheet";

import { getAiSettings, recordAiUsage } from "./ai-service";
import type { PlanOperationContext } from "./finance-plan-operations";
import { applyPlanChanges, getAssistantPlan, PlanChangeError } from "./plans-assistant-service";

/** A page load reads the sheet again only after this long. */
const AUTO_CHECK_EVERY_MS = 10 * 60 * 1000;
/** A check that has held its claim this long died without letting go. */
const CHECK_CLAIM_MS = 3 * 60 * 1000;
const MAX_DECLINED = 40;

type SheetRow = typeof financePlanSheets.$inferSelect;

// ---------- the linked Google account ----------

export async function saveGoogleConnection(
  userId: string,
  link: { refreshToken: string; email: string | null }
): Promise<void> {
  const values = { email: link.email, refreshToken: sealToken(link.refreshToken), updatedAt: new Date() };
  await db
    .insert(googleConnections)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: googleConnections.userId, set: values });
}

/** Unlinks Google. Attached sheets stay attached and say so on their next check. */
export async function removeGoogleConnection(userId: string): Promise<void> {
  const [row] = await db.delete(googleConnections).where(eq(googleConnections.userId, userId)).returning();
  if (!row) return;
  try {
    await revokeGoogleToken(openToken(row.refreshToken));
  } catch {
    // A token that no longer opens has nothing left to revoke.
  }
}

/**
 * How far ahead a calendar in a sheet is compared. Further out the figures are
 * guesses the user will rewrite, and every extra year is more for the model
 * to reconcile; what lies beyond is picked up as it comes nearer.
 */
const SHEET_MONTHS_AHEAD = 24;

/**
 * A link Google no longer honours is removed, so the card stops calling the
 * account connected and offers to connect it again.
 */
async function accessTokenFor(userId: string): Promise<string> {
  const [row] = await db.select().from(googleConnections).where(eq(googleConnections.userId, userId));
  if (!row) throw new GoogleAccessLostError("Connect your Google account to read this spreadsheet.");
  try {
    return await googleAccessToken(openToken(row.refreshToken));
  } catch (err) {
    if (err instanceof GoogleAccessLostError) {
      await db.delete(googleConnections).where(eq(googleConnections.id, row.id));
    }
    throw err;
  }
}

/**
 * A short-lived token for Google's picker in the user's browser. It can reach
 * only files picked with the app. A link granted before the picker existed
 * carries the wrong scope and cannot pick: it is dropped, to be made again.
 */
export async function pickerAccessToken(userId: string): Promise<string> {
  const token = await accessTokenFor(userId);
  if (!(await accessTokenScopes(token)).includes(PICKED_FILES_SCOPE)) {
    await db.delete(googleConnections).where(eq(googleConnections.userId, userId));
    throw new GoogleAccessLostError("Connect your Google account again to choose a spreadsheet.");
  }
  return token;
}

async function isConnected(userId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: googleConnections.id })
    .from(googleConnections)
    .where(eq(googleConnections.userId, userId));
  return row !== undefined;
}

// ---------- reads ----------

function stateOf(row: SheetRow, planName: string, connected: boolean): PlanSheetState {
  return {
    planId: row.planId,
    planName,
    spreadsheetId: row.spreadsheetId,
    title: row.title,
    url: spreadsheetUrl(row.spreadsheetId),
    lastCheckedAt: row.lastCheckedAt?.toISOString() ?? null,
    pendingCount: row.pendingProposal?.changes.length ?? 0,
    lastError: row.lastError,
    needsGoogle: !connected,
  };
}

async function sheetOf(userId: string, planId: string): Promise<{ row: SheetRow; planName: string } | null> {
  const [found] = await db
    .select({ row: financePlanSheets, planName: financePlans.name })
    .from(financePlanSheets)
    .innerJoin(financePlans, eq(financePlans.id, financePlanSheets.planId))
    .where(and(eq(financePlanSheets.planId, planId), eq(financePlanSheets.userId, userId)));
  return found ?? null;
}

/** Every sheet the user attached: what a page asks before it checks any. */
export const listPlanSheets = cache(async function listPlanSheets(userId: string): Promise<PlanSheetState[]> {
  const rows = await db
    .select({ row: financePlanSheets, planName: financePlans.name })
    .from(financePlanSheets)
    .innerJoin(financePlans, eq(financePlans.id, financePlanSheets.planId))
    .where(eq(financePlanSheets.userId, userId));
  if (rows.length === 0) return [];
  const connected = await isConnected(userId);
  return rows.map(({ row, planName }) => stateOf(row, planName, connected));
});

export async function getPlanSheetSetup(userId: string, planId: string): Promise<PlanSheetSetup> {
  const [[connection], sheet] = await Promise.all([
    db
      .select({ email: googleConnections.email })
      .from(googleConnections)
      .where(eq(googleConnections.userId, userId)),
    sheetOf(userId, planId),
  ]);
  return {
    connected: connection !== undefined,
    googleEmail: connection?.email ?? null,
    sheet: sheet ? stateOf(sheet.row, sheet.planName, connection !== undefined) : null,
    picker: googlePickerConfig() !== null,
  };
}

export async function getPlanSheetReview(userId: string, planId: string): Promise<PlanSheetReview | null> {
  const sheet = await sheetOf(userId, planId);
  const proposal = sheet?.row.pendingProposal;
  if (!sheet || !proposal || proposal.changes.length === 0) return null;
  return {
    planId,
    planName: sheet.planName,
    sheetTitle: sheet.row.title,
    summary: proposal.summary,
    lines: proposal.lines,
  };
}

// ---------- attach / detach ----------

/** Attaches a spreadsheet to a plan, once the linked account has proved it can read it. */
export async function attachPlanSheet(userId: string, planId: string, link: string): Promise<PlanSheetState> {
  const spreadsheetId = parseSpreadsheetId(link);
  if (!spreadsheetId) throw new Refusal("Paste the link of a Google Sheets spreadsheet");
  const [plan] = await db
    .select({ id: financePlans.id, name: financePlans.name })
    .from(financePlans)
    .where(and(eq(financePlans.id, planId), eq(financePlans.userId, userId)));
  if (!plan) throw new Refusal("Plan not found");

  let title: string;
  try {
    title = (await readSpreadsheet(await accessTokenFor(userId), spreadsheetId)).title;
  } catch (err) {
    if (err instanceof GoogleAuthError || err instanceof SheetReadError) throw new Refusal(err.message);
    throw err;
  }

  const values = {
    spreadsheetId,
    title,
    reviewedHash: null,
    pendingHash: null,
    pendingProposal: null,
    declined: [],
    answers: [],
    lastCheckedAt: null,
    checkingAt: null,
    lastError: null,
    updatedAt: new Date(),
  };
  const [row] = await db
    .insert(financePlanSheets)
    .values({ planId, userId, ...values })
    .onConflictDoUpdate({ target: financePlanSheets.planId, set: values })
    .returning();
  return stateOf(row, plan.name, true);
}

export async function detachPlanSheet(userId: string, planId: string): Promise<void> {
  await db
    .delete(financePlanSheets)
    .where(and(eq(financePlanSheets.planId, planId), eq(financePlanSheets.userId, userId)));
}

// ---------- the check ----------

/** The check was stopped by its `signal`; nothing was stored. */
export class CheckCancelled extends Error {}

/**
 * Reads the plan's sheet and, when its content is not the one the user last
 * settled, has the model compare it with the plan. What it finds waits in
 * `pending_proposal` for the review dialog; nothing in the plan changes here.
 *
 * A page load (`manual` false) is throttled and trusts a sheet that has not
 * changed. The plan's own button always reads the sheet and compares again,
 * declined differences included.
 *
 * `spendUserId` is the account the model call is booked to. `onStage` hears
 * each step as it starts, for the wizard that shows a check in progress, and
 * `signal` stops it: the read, the model call, and anything it would store.
 */
export async function checkPlanSheet(
  c: PlanOperationContext,
  planId: string,
  {
    manual,
    spendUserId,
    answers = [],
    onStage,
    signal,
  }: {
    manual: boolean;
    spendUserId: string;
    /** What the user answered to the last check's questions: kept, and the sheet compared again with them. */
    answers?: readonly PlanSheetAnswer[];
    onStage?: (stage: PlanSheetStage) => void;
    signal?: AbortSignal;
  }
): Promise<PlanSheetCheck> {
  const sheet = await sheetOf(c.userId, planId);
  if (!sheet) throw new Refusal("This plan has no spreadsheet attached");
  const { row, planName } = sheet;
  const settled = (r: SheetRow): PlanSheetCheck => ({
    status: (r.pendingProposal?.changes.length ?? 0) > 0 ? "pending" : "up-to-date",
    sheet: stateOf(r, planName, true),
  });

  // Nothing to read with: say so without stamping an error over the last check.
  if (!(await isConnected(c.userId))) {
    return {
      status: "error",
      sheet: stateOf(row, planName, false),
      message: "Connect your Google account to read this spreadsheet.",
    };
  }

  if (!manual && row.lastCheckedAt && Date.now() - row.lastCheckedAt.getTime() < AUTO_CHECK_EVERY_MS) {
    return settled(row);
  }

  const now = new Date();
  const [claimed] = await db
    .update(financePlanSheets)
    .set({ checkingAt: now })
    .where(
      and(
        eq(financePlanSheets.id, row.id),
        or(
          isNull(financePlanSheets.checkingAt),
          lt(financePlanSheets.checkingAt, new Date(now.getTime() - CHECK_CLAIM_MS))
        )
      )
    )
    .returning();
  if (!claimed) return { status: "busy", sheet: stateOf(row, planName, true) };

  const save = async (set: Partial<SheetRow>): Promise<SheetRow> => {
    const [saved] = await db
      .update(financePlanSheets)
      .set({ ...set, checkingAt: null, lastCheckedAt: now, updatedAt: now })
      .where(eq(financePlanSheets.id, row.id))
      .returning();
    return saved;
  };

  try {
    onStage?.({ stage: "reading" });
    const spreadsheet = await readSpreadsheet(await accessTokenFor(c.userId), row.spreadsheetId, signal);
    signal?.throwIfAborted();
    const hash = spreadsheetHash(spreadsheet);

    // The same content already compared: the proposal stands. Somebody
    // pressing Check now, or answering its questions, asked for a fresh one.
    if (!manual && hash === row.pendingHash && (row.pendingProposal?.changes.length ?? 0) > 0) {
      return settled(await save({ title: spreadsheet.title, lastError: null }));
    }
    if (!manual && hash === row.reviewedHash) {
      return settled(
        await save({ title: spreadsheet.title, pendingHash: null, pendingProposal: null, lastError: null })
      );
    }

    const plan = await getAssistantPlan(c, planId);
    // Kept before the comparison: an answer is the user's, whatever the check then does.
    const known = mergeAnswers(row.answers, answers);
    if (known !== row.answers) {
      await db.update(financePlanSheets).set({ answers: known }).where(eq(financePlanSheets.id, row.id));
    }

    const { text, truncated } = spreadsheetText(spreadsheet, {
      today: c.today.toISOString().slice(0, 10),
      dated: planDatedAmounts(plan),
      monthsAhead: SHEET_MONTHS_AHEAD,
    });
    onStage?.({
      stage: "comparing",
      tabs: spreadsheet.tabs.length,
      rows: spreadsheet.tabs.reduce((sum, tab) => sum + tab.rows.filter((r) => r.some((cell) => cell.trim())).length, 0),
    });
    const ai = await getAiSettings();
    const found = await findSheetDifferences({
      client: assistantClient(),
      model: featureModel(ai, "plan-sheet"),
      effort: featureEffort(ai, "plan-sheet"),
      context: c,
      planId,
      plan,
      sheetTitle: spreadsheet.title,
      sheetText: text,
      truncated,
      declined: manual ? [] : row.declined,
      answers: known,
      record: (usage, answeredBy) =>
        recordAiUsage({ userId: spendUserId, feature: "plan-sheet", model: answeredBy, usage }),
      signal,
    });
    signal?.throwIfAborted();

    // Asked only of somebody watching, and once: a check that carries answers
    // is the reply to the questions, not a reason for more.
    const asked = (check: PlanSheetCheck): PlanSheetCheck =>
      manual && answers.length === 0 && found.questions.length > 0 && check.status !== "error" && check.status !== "busy"
        ? { ...check, questions: found.questions }
        : check;

    if (found.changes.length === 0) {
      return asked(
        settled(
          await save({
            title: spreadsheet.title,
            reviewedHash: hash,
            pendingHash: null,
            pendingProposal: null,
            lastError: null,
          })
        )
      );
    }
    const proposal: PlanSheetProposal = { summary: found.summary, changes: found.changes, lines: found.lines };
    return asked(
      settled(
        await save({ title: spreadsheet.title, pendingHash: hash, pendingProposal: proposal, lastError: null })
      )
    );
  } catch (err) {
    if (signal?.aborted) {
      // Cancelled by the user: let go of the claim and leave the sheet exactly
      // as it stood, with no check stamped and no error to explain.
      await db.update(financePlanSheets).set({ checkingAt: null }).where(eq(financePlanSheets.id, row.id));
      throw new CheckCancelled();
    }
    const message =
      err instanceof GoogleAuthError || err instanceof SheetReadError
        ? err.message
        : "The spreadsheet could not be checked. Try again.";
    if (!(err instanceof GoogleAuthError || err instanceof SheetReadError)) {
      console.error("[plan-sheet] check failed:", err);
    }
    const lost = err instanceof GoogleAccessLostError;
    const saved = await save({ lastError: lost ? null : message });
    return { status: "error", sheet: stateOf(saved, planName, !lost), message };
  }
}

// ---------- settling a review ----------

function inWords(line: PlanChangeLine): string {
  const what = `${line.action} ${line.subject} "${line.title}"`;
  return line.details.length > 0 ? `${what}: ${line.details.join("; ")}` : what;
}

/**
 * Settles the differences waiting on a plan: the accepted ones are written
 * through the plan operations, exactly as the assistant's Apply does, and the
 * rest are remembered as declined. Either way this content is now reviewed,
 * and the sheet is not raised again until it changes.
 */
export async function resolvePlanSheet(
  c: PlanOperationContext,
  planId: string,
  accept: readonly number[]
): Promise<{ applied: PlanChangeLine[]; declined: number }> {
  const sheet = await sheetOf(c.userId, planId);
  const proposal = sheet?.row.pendingProposal;
  if (!sheet || !proposal || proposal.changes.length === 0) {
    throw new Refusal("There is nothing to review for this plan");
  }
  const chosen = new Set(accept.filter((i) => Number.isInteger(i) && i >= 0 && i < proposal.changes.length));
  const accepted = proposal.changes.filter((_, i) => chosen.has(i)) as PlanChangeInput[];
  const turnedDown = proposal.lines.filter((_, i) => !chosen.has(i)).map(inWords);

  let applied: PlanChangeLine[] = [];
  if (accepted.length > 0) {
    try {
      applied = (await applyPlanChanges(c, { summary: proposal.summary, changes: accepted })).lines;
    } catch (err) {
      if (!(err instanceof PlanChangeError)) throw err;
      // The plan moved since the check, or a write stopped part-way: this
      // proposal no longer describes it. The next check compares afresh.
      await db
        .update(financePlanSheets)
        .set({ pendingHash: null, pendingProposal: null, reviewedHash: null, lastCheckedAt: null, updatedAt: new Date() })
        .where(eq(financePlanSheets.id, sheet.row.id));
      throw new Refusal(`${err.message} Check the spreadsheet again.`);
    }
  }

  await db
    .update(financePlanSheets)
    .set({
      reviewedHash: sheet.row.pendingHash,
      pendingHash: null,
      pendingProposal: null,
      declined: [...turnedDown, ...sheet.row.declined].slice(0, MAX_DECLINED),
      updatedAt: new Date(),
    })
    .where(eq(financePlanSheets.id, sheet.row.id));
  return { applied, declined: turnedDown.length };
}
