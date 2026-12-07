import type { DebtStrategy, FinancePlan } from "@/types/finance";

export interface PlanUpdatePayload {
  id: string;
  name: string;
  description: string | null;
  startMonth: Date;
  monthsAhead: number;
  monthlySavingsRate: string;
  includePortfolio: boolean;
  surplusToDebtsPercent: string;
  debtStrategy: DebtStrategy;
  autoInvestPercent: string;
  autoInvestMethodId: string | null;
  autoInvestCustomRate: string | null;
  confirmationDayOfMonth: number;
  color: string;
}

/**
 * updateFinancePlanSchema defaults every field, so a partial payload silently
 * resets the ones left out: a single-field update sends the whole current plan
 * and overrides its one field. The opening balances are the exception. They
 * are left out, because any balance sent is an edit and restates the set as
 * of today.
 */
export function planUpdatePayload(plan: FinancePlan): PlanUpdatePayload {
  return {
    id: plan.id,
    name: plan.name,
    description: plan.description ?? null,
    startMonth: plan.startMonth,
    monthsAhead: plan.monthsAhead,
    monthlySavingsRate: plan.monthlySavingsRate,
    includePortfolio: plan.includePortfolio,
    surplusToDebtsPercent: plan.surplusToDebtsPercent,
    debtStrategy: plan.debtStrategy as DebtStrategy,
    autoInvestPercent: plan.autoInvestPercent,
    autoInvestMethodId: plan.autoInvestMethodId,
    autoInvestCustomRate: plan.autoInvestCustomRate,
    confirmationDayOfMonth: plan.confirmationDayOfMonth,
    color: plan.color,
  };
}
