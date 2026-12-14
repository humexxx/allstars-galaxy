"use server";

import { refresh, revalidatePath } from "next/cache";

import { safe, type ActionResult } from "@/lib/actions/safe";
import { logImpersonatedMutation } from "@/lib/services/impersonation";
import { requireModuleContext } from "@/lib/services/module-access-service";
import { searchInstruments } from "@/lib/services/trading-instrument-service";
import {
  addCashMovement,
  adjustBalance,
  closeTrade,
  createTrade,
  deleteBalanceAdjustment,
  deleteCashMovement,
  deleteTrade,
  TradingJournalError,
  updateTrade,
} from "@/lib/services/trading-journal-service";
import { idSchema } from "@/schemas/common";
import {
  balanceAdjustmentSchema,
  cashMovementSchema,
  closeTradeSchema,
  instrumentQuerySchema,
  tradeResultSchema,
  updateTradeResultSchema,
  type BalanceAdjustmentInput,
  type CashMovementInput,
  type CloseTradeInput,
  type TradeResultInput,
  type UpdateTradeResultInput,
} from "@/schemas/trading";
import type { JournalAdjustment, JournalTrade, TradingInstrument } from "@/types/trading";

/**
 * The journal, the plans (their trading card and net worth) and the dashboard.
 * The journal's own page is redrawn by `refresh()`: revalidating its path would
 * also expire the day-long instrument search its form reads.
 */
function revalidateJournal(): void {
  revalidatePath("/portal/finance/plans", "layout");
  refresh();
}

/**
 * Runs a journal write for a caller the gate already let in: a refusal the
 * user should read comes back as the error.
 */
async function journalWrite<T>(
  action: string,
  entityTable: "trading_trades" | "trading_cash_movements" | "trading_balance_adjustments",
  ctx: { effectiveUserId: string },
  write: (userId: string) => Promise<T>
): Promise<ActionResult<T>> {
  try {
    const data = await write(ctx.effectiveUserId);
    await logImpersonatedMutation({ action, entityTable });
    revalidateJournal();
    return { success: true, data } as ActionResult<T>;
  } catch (err) {
    if (err instanceof TradingJournalError) return { success: false, error: err.message };
    throw err;
  }
}

export async function createTradeAction(input: TradeResultInput): Promise<ActionResult<JournalTrade>> {
  return safe("trading-journal", async () => {
    const ctx = await requireModuleContext("trading");
    const parsed = tradeResultSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
    return journalWrite("trading.trade.create", "trading_trades", ctx, (userId) => createTrade(userId, parsed.data));
  });
}

export async function updateTradeAction(input: UpdateTradeResultInput): Promise<ActionResult<JournalTrade>> {
  return safe("trading-journal", async () => {
    const ctx = await requireModuleContext("trading");
    const parsed = updateTradeResultSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
    return journalWrite("trading.trade.update", "trading_trades", ctx, (userId) => updateTrade(userId, parsed.data));
  });
}

export async function closeTradeAction(input: CloseTradeInput): Promise<ActionResult<JournalTrade>> {
  return safe("trading-journal", async () => {
    const ctx = await requireModuleContext("trading");
    const parsed = closeTradeSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
    return journalWrite("trading.trade.close", "trading_trades", ctx, (userId) => closeTrade(userId, parsed.data));
  });
}

export async function deleteTradeAction(id: string): Promise<ActionResult> {
  return safe("trading-journal", async () => {
    const ctx = await requireModuleContext("trading");
    if (!idSchema.safeParse(id).success) return { success: false, error: "Trade not found" };
    const result = await journalWrite("trading.trade.delete", "trading_trades", ctx, (userId) =>
      deleteTrade(userId, id)
    );
    return result.success ? { success: true } : result;
  });
}

export async function addCashMovementAction(input: CashMovementInput): Promise<ActionResult> {
  return safe("trading-journal", async () => {
    const ctx = await requireModuleContext("trading");
    const parsed = cashMovementSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
    const result = await journalWrite("trading.cash.add", "trading_cash_movements", ctx, (userId) =>
      addCashMovement(userId, parsed.data)
    );
    return result.success ? { success: true } : result;
  });
}

export async function deleteCashMovementAction(id: string): Promise<ActionResult> {
  return safe("trading-journal", async () => {
    const ctx = await requireModuleContext("trading");
    if (!idSchema.safeParse(id).success) return { success: false, error: "Movement not found" };
    const result = await journalWrite("trading.cash.delete", "trading_cash_movements", ctx, (userId) =>
      deleteCashMovement(userId, id)
    );
    return result.success ? { success: true } : result;
  });
}

/** Sets the account to the balance it really holds; the difference is what gets recorded. */
export async function adjustBalanceAction(input: BalanceAdjustmentInput): Promise<ActionResult<JournalAdjustment>> {
  return safe("trading-journal", async () => {
    const ctx = await requireModuleContext("trading");
    const parsed = balanceAdjustmentSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
    return journalWrite("trading.adjustment.add", "trading_balance_adjustments", ctx, (userId) =>
      adjustBalance(userId, parsed.data)
    );
  });
}

export async function deleteBalanceAdjustmentAction(id: string): Promise<ActionResult> {
  return safe("trading-journal", async () => {
    const ctx = await requireModuleContext("trading");
    if (!idSchema.safeParse(id).success) return { success: false, error: "Adjustment not found" };
    const result = await journalWrite("trading.adjustment.delete", "trading_balance_adjustments", ctx, (userId) =>
      deleteBalanceAdjustment(userId, id)
    );
    return result.success ? { success: true } : result;
  });
}

/**
 * Market instruments matching what was typed in the trade form. `available`
 * is false when the search cannot answer; the form then takes a typed symbol.
 */
export async function searchInstrumentsAction(
  query: string
): Promise<ActionResult<{ instruments: TradingInstrument[]; available: boolean }>> {
  return safe("trading-journal", async () => {
    await requireModuleContext("trading");
    const parsed = instrumentQuerySchema.safeParse(query);
    if (!parsed.success) return { success: true, data: { instruments: [], available: true } };
    const instruments = await searchInstruments(parsed.data);
    return { success: true, data: { instruments: instruments ?? [], available: instruments !== null } };
  });
}
