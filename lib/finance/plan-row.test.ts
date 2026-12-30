import { describe, expect, it } from "vitest";

import type { FinancePlan, FinancePlanWithLines } from "@/types/finance";

import { planRowOf } from "./plan-row";

describe("planRowOf", () => {
  it("keeps every column of the plan and drops what hangs from it", () => {
    const row = { id: "p", name: "Base", color: "var(--chart-1)", isMain: true, basedOnPlanId: null } as FinancePlan;
    const plan: FinancePlanWithLines = {
      ...row,
      incomes: [],
      expenses: [],
      debts: [],
      overrides: [],
      asOf: new Date(0),
      baselineSource: "plan",
    };
    expect(planRowOf(plan)).toEqual(row);
    expect(Object.keys(planRowOf(plan))).toEqual(Object.keys(row));
  });
});
