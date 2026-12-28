import { sheetSyncAvailable } from "@/components/finance/sheet/sheet-sync-host";
import { getPlanSheetSetup } from "@/lib/services/plan-sheet-service";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import type { FinancePlanWithLines, Projection, TodayState } from "@/types/finance";
import { idSchema } from "@/schemas/common";

import { PlanEditor } from "@/components/finance/plan-editor";
import { getPortfolioPerformanceData } from "@/lib/services/chart-service";
import { listInvestmentMethods, ownsAnyMethod } from "@/lib/services/investment-method-service";
import { getDisabledModules, requireModulePage } from "@/lib/services/module-access-service";
import { getUserPreferences } from "@/lib/services/user-preferences-service";
import { compareDebtStrategies, projectPlan } from "@/lib/finance/projection";
import { findUserPlanWithLines } from "@/lib/services/finance-plan-service";
import { projectionOptionsFor } from "@/lib/services/finance-projection-inputs";
import {
  calibratePlan,
  getRecentMonthlySnapshots,
  loadCalibratedView,
  preloadPlanInputs,
  type CalibratedView,
} from "@/lib/services/finance-snapshot-service";
import {
  getConfirmationStatus,
  getLastConfirmedDay,
} from "@/lib/services/finance-confirmation-service";
import { getUserPortfolio } from "@/lib/services/portfolio-service";
import { getTradingSummary } from "@/lib/services/trading-journal-service";
import { getRequestTimeZone } from "@/lib/utils/request-today";
import { todayInTimeZone } from "@/lib/utils/date";
import { parsePlanView } from "@/lib/finance/plan-view";
import type { ProjectOptions } from "@/lib/finance/projection";

export const dynamic = "force-dynamic";

/** How far back the chart's past is read: the largest horizon's ~25% past budget. */
const HISTORY_MONTHS = 36;

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ view?: string | string[]; tab?: string | string[]; google?: string | string[] }>;
};

type Ghost = {
  name: string;
  color: string;
  projection: Projection;
  today: TodayState | null;
};

type PlanProjections = {
  /** The calibrated plan (latest confirmation as the opening, on its day):
   *  what every figure on the page projects. The raw `plan` is what the line
   *  and debt editors mutate. */
  view: CalibratedView;
  /** The plan as written (no confirmation applied): the hover fallback for
   *  periods before the calibration start, the chart's past while the plan has
   *  never been confirmed, and the scenario comparison basis. */
  rawPlan: FinancePlanWithLines;
  rawOptions: ProjectOptions;
  /** Scenario overlay: the base plan as its own page shows it. */
  ghost: Ghost | null;
};

async function loadProjections(
  plan: FinancePlanWithLines,
  userId: string,
  now: Date,
  timeZone: string
): Promise<PlanProjections> {
  // A scenario opens on its base plan's as-of day, so an unchanged scenario
  // and its base project identically (see `compareScenario`).
  const basePlan = plan.basedOnPlanId ? await findUserPlanWithLines(plan.basedOnPlanId, userId) : null;
  const baseRaw = basePlan ? calibratePlan(basePlan, null, { timeZone }) : null;
  const calibration = { timeZone, asOfFallback: baseRaw?.asOf ?? null };
  const rawPlan = calibratePlan(plan, null, calibration);

  // Both plans calibrate from the user's confirmations, so the scenario
  // differs from its base only where its lines do.
  const [view, rawOptions, baseView] = await Promise.all([
    loadCalibratedView(plan, userId, now, calibration),
    projectionOptionsFor(rawPlan, userId),
    basePlan ? loadCalibratedView(basePlan, userId, now, { timeZone }) : null,
  ]);
  const ghost =
    basePlan && baseView
      ? {
          name: basePlan.name,
          color: basePlan.color,
          projection: baseView.projection,
          today: baseView.today,
        }
      : null;
  return { view, rawPlan, rawOptions, ghost };
}

