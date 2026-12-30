import { afterEach, describe, expect, it, vi } from "vitest";
import { getTableName, type SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";

vi.mock("@/db", () => ({
  db: {
    select: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    transaction: vi.fn(),
    query: {},
  },
}));

vi.mock("./ownership", () => ({
  ensureOwnedRow: vi.fn().mockResolvedValue({ id: "plan-1", userId: "user-1" }),
}));

import { db } from "@/db";
import {
  deleteDebt,
  deleteExpense,
  deleteIncome,
  deleteLineOverride,
  updateDebt,
  updateExpense,
  updateIncome,
  upsertLineOverride,
} from "./finance-plan-lines-service";

describe("line updates on a line from another plan", () => {
  // The plan is owned, but the line id matches nothing on it: the update's
  // WHERE (id AND planId) returns no row.
  function updateReturning(rows: unknown[]): void {
    const chain = {
      set: () => chain,
      where: () => chain,
      returning: () => Promise.resolve(rows),
    };
    vi.mocked(db.update).mockReturnValueOnce(chain as never);
  }

  const line = { id: "foreign-line", name: "X", monthlyAmount: "1", kind: "recurring" };

  it("throws a not-found error for an income instead of returning undefined", async () => {
    updateReturning([]);
    await expect(
      updateIncome("user-1", "plan-1", { ...line, recurrenceType: "monthly_day" } as never)
    ).rejects.toThrow("Income not found on this plan");
  });

  it("throws a not-found error for an expense", async () => {
    updateReturning([]);
    await expect(
      updateExpense("user-1", "plan-1", { ...line, recurrenceType: "monthly_day" } as never)
    ).rejects.toThrow("Expense not found on this plan");
  });

  it("throws a not-found error for a debt", async () => {
    updateReturning([]);
    await expect(
      updateDebt("user-1", "plan-1", { id: "foreign-debt", recurrenceType: "monthly_day" } as never)
    ).rejects.toThrow("Debt not found on this plan");
  });

  it("returns the row when it exists", async () => {
    const row = { id: "line-1" };
    updateReturning([row]);
    await expect(
      updateIncome("user-1", "plan-1", { ...line, recurrenceType: "monthly_day" } as never)
    ).resolves.toBe(row);
  });
});

describe("per-month line overrides: the line must be the plan's", () => {
  // Overrides point at their line polymorphically (no FK), and the upsert's
  // conflict key is (side, line, month) — not the plan. So a caller could pass
  // THEIR plan id with SOMEONE ELSE's income id and overwrite that user's
  // override for the month.
  const VICTIM_INCOME = "99999999-9999-4999-8999-999999999999";
  const override = {
    parentSide: "income" as const,
    parentId: VICTIM_INCOME,
    monthYear: "2026-03-01",
    action: "amount" as const,
    monthlyAmount: "1",
  };

  type Recorded = {
    lineLookups: SQL[];
    inserts: { values: Record<string, unknown>; onConflict?: { set: Record<string, unknown> } }[];
  };

  // Stands in for `db` and the transaction handle; `lineRows` is what the
  // "is this line on the plan?" lookup finds.
  function stage(lineRows: unknown[]): Recorded {
    const rec: Recorded = { lineLookups: [], inserts: [] };
    const exec = {
      select: () => {
        const c = {
          from: () => c,
          where: (cond: SQL) => {
            rec.lineLookups.push(cond);
            return c;
          },
          limit: () => Promise.resolve(lineRows),
          then: (resolve: (v: unknown) => void) => resolve(lineRows),
        };
        return c;
      },
      insert: () => {
        const entry: Recorded["inserts"][number] = { values: {} };
        rec.inserts.push(entry);
        const c = {
          values: (v: Record<string, unknown>) => {
            entry.values = v;
            return c;
          },
          onConflictDoUpdate: (cfg: { set: Record<string, unknown> }) => {
            entry.onConflict = cfg;
            return Promise.resolve();
          },
        };
        return c;
      },
    };
    vi.mocked(db.select).mockImplementation(exec.select as never);
    vi.mocked(db.insert).mockImplementation(exec.insert as never);
    vi.mocked(db.transaction).mockImplementation((async (fn: (tx: unknown) => Promise<unknown>) =>
      fn(exec)) as never);
    return rec;
  }

  const render = (cond: SQL): { sql: string; params: unknown[] } =>
    new PgDialect().sqlToQuery(cond);

  afterEach(() => {
    vi.mocked(db.select).mockReset();
    vi.mocked(db.insert).mockReset();
    vi.mocked(db.transaction).mockReset();
  });

  it("refuses another plan's line and writes nothing (cross-user attempt)", async () => {
    const rec = stage([]); // the line is not on the caller's plan
    await expect(upsertLineOverride("user-1", "plan-1", override)).rejects.toThrow(
      "Line not found on this plan"
    );
    expect(rec.inserts).toHaveLength(0);
  });

  it("looks the line up on THIS plan, on the override's side", async () => {
    const rec = stage([]);
    await upsertLineOverride("user-1", "plan-1", override).catch(() => undefined);
    expect(rec.lineLookups).toHaveLength(1);
    const { sql, params } = render(rec.lineLookups[0]);
    expect(sql).toContain('"finance_plan_incomes"."plan_id"');
    expect(params).toEqual(expect.arrayContaining([VICTIM_INCOME, "plan-1"]));
  });

  it("upserts the plan's own line, and a conflicting row is claimed for this plan", async () => {
    const rec = stage([{ id: VICTIM_INCOME }]);
    await upsertLineOverride("user-1", "plan-1", { ...override, parentSide: "debt" });
    const { sql } = render(rec.lineLookups[0]);
    expect(sql).toContain('"finance_plan_debts"."plan_id"');
    expect(rec.inserts).toHaveLength(1);
    expect(rec.inserts[0].values).toMatchObject({ planId: "plan-1", parentId: VICTIM_INCOME });
    // The conflict key is (side, line, month): the line is proven to be this
    // plan's, so the row it hits is too — even one aimed at it from another
    // plan before this check existed.
    expect(rec.inserts[0].onConflict?.set).toMatchObject({ planId: "plan-1", monthlyAmount: "1" });
  });

  it("deleting an override only ever touches the caller's own plan", async () => {
    let cond: SQL | undefined;
    vi.mocked(db.delete).mockReturnValueOnce({
      where: (c: SQL) => {
        cond = c;
        return Promise.resolve();
      },
    } as never);
    await deleteLineOverride("user-1", "plan-1", {
      parentSide: "income",
      parentId: VICTIM_INCOME,
      monthYear: "2026-03-01",
    });
    const { sql, params } = render(cond as SQL);
    expect(sql).toContain('"finance_plan_line_overrides"."plan_id"');
    expect(params).toEqual(expect.arrayContaining(["plan-1", VICTIM_INCOME]));
  });
});

describe("deleting a line takes its overrides with it, or neither goes", () => {
  // Overrides point at their line with no foreign key, so the service deletes
  // them itself. Outside a transaction a failure between the two left the
  // line standing with its per-month amounts gone.
  function stage(): string[] {
    const deleted: string[] = [];
    const tx = {
      delete: (table: Parameters<typeof getTableName>[0]) => ({
        where: () => {
          deleted.push(getTableName(table));
          return Promise.resolve();
        },
      }),
    };
    vi.mocked(db.transaction).mockImplementationOnce((async (fn: (tx: unknown) => Promise<unknown>) =>
      fn(tx)) as never);
    return deleted;
  }

  afterEach(() => {
    vi.mocked(db.transaction).mockReset();
  });

  it.each([
    ["income", deleteIncome, "finance_plan_incomes"],
    ["expense", deleteExpense, "finance_plan_expenses"],
    ["debt", deleteDebt, "finance_plan_debts"],
  ] as const)("%s: both deletes run on the transaction", async (_side, remove, table) => {
    const deleted = stage();
    vi.mocked(db.delete).mockClear();

    await remove("user-1", "plan-1", "line-1");

    expect(db.transaction).toHaveBeenCalledOnce();
    expect(deleted).toEqual(["finance_plan_line_overrides", table]);
    expect(db.delete).not.toHaveBeenCalled();
  });
});
