import { describe, expect, it } from "vitest";

import { updateFinancePlanSchema } from "@/schemas/finance";
import type { FinancePlan } from "@/types/finance";

import { planUpdatePayload } from "./plan-update-payload";

const plan = {
  id: "5b1f0c1e-6a55-4c0e-9d3e-0f6f3a1f2b11",
  name: "Home",
  description: null,
  startMonth: new Date("2026-01-01T00:00:00Z"),
  monthsAhead: 60,
  monthlySavingsRate: "0.007000",
  includePortfolio: true,
  surplusToDebtsPercent: "0.6000",
  debtStrategy: "avalanche",
  autoInvestPercent: "0.5000",
  autoInvestMethodId: null,
  autoInvestCustomRate: "0.010000",
  confirmationDayOfMonth: 5,
  color: "var(--chart-1)",
} as FinancePlan;

describe("planUpdatePayload", () => {
  it("carries the custom auto-invest rate, so a single-field save does not blank it", () => {
    const parsed = updateFinancePlanSchema.parse({ ...planUpdatePayload(plan), debtStrategy: "snowball" });
    expect(parsed.autoInvestCustomRate).toBe("0.010000");
    expect(parsed.autoInvestPercent).toBe("0.5000");
    expect(parsed.debtStrategy).toBe("snowball");
  });

  it("sends every field an update would otherwise reset", () => {
    const sent = Object.keys(planUpdatePayload(plan));
    // Left out, these three keep what is stored; every other field is reset.
    const kept = ["initialSavings", "initialInvestments", "basedOnPlanId"];
    const expected = Object.keys(updateFinancePlanSchema.shape).filter((key) => !kept.includes(key));
    expect([...sent].sort()).toEqual([...expected].sort());
  });
});