/** The live portfolio's recorded value over time: the past of the Portfolio series. */
async function portfolioHistoryOf(userId: string): Promise<{ date: Date; value: number }[]> {
  const portfolio = await getUserPortfolio(userId);
  if (!portfolio) return [];
  const points = await getPortfolioPerformanceData(portfolio.id, "All");
  return points.map((p) => ({ date: new Date(p.date), value: p.value }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  // A non-uuid would reach Postgres as a cast error and a 500.
  if (!idSchema.safeParse(id).success) return { title: "Plan" };
  const ctx = await requireModulePage("plans");
  const plan = await findUserPlanWithLines(id, ctx.effectiveUserId);
  return {
    title: plan ? plan.name : "Plan",
  };
}

export default async function PlanDetailPage({ params, searchParams }: PageProps) {
  const [{ id }, { view: viewParam, tab: tabParam, google: googleParam }] = await Promise.all([
    params,
    searchParams,
  ]);
  if (!idSchema.safeParse(id).success) notFound();
  const ctx = await requireModulePage("plans");
  const userId = ctx.effectiveUserId;
  // A cookie and the access row the gate already read: no round trip.
  const [timeZone, off] = await Promise.all([getRequestTimeZone(), getDisabledModules(userId)]);
  // One "today" for the whole render, in the READER'S time zone (the tz
  // cookie): the current period, the KPIs and the chart all derive from it.
  const now = todayInTimeZone(timeZone);
  const portfolioOn = !off.includes("portfolio");
  // What projecting the plan needs does not depend on it, so it leaves with it.
  preloadPlanInputs(userId, {
    portfolioOn,
    tradingOn: !off.includes("trading"),
    historyMonths: HISTORY_MONTHS,
    today: now,
  });
  const plan = await findUserPlanWithLines(id, userId);
  if (!plan) notFound();

  // Everything below waits only on the plan, so it is one round of reads: the
  // base plan is the single extra hop, and only the projections sit behind it.
  const [
    projections,
    preferences,
    investmentMethods,
    history,
    confirmationDue,
    lastConfirmedDay,
    trading,
    managesMoney,
    portfolioHistory,
    sheetSetup,
  ] = await Promise.all([
    loadProjections(plan, userId, now, timeZone),
    getUserPreferences(userId),
    listInvestmentMethods({ includeDisabled: true }),
    // Real recorded history for the chart's past.
    getRecentMonthlySnapshots(plan, userId, HISTORY_MONTHS, now, plan.confirmationDayOfMonth),
    // Only the main plan is confirmed; the warning beside its chart says when
    // the current period still waits for one.
    plan.isMain ? getConfirmationStatus(plan, userId, now).then((s) => s.isDue) : false,
    getLastConfirmedDay(userId),
    // With the module on, the Trading card shows even before the first
    // trade: an empty journal is the same card at $0.
    off.includes("trading")
      ? null
      : getTradingSummary(userId, timeZone).then(
          (summary) =>
            summary ?? { balance: 0, asOf: now.toISOString().slice(0, 10), monthlyGrowthRate: 0, growthMonths: 0 }
        ),
    portfolioOn ? ownsAnyMethod(userId) : false,
    // Recorded portfolio history feeds the chart's past segment of the
    // portfolio series when the plan includes the portfolio. Calibration
    // never changes `includePortfolio`, so the raw plan answers it.
    plan.includePortfolio && portfolioOn ? portfolioHistoryOf(userId) : [],
    // The Google Sheet card, where spreadsheet checks can run at all.
    sheetSyncAvailable().then((on) => (on ? getPlanSheetSetup(userId, plan.id) : null)),
  ]);
  const { view, rawPlan, rawOptions, ghost } = projections;
  const { baseline, projection, options, today } = view;

  const pastProjection =
    baseline.baselineSource === "plan"
      ? projection
      : projectPlan(rawPlan, rawPlan.incomes, rawPlan.expenses, rawPlan.debts, rawOptions);
  const scenarioBasis = ghost ? projection : null;

  // Strategy comparison, with exactly the options the chart beside it used
  // (portfolio growth included) and the plan's own surplus-to-debts share.
  const comparison =
    baseline.debts.length > 0
      ? compareDebtStrategies(
          baseline,
          baseline.incomes,
          baseline.expenses,
          baseline.debts,
          options
        )
      : null;

  return (
    <section className="flex flex-col gap-6">
      <PlanEditor
        now={now}
        plan={plan}
        baseline={baseline}
        projection={projection}
        pastProjection={pastProjection}
        simulatedPast={baseline.baselineSource === "plan" ? projection : null}
        today={today}
        history={history}
        comparison={comparison}
        investmentMethods={investmentMethods}
        ghost={ghost}
        scenarioBasis={scenarioBasis}
        portfolioHistory={portfolioHistory}
        milestones={preferences.financeMilestones}
        title={plan.name}
        description={
          plan.description ?? "Add income, expenses and debts to refine the projection."
        }
        backHref="/portal/finance/plans"
        confirmationDue={confirmationDue}
        lastConfirmedDay={lastConfirmedDay}
        trading={trading}
        portfolioOn={portfolioOn}
        managesMoney={managesMoney}
        initialView={parsePlanView(viewParam)}
        sheetSetup={sheetSetup}
        googleSignIn={typeof googleParam === "string" ? googleParam : undefined}
        initialTab={tabParam === "settings" ? "settings" : "overview"}
      />
    </section>
  );
}
