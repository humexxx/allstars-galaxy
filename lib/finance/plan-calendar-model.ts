import { debtChipAmount, type ProjectedDebtPayments } from "@/lib/finance/debt-payments";
import { isoDay, monthYearOfKey, planOccurrences } from "@/lib/finance/schedule";
import { localDayToUtc } from "@/lib/utils/date";
import type {
  FinancePlanDebt,
  FinancePlanExpense,
  FinancePlanIncome,
  FinancePlanLineOverride,
  FinancePlanWithLines,
  LineKind,
  OverrideAction,
  OverrideSide,
} from "@/types/finance";
import { OVERRIDE_SIDES } from "@/types/finance";

/**
 * One chip. `cadenceMonth` ("YYYY-MM-01") is the month the cadence put the
 * occurrence in — the key its overrides live under. A chip moved into another
 * month still belongs to its cadence month, so skipping, clearing or moving
 * it again must write THAT month's override, not the one it is shown in.
 */
export type DayEntry = { cadenceMonth: string } & (
  | {
      id: string;
      side: "income";
      name: string;
      amount: number;
      kind: LineKind;
      source: FinancePlanIncome;
    }
  | {
      id: string;
      side: "expense";
      name: string;
      amount: number;
      kind: LineKind;
      source: FinancePlanExpense;
    }
  | {
      id: string;
      side: "debt";
      name: string;
      amount: number;
      kind: "recurring";
      source: FinancePlanDebt;
    }
);

// Build the list of income/expense/debt entries that land on each visible
// day, from the SAME occurrence resolver the projection uses (overrides,
// moves across months and periods, every-N-month cycles, weekday rules) —
// so a chip sits on the day, and at the amount, the projection counts it.
export function buildDayMap(
  days: Date[],
  source: Pick<
    FinancePlanWithLines,
    "incomes" | "expenses" | "debts" | "overrides" | "startMonth"
  >,
  debtPayments: ProjectedDebtPayments
): Map<string, DayEntry[]> {
  const map = new Map<string, DayEntry[]>();
  if (days.length === 0) return map;
  const push = (key: string, entry: DayEntry) => {
    const arr = map.get(key);
    if (arr) arr.push(entry);
    else map.set(key, [entry]);
  };
  const occurrences = planOccurrences(
    {
      startMonth: new Date(source.startMonth),
      incomes: source.incomes,
      expenses: source.expenses,
      debts: source.debts,
      overrides: source.overrides,
    },
    localDayToUtc(days[0]),
    localDayToUtc(days[days.length - 1])
  );
  const incomes = new Map(source.incomes.map((i) => [i.id, i]));
  const expenses = new Map(source.expenses.map((e) => [e.id, e]));
  const debts = new Map(source.debts.map((d) => [d.id, d]));
  for (const o of occurrences) {
    const key = isoDay(o.date);
    const cadenceMonth = monthYearOfKey(o.monthKey);
    if (o.side === "income") {
      const inc = incomes.get(o.lineId);
      if (!inc) continue;
      push(key, {
        cadenceMonth,
        id: inc.id,
        side: "income",
        name: inc.name,
        amount: o.amount ?? 0,
        kind: o.kind,
        source: inc,
      });
    } else if (o.side === "expense") {
      const exp = expenses.get(o.lineId);
      if (!exp) continue;
      push(key, {
        cadenceMonth,
        id: exp.id,
        side: "expense",
        name: exp.name,
        amount: o.amount ?? 0,
        kind: o.kind,
        source: exp,
      });
    } else {
      const debt = debts.get(o.lineId);
      if (!debt) continue;
      const amount = o.amount ?? debtChipAmount(debt, o.date, debtPayments);
      if (amount === null) continue;
      push(key, {
        cadenceMonth,
        id: debt.id,
        side: "debt",
        name: debt.name,
        amount,
        kind: "recurring",
        source: debt,
      });
    }
  }
  return map;
}

