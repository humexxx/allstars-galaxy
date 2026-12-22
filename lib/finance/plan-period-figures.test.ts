import { describe, expect, it } from "vitest";

import {
  confirmationPrefill,
  currentPeriodFigures,
  currentPeriodIndex,
  horizonLabel,
  horizonMonthsLabel,
  monthAtHorizon,
  pointPeriodFigures,
} from "./plan-period-figures";
import { projectPlan, projectStateAt } from "./projection";
import type {
  FinancePlanDebt,
  FinancePlanExpense,
  FinancePlanIncome,
  FinancePlanWithLines,
  Projection,
} from "@/types/finance";

const U = (y: number, m: number, d = 1): Date => new Date(Date.UTC(y, m - 1, d));

const RECURRING = {
  kind: "recurring",
  date: null,
  startDate: null,
  endDate: null,
  recurrenceType: "monthly_day",
  weekOfMonth: null,
  dayOfWeek: null,
  intervalMonths: null,
  recurrenceStart: null,
};

function income(o: Partial<FinancePlanIncome>): FinancePlanIncome {
  return { id: "inc", name: "Salary", monthlyAmount: "0", dayOfMonth: 1, owedToMe: false, ...RECURRING, ...o } as unknown as FinancePlanIncome;
}
function expense(o: Partial<FinancePlanExpense>): FinancePlanExpense {
  return { id: "exp", name: "Rent", monthlyAmount: "0", dayOfMonth: 1, ...RECURRING, ...o } as unknown as FinancePlanExpense;
}
function debt(o: Partial<FinancePlanDebt>): FinancePlanDebt {
  return {
    id: "debt",
    name: "Card",
    initialBalance: "0",
    monthlyInterestRate: "0",
    monthlyPayment: "0",
    paymentType: "fixed",
    minPaymentPercent: "0",
    minPaymentFloor: "0",
    dayOfMonth: 1,
    recurrenceType: "monthly_day",
    weekOfMonth: null,
    dayOfWeek: null,
    intervalMonths: null,
    recurrenceStart: null,
    ...o,
  } as unknown as FinancePlanDebt;
}

function plan(o: Partial<FinancePlanWithLines> = {}): FinancePlanWithLines {
  return {
    id: "plan-1",
    userId: "u",
    name: "P",
    description: null,
    startMonth: U(2026, 1),
    monthsAhead: 24,
    initialSavings: "100",
    monthlySavingsRate: "0",
    includePortfolio: false,
    surplusToDebtsPercent: "0",
    debtStrategy: "avalanche",
    confirmationDayOfMonth: 1,
    autoInvestPercent: "0",
    autoInvestMethodId: null,
    initialInvestments: "50",
    color: "var(--chart-1)",
    incomes: [],
    expenses: [],
    debts: [],
    overrides: [],
    ...o,
  } as unknown as FinancePlanWithLines;
}

function project(p: FinancePlanWithLines): Projection {
  return projectPlan(p, p.incomes, p.expenses, p.debts);
}

describe("currentPeriodIndex", () => {
  it("uses the engine's period for today, clamped into the projection", () => {
    const projection = { months: [{}, {}, {}] } as unknown as Projection;
    const p = plan();
    const today = (periodIndex: number) =>
      ({ periodIndex }) as unknown as Parameters<typeof currentPeriodIndex>[2];
    expect(currentPeriodIndex(p, projection, today(1), U(2026, 2))).toBe(1);
    expect(currentPeriodIndex(p, projection, today(9), U(2026, 2))).toBe(2);
    expect(currentPeriodIndex(p, projection, today(-3), U(2026, 2))).toBe(0);
  });

  it("finds the period from the plan's start without a today state", () => {
    const projection = { months: [{}, {}, {}, {}] } as unknown as Projection;
    expect(currentPeriodIndex(plan(), projection, null, U(2026, 3, 15))).toBe(2);
  });
});

describe("confirmationPrefill", () => {
  it("falls back to the plan's opening balances without a today state", () => {
    const p = plan({ debts: [debt({ id: "d1", name: "Card", initialBalance: "900" })] });
    expect(confirmationPrefill(p, null)).toEqual({
      savings: 100,
      investments: 50,
      debts: [{ debtId: "d1", name: "Card", balance: 900 }],
    });
  });
});

