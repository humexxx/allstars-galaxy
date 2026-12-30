import { PhoneHeader } from "@/components/portal/phone-header";
import type { Metadata } from "next";
import Link from "next/link";
import { GitCompareArrows } from "lucide-react";

import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/portal/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { CompareView } from "@/components/finance/compare-view";

import { isModuleEnabled, requireModulePage } from "@/lib/services/module-access-service";
import { planRowOf } from "@/lib/finance/plan-row";
import { listUserPlansWithLines } from "@/lib/services/finance-plan-service";
import { loadPlanOverviews, OVERVIEW_HISTORY_MONTHS, preloadPlanInputs } from "@/lib/services/finance-snapshot-service";
import { getRequestTimeZone } from "@/lib/utils/request-today";
import { todayInTimeZone } from "@/lib/utils/date";

export const metadata: Metadata = {
  title: "Compare plans",
};

export const dynamic = "force-dynamic";

const BACK = { href: "/portal/finance/plans", label: "Plans" };

export default async function ComparePlansPage() {
  const ctx = await requireModulePage("plans");
  const [timeZone, portfolioOn, tradingOn] = await Promise.all([
    getRequestTimeZone(),
    isModuleEnabled(ctx.effectiveUserId, "portfolio"),
    isModuleEnabled(ctx.effectiveUserId, "trading"),
  ]);
  const today = todayInTimeZone(timeZone);
  preloadPlanInputs(ctx.effectiveUserId, {
    portfolioOn,
    tradingOn,
    historyMonths: OVERVIEW_HISTORY_MONTHS,
    today,
  });
  const plans = await listUserPlansWithLines(ctx.effectiveUserId);

  if (plans.length < 2) {
    return (
      <section className="flex flex-col gap-6">
        <PhoneHeader back={BACK} title="Compare plans" heading />
        <PageHeader
          className="max-md:hidden"
          back={BACK}
          title="Compare plans"
          description="Stack scenarios side by side."
        />
        <EmptyState
          variant="card"
          icon={GitCompareArrows}
          title="Need at least two plans"
          description="Create another plan to start comparing scenarios."
          action={
            <Button asChild>
              <Link href="/portal/finance/plans/new">New plan</Link>
            </Button>
          }
        />
      </section>
    );
  }

  // Calibrated like every other surface (latest confirmation, fixed end
  // date, the reader's today) — the compare page used to show the raw plans.
  const overviews = await loadPlanOverviews(plans, ctx.effectiveUserId, today, timeZone);

  return (
    <section className="flex flex-col gap-6">
      <PhoneHeader back={BACK} title="Compare plans" heading />
      <PageHeader
        className="max-md:hidden"
        back={BACK}
        title="Compare plans"
        description="See every plan’s projection in the same chart."
      />
      <CompareView
        plans={overviews.map((o) => ({
          plan: planRowOf(o.plan),
          timeline: o.timeline,
          summary: o.summary,
          ending: {
            savings: o.projection.endingSavings,
            investments: o.projection.endingInvestments,
            portfolio: o.projection.months.at(-1)?.portfolioValue ?? 0,
            debt: o.projection.endingDebt,
            netWorth: o.projection.endingNetWorth,
          },
        }))}
        today={today}
      />
    </section>
  );
}
