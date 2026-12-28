import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/portal/page-header";
import { PlansWorkspace } from "@/components/finance/plans-workspace";
import { sheetSyncAvailable } from "@/components/finance/sheet/sheet-sync-host";
import { listPlanSheets } from "@/lib/services/plan-sheet-service";
import type { PlanSummary } from "@/types/finance";
import type { PlanTimeline } from "@/lib/finance/chart-series";

import { isModuleEnabled, requireModulePage } from "@/lib/services/module-access-service";
import { ensureDefaultPlanLogged } from "@/lib/services/finance-default-plan";
import { planRowOf } from "@/lib/finance/plan-row";
import { listUserPlansWithLines } from "@/lib/services/finance-plan-service";
import { getLastConfirmedDay } from "@/lib/services/finance-confirmation-service";
import { loadPlanOverviews, OVERVIEW_HISTORY_MONTHS, preloadPlanInputs } from "@/lib/services/finance-snapshot-service";
import { getRequestTimeZone, readRequestTimeZone } from "@/lib/utils/request-today";
import { todayInTimeZone } from "@/lib/utils/date";
import { ThumbBar } from "@/components/portal/thumb-bar";

export const metadata: Metadata = {
  title: "Plans",
  description: "Compare scenarios for your personal finances",
};

export const dynamic = "force-dynamic";

export default async function FinancePlansPage() {
  const ctx = await requireModulePage("plans");
  const [timeZone, portfolioOn, tradingOn] = await Promise.all([
    getRequestTimeZone(),
    isModuleEnabled(ctx.effectiveUserId, "portfolio"),
    isModuleEnabled(ctx.effectiveUserId, "trading"),
  ]);
  const today = todayInTimeZone(timeZone);
  // What projecting the plans needs does not depend on them: it leaves with
  // them, and `loadPlanOverviews` finds it already on its way.
  preloadPlanInputs(ctx.effectiveUserId, {
    portfolioOn,
    tradingOn,
    historyMonths: OVERVIEW_HISTORY_MONTHS,
    today,
  });
  // Every account has a plan: one without gets its empty default, once the
  // reader's zone is known (it dates the plan). Only an empty list asks: the
  // check used to run before every read of the list, a round trip to the
  // database that every visit after the first waited on for nothing.
  const [knownZone, listed, lastConfirmedDay, sheetList, canAttachSheet] = await Promise.all([
    readRequestTimeZone(),
    listUserPlansWithLines(ctx.effectiveUserId),
    getLastConfirmedDay(ctx.effectiveUserId),
    listPlanSheets(ctx.effectiveUserId),
    sheetSyncAvailable(),
  ]);
  let plans = listed;
  if (plans.length === 0 && knownZone) {
    // The list read is memoised for this render, so asking it again answers
    // the same empty list: the plan just made is used as it came back.
    const made = await ensureDefaultPlanLogged(ctx.effectiveUserId, todayInTimeZone(knownZone));
    if (made) plans = [{ ...made, incomes: [], expenses: [], debts: [], overrides: [] }];
  }

  // Every plan calibrated and projected exactly as its own page does it
  // (latest confirmation, fixed end date, the reader's today), so the rail's
  // figures and the chart match what the plan page shows.
  const overviews = await loadPlanOverviews(plans, ctx.effectiveUserId, today, timeZone);
  const summaries: Record<string, PlanSummary> = Object.fromEntries(
    overviews.map((o) => [o.plan.id, o.summary])
  );
  const timelines: Record<string, PlanTimeline> = Object.fromEntries(
    overviews.map((o) => [o.plan.id, o.timeline])
  );

  return (
    <section className="flex flex-col gap-6">
      <PageHeader
        title="Plans"
        actions={
          <ThumbBar>
            <Button asChild>
              <Link href="/portal/finance/plans/new">
                <Plus />
                New plan
              </Link>
            </Button>
          </ThumbBar>
        }
      />

      {/* None, one or twenty: the workspace is the same surface. A single
          plan still gets its projection curve, and the rail grows into a real
          comparison as scenarios are added. */}
      <PlansWorkspace
        plans={plans.map(planRowOf)}
        summaries={summaries}
        timelines={timelines}
        today={today}
        lastConfirmedDay={lastConfirmedDay}
        sheets={Object.fromEntries(sheetList.map((sheet) => [sheet.planId, sheet]))}
        canAttachSheet={canAttachSheet}
      />
    </section>
  );
}
