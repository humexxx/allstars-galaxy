import { describe, expect, it } from "vitest";

import {
  debtPaymentTypeEnum,
  debtStrategyEnum,
  financePlanLineKindEnum,
  financePlanOverrideActionEnum,
  financePlanOverrideSideEnum,
  financePlanRecurrenceTypeEnum,
  financeSnapshotSourceEnum,
  riskLevelEnum,
  snapshotSourceEnum,
  taskPriorityEnum,
  tradingCashKindEnum,
  tradingSideEnum,
  transactionTypeEnum,
  tripItemCategoryEnum,
  tripPhotoSourceEnum,
  tripPriceUnitEnum,
  userRoleEnum,
} from "@/db/schema";
import {
  DEBT_PAYMENT_TYPES,
  DEBT_STRATEGIES,
  LINE_KINDS,
  OVERRIDE_ACTIONS,
  OVERRIDE_SIDES,
  RECURRENCE_TYPES,
} from "@/types/finance";
import { TRIP_ITEM_CATEGORIES, TRIP_PHOTO_SOURCES, TRIP_PRICE_UNITS } from "@/types/travel";
import { USER_ROLES } from "@/types/user";

import { adminTransactionFiltersSchema } from "./admin";
import { updateMethodSchema } from "./allocations";
import { taskPrioritySchema } from "./board";
import { financeSnapshotSourceSchema } from "./finance-snapshot";
import { snapshotSourceSchema } from "./snapshot";
import { cashMovementSchema, tradeSideSchema } from "./trading";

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
    expect(sorted(OVERRIDE_SIDES)).toEqual(sorted(financePlanOverrideSideEnum.enumValues));
    expect(sorted(LINE_KINDS)).toEqual(sorted(financePlanLineKindEnum.enumValues));
  });

  it("trip categories, price units and photo sources", () => {
    expect(sorted(TRIP_ITEM_CATEGORIES)).toEqual(sorted(tripItemCategoryEnum.enumValues));
    expect(sorted(TRIP_PRICE_UNITS)).toEqual(sorted(tripPriceUnitEnum.enumValues));
    expect(sorted(TRIP_PHOTO_SOURCES)).toEqual(sorted(tripPhotoSourceEnum.enumValues));
  });

  it("roles and trading sides", () => {
    expect(sorted(USER_ROLES)).toEqual(sorted(userRoleEnum.enumValues));
    expect(sorted(tradeSideSchema.options)).toEqual(sorted(tradingSideEnum.enumValues));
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
