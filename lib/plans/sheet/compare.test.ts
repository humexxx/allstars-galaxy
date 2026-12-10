import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/services/plans-assistant-service", () => ({
  PlanChangeError: class PlanChangeError extends Error {},
  previewPlanChanges: vi.fn(),
}));

import { planDatedAmounts, refusedSheetChange } from "./compare";

const PLAN = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

describe("what a spreadsheet may ask a plan to change", () => {
  it("takes line changes on the plan it is attached to", () => {
    expect(refusedSheetChange({ op: "add_expense", planId: PLAN, expense: {} }, PLAN)).toBeNull();
    expect(refusedSheetChange({ op: "update_debt", planId: PLAN, debtId: "x", changes: {} }, PLAN)).toBeNull();
    expect(refusedSheetChange({ op: "update_plan", planId: PLAN, settings: { savingsToday: 10 } }, PLAN)).toBeNull();
  });

  it("refuses another plan, a new plan, and deleting or promoting one", () => {
    expect(refusedSheetChange({ op: "add_expense", planId: OTHER, expense: {} }, PLAN)).toContain(PLAN);
    expect(refusedSheetChange({ op: "add_expense", planRef: "new", expense: {} }, PLAN)).toContain(PLAN);
    for (const op of ["create_plan", "copy_plan", "delete_plan", "set_main_plan"]) {
      expect(refusedSheetChange({ op, planId: PLAN }, PLAN)).toContain("not allowed");
    }
  });

  it("lets update_plan restate balances and nothing else", () => {
    expect(
      refusedSheetChange({ op: "update_plan", planId: PLAN, settings: { savingsToday: 1, name: "Hacked" } }, PLAN)
    ).toContain("name");
    expect(refusedSheetChange({ op: "update_plan", planId: PLAN, settings: {} }, PLAN)).toContain("nothing");
  });
});

describe("the plan's dated amounts", () => {
  it("are its one-off incomes and expenses", () => {
    const plan = {
      incomes: [
        { kind: "one_time", date: "2030-08-15", amount: "25642.00" },
        { kind: "recurring", date: null, amount: "3500.00" },
      ],
      expenses: [{ kind: "one_time", date: "2031-01-01", amount: "75000.00" }],
    };
    expect(planDatedAmounts(plan)).toEqual([
      { date: "2030-08-15", amount: 25642 },
      { date: "2031-01-01", amount: 75000 },
    ]);
    expect(planDatedAmounts(null)).toEqual([]);
  });
});
