import "server-only";

import type { FinancePlan } from "@/types/finance";

import { ensureDefaultPlan } from "./finance-plan-service";
import { logImpersonatedMutation } from "./impersonation";

/**
 * The account's empty default plan, made by the page that first finds none.
 * A render is not an action, but an admin looking at somebody's account still
 * wrote to it: the impersonation log says so.
 */
export async function ensureDefaultPlanLogged(userId: string, today: Date): Promise<FinancePlan | null> {
  const plan = await ensureDefaultPlan(userId, today);
  if (!plan) return null;
  await logImpersonatedMutation({
    action: "financePlan.createDefault",
    entityTable: "finance_plans",
    entityId: plan.id,
    after: { name: plan.name },
  }).catch((error: unknown) => console.warn("default plan not logged:", error));
  return plan;
}
