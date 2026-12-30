import type { FinancePlan, FinancePlanWithLines } from "@/types/finance";

/**
 * A plan without its lines, for a client component that reads only the plan.
 * Typing the prop `FinancePlan` is not enough: the extra arrays are accepted
 * silently and serialised into the page.
 */
export function planRowOf({
  incomes,
  expenses,
  debts,
  overrides,
  asOf,
  baselineSource,
  ...row
}: FinancePlanWithLines): FinancePlan {
  return row;
}
