import "server-only";

import { cache } from "react";
import { eq, inArray } from "drizzle-orm";

import { db } from "@/db";
import { investmentMethods } from "@/db/schema";
import type { ProjectOptions } from "@/lib/finance/projection";
import type { FinancePlan, FinancePlanWithLines } from "@/types/finance";
import type { ManagedAssets } from "@/types/margin";

import { getManagedAssets } from "./margin-service";
import { getDisabledModules } from "./module-access-service";
import { getPortfolioAssets, getUserPortfolio } from "./portfolio-service";
import { getTradingSummary } from "./trading-journal-service";

function num(value: string | number): number {
  return typeof value === "number" ? value : parseFloat(value || "0");
}

/**
 * What the user's own portfolio is worth and the monthly return it earns (as a
 * decimal), each method's ROI weighted by the money held in it. Both come off
 * one read of the holdings. Zeros without a portfolio or holdings, which makes
 * projections hold the portfolio flat (the safe fallback). Request-cached:
 * every projection on a plans page asks for this.
 */
export const getPortfolioPositionForUser = cache(async function getPortfolioPositionForUser(
  userId: string
): Promise<{ value: number; monthlyGrowthRate: number }> {
  const portfolio = await getUserPortfolio(userId);
  if (!portfolio) return { value: 0, monthlyGrowthRate: 0 };
  const assets = await getPortfolioAssets(portfolio.id);
  let value = 0;
  let weightedRoi = 0;
  for (const asset of assets) {
    if (asset.holdingAmount <= 0) continue;
    // monthly_roi is stored as a percentage (e.g. "0.7000" = 0.70%).
    weightedRoi += asset.holdingAmount * (num(asset.investmentMethod.monthlyRoi) / 100);
    value += asset.holdingAmount;
  }
  return { value, monthlyGrowthRate: value > 0 ? weightedRoi / value : 0 };
});

/**
 * Resolves the monthly ROI (as a decimal) of the plan's auto-invest method, or
 * 0 if none is linked. Used to compound the investments bucket during projection.
 */
export async function getAutoInvestRate(plan: FinancePlan): Promise<number> {
  if (plan.autoInvestCustomRate != null) return num(plan.autoInvestCustomRate);
  if (!plan.autoInvestMethodId) return 0;
  const [row] = await db
    .select({ monthlyRoi: investmentMethods.monthlyRoi })
    .from(investmentMethods)
    .where(eq(investmentMethods.id, plan.autoInvestMethodId));
  if (!row) return 0;
  // monthly_roi is stored as a percentage (e.g. "0.7000" = 0.70%). Convert to a
  // decimal multiplier the projection algorithm can apply directly.
  return num(row.monthlyRoi) / 100;
}

/**
 * `getAutoInvestRate` for many methods in one query (the list and compare
 * pages project every plan): method id → monthly ROI as a decimal. A method
 * that no longer exists is absent, which callers read as 0 like the single
 * lookup does.
 */
export async function getAutoInvestRates(
  methodIds: readonly string[]
): Promise<Map<string, number>> {
  if (methodIds.length === 0) return new Map();
  const rows = await db
    .select({ id: investmentMethods.id, monthlyRoi: investmentMethods.monthlyRoi })
    .from(investmentMethods)
    .where(inArray(investmentMethods.id, [...methodIds]));
  return new Map(rows.map((r) => [r.id, num(r.monthlyRoi) / 100]));
}

/** What a projection reads that belongs to the user, not to a plan. */
export type ProjectionInputs = {
  /**
   * Null when the module is off for the account; undefined when the caller
   * did not ask for it, which no plan including the portfolio may project from.
   */
  portfolio: { value: number; monthlyGrowthRate: number; managed: ManagedAssets } | null | undefined;
  trading: Awaited<ReturnType<typeof getTradingSummary>>;
};

/**
 * The user-wide half of a projection's options, read once for however many
 * plans. Outside a render (a route handler, an action) nothing is
 * request-cached, so a caller with several plans loads this once and passes it
 * on. Never keep it across a write. `portfolio`: whether any of the plans
 * includes it.
 */
export async function loadProjectionInputs(
  userId: string,
  { portfolio }: { portfolio: boolean }
): Promise<ProjectionInputs> {
  // A module an admin turned off for the account adds nothing to its plans.
  const off = await getDisabledModules(userId);
  const portfolioOn = portfolio && !off.includes("portfolio");
  const [own, managed, trading] = await Promise.all([
    portfolioOn ? getPortfolioPositionForUser(userId) : null,
    // What the user holds with other people's money: the assets at market
    // value, growing at the return the owner EXPECTS of them (each method's
    // `expected_monthly_roi`), less what is owed to the investors, growing at
    // the rate PROMISED to them — so net worth carries only the margin (the
    // owner's call of 2026-11-08; until then it carried the whole value).
    portfolioOn ? getManagedAssets(userId) : null,
    // The trading journal is money the user holds, plan or no plan: its
    // balance, growing at the average return of its last complete months.
    off.includes("trading") ? null : getTradingSummary(userId, null),
  ]);
  return {
    portfolio: own && managed ? { ...own, managed } : portfolio ? null : undefined,
    trading,
  };
}

/** A plan's projection options from inputs already loaded for its user. */
export function projectionOptionsOf(
  plan: FinancePlanWithLines,
  inputs: ProjectionInputs,
  autoInvestRate: number
): ProjectOptions {
  if (plan.includePortfolio && inputs.portfolio === undefined) {
    throw new Error("The plan includes the portfolio, which was not loaded");
  }
  const own = plan.includePortfolio ? inputs.portfolio : null;
  const managedValue = own?.managed.value ?? 0;
  const { trading } = inputs;
  return {
    portfolioValue: (own?.value ?? 0) + managedValue,
    portfolioHeldValue: managedValue,
    portfolioHeldMonthlyGrowthRate: own?.managed.expectedMonthlyRate ?? 0,
    portfolioClaims: own?.managed.owed ?? 0,
    portfolioClaimsMonthlyRate: own?.managed.promisedMonthlyRate ?? 0,
    tradingValue: trading?.balance ?? 0,
    tradingAsOf: trading ? new Date(`${trading.asOf}T00:00:00Z`) : null,
    tradingMonthlyRate: trading?.monthlyGrowthRate ?? 0,
    portfolioMonthlyGrowthRate: own?.monthlyGrowthRate ?? 0,
    autoInvestRate,
    overrides: plan.overrides,
    asOf: plan.asOf ?? null,
  };
}

/**
 * Everything `projectPlan` needs beyond the plan's own lines: the live
 * portfolio (and its blended growth) when the plan includes it, the
 * auto-invest method's ROI, the overrides and the as-of day. One place, so
 * the plan page, the lists, the dashboard, the snapshots and the strategy
 * comparison all project with the SAME inputs. `prefetched.autoInvestRate`
 * is for a caller that already batch-loaded it (`getAutoInvestRates`).
 */
export async function projectionOptionsFor(
  plan: FinancePlanWithLines,
  userId: string,
  prefetched: { autoInvestRate?: number } = {}
): Promise<ProjectOptions> {
  const [inputs, autoInvestRate] = await Promise.all([
    loadProjectionInputs(userId, { portfolio: plan.includePortfolio }),
    prefetched.autoInvestRate ?? getAutoInvestRate(plan),
  ]);
  return projectionOptionsOf(plan, inputs, autoInvestRate);
}
