// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import type { FinancePlanWithLines } from "@/types/finance";

import { useCalendarMoves } from "./use-calendar-moves";

const line = {
  name: "Line",
  monthlyAmount: "100",
  kind: "recurring",
  dayOfMonth: null,
  date: null,
  recurrenceType: "monthly_weekday",
  weekOfMonth: 1,
  dayOfWeek: 5,
  intervalMonths: null,
  recurrenceStart: null,
};
const plan = {
  id: "p",
  incomes: [{ ...line, id: "in", owedToMe: true, startDate: "2026-01-01", endDate: "2026-06-30" }],
  expenses: [{ ...line, id: "out" }],
  debts: [],
  overrides: [],
} as unknown as FinancePlanWithLines;

const moved = {
  name: "Line",
  monthlyAmount: "100",
  kind: "recurring",
  dayOfMonth: 12,
  date: null,
  recurrenceType: "monthly_day",
  weekOfMonth: null,
  dayOfWeek: null,
  intervalMonths: null,
  recurrenceStart: null,
};

function setup() {
  const callbacks = {
    onUpdateIncome: vi.fn(async () => undefined),
    onUpdateExpense: vi.fn(async () => undefined),
    onUpdateDebt: vi.fn(async () => undefined),
    onUpsertOverride: vi.fn(async () => undefined),
    onDeleteOverride: vi.fn(async () => undefined),
  };
  return { callbacks, hook: renderHook(() => useCalendarMoves(plan, callbacks)) };
}

describe("useCalendarMoves: move all", () => {
  it("keeps an income's window and what is owed", async () => {
    const { callbacks, hook } = setup();
    await act(async () =>
      hook.result.current.applyMoveAll("2026-03-12", { id: "in", side: "income", sourceDate: "2026-03-06" })
    );
    expect(callbacks.onUpdateIncome).toHaveBeenCalledWith("in", {
      ...moved,
      owedToMe: true,
      startDate: "2026-01-01",
      endDate: "2026-06-30",
    });
    expect(callbacks.onUpdateExpense).not.toHaveBeenCalled();
  });

  it("sends an expense without the income-only fields", async () => {
    const { callbacks, hook } = setup();
    await act(async () =>
      hook.result.current.applyMoveAll("2026-03-12", { id: "out", side: "expense", sourceDate: "2026-03-06" })
    );
    expect(callbacks.onUpdateExpense.mock.calls).toStrictEqual([["out", moved]]);
    expect(callbacks.onUpdateIncome).not.toHaveBeenCalled();
  });
});
