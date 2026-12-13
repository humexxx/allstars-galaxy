import { describe, expect, it } from "vitest";

import {
  debtPaymentTypeEnum,
  debtStrategyEnum,
  financePlanOverrideActionEnum,
  financePlanRecurrenceTypeEnum,
  financeSnapshotSourceEnum,
  riskLevelEnum,
  snapshotSourceEnum,
  taskPriorityEnum,
  tradingCashKindEnum,
  transactionTypeEnum,
} from "@/db/schema";
import { DEBT_PAYMENT_TYPES, DEBT_STRATEGIES, OVERRIDE_ACTIONS, RECURRENCE_TYPES } from "@/types/finance";

import { adminTransactionFiltersSchema } from "./admin";
import { updateMethodSchema } from "./allocations";
import { taskPrioritySchema } from "./board";
import { financeSnapshotSourceSchema } from "./finance-snapshot";
import { snapshotSourceSchema } from "./snapshot";
import { cashMovementSchema } from "./trading";

/**
 * The form schemas spell their enum values out instead of importing the
 * database's: they ship to the browser, and `db/schema` would bring the ORM
 * with it. This is what keeps the two lists the same list.
 */
describe("enum values match the database's", () => {
  const sorted = (values: readonly string[]): string[] => [...values].sort();
  const accepts = (schema: { safeParse: (v: unknown) => { success: boolean } }, values: readonly string[]): boolean =>
    values.every((v) => schema.safeParse(v).success);

  it("snapshot sources", () => {
    expect(sorted(snapshotSourceSchema.options)).toEqual(sorted(snapshotSourceEnum.enumValues));
    expect(sorted(financeSnapshotSourceSchema.options)).toEqual(sorted(financeSnapshotSourceEnum.enumValues));
  });

  it("board priorities", () => {
    expect(sorted(taskPrioritySchema.options)).toEqual(sorted(taskPriorityEnum.enumValues));
  });

  it("finance plan constants", () => {
    expect(sorted(DEBT_STRATEGIES)).toEqual(sorted(debtStrategyEnum.enumValues));
    expect(sorted(DEBT_PAYMENT_TYPES)).toEqual(sorted(debtPaymentTypeEnum.enumValues));
    expect(sorted(RECURRENCE_TYPES)).toEqual(sorted(financePlanRecurrenceTypeEnum.enumValues));
    expect(sorted(OVERRIDE_ACTIONS)).toEqual(sorted(financePlanOverrideActionEnum.enumValues));
  });

  it("trading cash kinds", () => {
    expect(accepts(cashMovementSchema.shape.kind, tradingCashKindEnum.enumValues)).toBe(true);
  });

  it("method risk levels and transaction types", () => {
    expect(accepts(updateMethodSchema.shape.riskLevel, riskLevelEnum.enumValues)).toBe(true);
    for (const type of transactionTypeEnum.enumValues) {
      expect(adminTransactionFiltersSchema.parse({ type }).type).toBe(type);
    }
  });
});
