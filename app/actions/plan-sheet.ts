"use server";

import { revalidatePath } from "next/cache";

import { safe, type ActionResult } from "@/lib/actions/safe";
import { Refusal } from "@/lib/errors/refusal";
import { planOperationContext } from "@/lib/services/finance-plan-operations";
import { logImpersonatedMutation, type EffectiveContext } from "@/lib/services/impersonation";
import { requireModuleContext } from "@/lib/services/module-access-service";
import {
  attachPlanSheet,
  detachPlanSheet,
  getPlanSheetReview,
  removeGoogleConnection,
  resolvePlanSheet,
} from "@/lib/services/plan-sheet-service";
import { idSchema } from "@/schemas/common";
import {
  attachPlanSheetSchema,
  resolvePlanSheetSchema,
  type AttachPlanSheetData,
  type ResolvePlanSheetData,
} from "@/schemas/plan-sheet";
import type { PlanSheetReview, PlanSheetState } from "@/types/plan-sheet";

function revalidatePlans(): void {
  revalidatePath("/portal/finance/plans", "layout");
  revalidatePath("/portal");
}

/** A Google account and its sheets are their owner's to link, not an admin's on their behalf. */
function ownAccountOnly(ctx: EffectiveContext): void {
  if (ctx.isImpersonating) throw new Refusal("Only the account's owner can link a spreadsheet");
}

export async function attachPlanSheetAction(input: AttachPlanSheetData): Promise<ActionResult<PlanSheetState>> {
  return safe("plan-sheet", async () => {
    const ctx = await requireModuleContext("plans");
    ownAccountOnly(ctx);
    const parsed = attachPlanSheetSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
    const data = await attachPlanSheet(ctx.effectiveUserId, parsed.data.planId, parsed.data.link);
    revalidatePlans();
    return { success: true, data };
  });
}

export async function detachPlanSheetAction(planId: string): Promise<ActionResult> {
  return safe("plan-sheet", async () => {
    const ctx = await requireModuleContext("plans");
    ownAccountOnly(ctx);
    const parsed = idSchema.safeParse(planId);
    if (!parsed.success) return { success: false, error: "Plan not found" };
    await detachPlanSheet(ctx.effectiveUserId, parsed.data);
    revalidatePlans();
    return { success: true };
  });
}

export async function disconnectGoogleAction(): Promise<ActionResult> {
  return safe("plan-sheet", async () => {
    const ctx = await requireModuleContext("plans");
    ownAccountOnly(ctx);
    await removeGoogleConnection(ctx.effectiveUserId);
    revalidatePlans();
    return { success: true };
  });
}

export async function getPlanSheetReviewAction(planId: string): Promise<ActionResult<PlanSheetReview | null>> {
  return safe("plan-sheet", async () => {
    const ctx = await requireModuleContext("plans");
    const parsed = idSchema.safeParse(planId);
    if (!parsed.success) return { success: false, error: "Plan not found" };
    return { success: true, data: await getPlanSheetReview(ctx.effectiveUserId, parsed.data) };
  });
}

/**
 * Settles a review: the differences at `accept` are written to the plan, the
 * rest declined. An empty `accept` declines them all.
 */
export async function resolvePlanSheetAction(
  input: ResolvePlanSheetData
): Promise<ActionResult<{ applied: number; declined: number }>> {
  return safe("plan-sheet", async () => {
    const ctx = await requireModuleContext("plans");
    const parsed = resolvePlanSheetSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
    try {
      const result = await resolvePlanSheet(
        await planOperationContext(ctx.effectiveUserId),
        parsed.data.planId,
        parsed.data.accept
      );
      await logImpersonatedMutation({
        action: "financePlan.sheet.resolve",
        entityTable: "finance_plans",
        entityId: parsed.data.planId,
        metadata: { applied: result.applied, declined: result.declined },
      });
      return { success: true, data: { applied: result.applied.length, declined: result.declined } };
    } finally {
      // A review that stopped part-way still wrote its first changes.
      revalidatePlans();
    }
  });
}