describe("currentPeriodFigures", () => {
  const p = plan({
    incomes: [income({ monthlyAmount: "3000", dayOfMonth: 1 })],
    expenses: [expense({ monthlyAmount: "1000", dayOfMonth: 20 })],
    debts: [debt({ initialBalance: "1000", monthlyPayment: "200", dayOfMonth: 5 })],
  });
  const projection = project(p);
  const now = U(2026, 3, 10);
  const today = projectStateAt(p, p.incomes, p.expenses, p.debts, {}, now);

  it("reads the whole current period's flows and lists each occurrence on its day", () => {
    const f = currentPeriodFigures({ plan: p, baseline: p, projection, today, now });
    expect(f.index).toBe(2);
    expect(f.isPeriodMode).toBe(false);
    expect(f.periodLabel).toBeNull();
    expect(f.confirmDialogLabel).toBe("March 2026");
    expect(f.incomeLabel).toBe("Monthly income");
    expect(f.income).toBe(3000);
    expect(f.livingExpenses).toBe(1000);
    expect(f.minDebtPayments).toBe(200);
    expect(f.fixedOutflow).toBe(1200);
    expect(f.incomeItems).toEqual([{ name: "Salary", amount: 3000, hint: "Mar 1" }]);
    expect(f.expenseItems).toEqual([{ name: "Rent", amount: 1000, hint: "Mar 20" }]);
    expect(f.debtPaymentItems).toEqual([{ name: "Card", amount: 200, hint: "Mar 5" }]);
    expect(f.totalDebt).toBe(today?.totalDebt);
    expect(f.debtBalanceItems).toEqual([{ name: "Card", amount: today?.totalDebt }]);
    expect(f.owedToYou).toBe(0);
    expect(f.owedItems).toEqual([]);
    expect(f.debtFreeLabel).toMatch(/^Debt-free in \d+ mo/);
  });

  it("names the anchor-to-anchor window in period mode", () => {
    const anchored = plan({ ...p, confirmationDayOfMonth: 5 });
    const f = currentPeriodFigures({ plan: anchored, baseline: anchored, projection: project(anchored), today: null, now });
    expect(f.isPeriodMode).toBe(true);
    expect(f.anchorDay).toBe(5);
    expect(f.incomeLabel).toBe("Period income");
    expect(f.periodLabel).toMatch(/^[A-Z][a-z]{2} 5 – [A-Z][a-z]{2} 4$/);
    expect(f.confirmDialogLabel).toBe(f.periodLabel);
  });

  it("is all zeros for a plan with no lines", () => {
    const blank = plan();
    const f = currentPeriodFigures({ plan: blank, baseline: blank, projection: project(blank), today: null, now });
    expect([f.income, f.fixedOutflow, f.totalDebt, f.owedToYou]).toEqual([0, 0, 0, 0]);
    expect(f.debtFreeLabel).toBe("No debt");
  });
});

describe("pointPeriodFigures", () => {
  it("takes each point's flows from its period and prefers the point's own debt", () => {
    const p = plan({ incomes: [income({ monthlyAmount: "500" })] });
    const projection = project(p);
    const figures = pointPeriodFigures(
      [
        { date: U(2026, 2), totalDebt: 42 },
        { date: U(2030, 6) },
      ],
      projection,
      projection,
      1
    );
    expect(figures[0]).toEqual({ label: "Feb 2026", income: 500, livingExpenses: 0, minDebtPayments: 0, totalDebt: 42 });
    expect(figures[1]).toBeNull();
  });
});

describe("horizon labels", () => {
  it("counts months, and whole years past a year", () => {
    expect(horizonMonthsLabel(6)).toBe("In 6 months");
    expect(horizonMonthsLabel(12)).toBe("In 12 months");
    expect(horizonMonthsLabel(24)).toBe("In 2 years");
  });

  it("names the plan's last month when it ends inside the horizon", () => {
    const projection = project(plan({ monthsAhead: 6 }));
    expect(horizonLabel(projection, 0, 3)).toBe("In 3 months");
    expect(horizonLabel(projection, 0, 12)).toMatch(/^By /);
    expect(monthAtHorizon(projection, 0, 12)).toBe(projection.months[projection.months.length - 1]);
    expect(monthAtHorizon(projection, 1, 2)).toBe(projection.months[3]);
  });
});