/** "2 entries: income, debt" — the narrow day's dots, spelled out. */
export function dayEntriesLabel(entries: readonly Pick<DayEntry, "side">[]): string {
  if (entries.length === 0) return "nothing planned";
  const kinds = OVERRIDE_SIDES.filter((side) => entries.some((e) => e.side === side));
  return `${entries.length} ${entries.length === 1 ? "entry" : "entries"}: ${kinds.join(", ")}`;
}

// Tiny payload we put on the native dataTransfer when dragging an entry's
// grip handle. sourceDate is the ISO key of the cell the chip was dragged
// FROM; cadenceMonth is the month its override is keyed under (see
// DayEntry) — a "Just this month" move writes that month's override, and may
// land on any day within reach of it (`rescheduleWithinReach`).
export type DragPayload = {
  id: string;
  side: OverrideSide;
  sourceDate: string;
  /** Absent only on a drag started from a page loaded before it existed. */
  cadenceMonth?: string;
};

/** The cadence month a drag belongs to ("YYYY-MM-01"). */
export function cadenceMonthOf(payload: DragPayload): string {
  return payload.cadenceMonth ?? `${payload.sourceDate.slice(0, 7)}-01`;
}

// useOptimistic updates — each kind describes a local mutation we apply to the
// plan snapshot the second the user acts, before the server confirms. When
// the wrapping transition resolves (success or failure), React swaps back to
// the canonical `plan` prop, which either reflects the new data (success) or
// the original (failure → toast surfaces the error).
export type OptimisticUpdate =
  | {
      kind: "income-move";
      id: string;
      dayOfMonth: number | null;
      date: string | null;
    }
  | {
      kind: "expense-move";
      id: string;
      dayOfMonth: number | null;
      date: string | null;
    }
  | { kind: "debt-move"; id: string; dayOfMonth: number }
  | {
      kind: "upsert-override";
      parentSide: OverrideSide;
      parentId: string;
      monthYear: string;
      action: OverrideAction;
      date?: string | null;
      monthlyAmount?: string | null;
    }
  | {
      kind: "delete-override";
      parentSide: OverrideSide;
      parentId: string;
      monthYear: string;
    };

export function applyOptimistic(
  plan: FinancePlanWithLines,
  update: OptimisticUpdate
): FinancePlanWithLines {
  switch (update.kind) {
    case "income-move":
      return {
        ...plan,
        incomes: plan.incomes.map((i) =>
          i.id === update.id
            ? { ...i, dayOfMonth: update.dayOfMonth, date: update.date }
            : i
        ),
      };
    case "expense-move":
      return {
        ...plan,
        expenses: plan.expenses.map((e) =>
          e.id === update.id
            ? { ...e, dayOfMonth: update.dayOfMonth, date: update.date }
            : e
        ),
      };
    case "debt-move":
      return {
        ...plan,
        debts: plan.debts.map((d) =>
          d.id === update.id ? { ...d, dayOfMonth: update.dayOfMonth } : d
        ),
      };
    case "upsert-override": {
      const matches = (o: FinancePlanLineOverride) =>
        o.parentSide === update.parentSide &&
        o.parentId === update.parentId &&
        o.monthYear === update.monthYear;
      const next: FinancePlanLineOverride = {
        // The id will be replaced by the canonical row once the server
        // responds; a sentinel is fine for the optimistic window.
        id: `optimistic-${update.parentSide}-${update.parentId}-${update.monthYear}`,
        planId: plan.id,
        parentSide: update.parentSide,
        parentId: update.parentId,
        monthYear: update.monthYear,
        action: update.action,
        date: update.action === "reschedule" ? update.date ?? null : null,
        monthlyAmount:
          update.action === "amount" ? update.monthlyAmount ?? null : null,
        createdAt: new Date(),
      };
      const existing = plan.overrides.findIndex(matches);
      const overrides =
        existing >= 0
          ? plan.overrides.map((o, i) => (i === existing ? next : o))
          : [...plan.overrides, next];
      return { ...plan, overrides };
    }
    case "delete-override":
      return {
        ...plan,
        overrides: plan.overrides.filter(
          (o) =>
            !(
              o.parentSide === update.parentSide &&
              o.parentId === update.parentId &&
              o.monthYear === update.monthYear
            )
        ),
      };
  }
}
