import { PhoneHeader } from "@/components/portal/phone-header";
import type { Metadata } from "next";
import Link from "next/link";
import { GitCompareArrows } from "lucide-react";

import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/portal/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { CompareView } from "@/components/finance/compare-view";

import { requireModulePage } from "@/lib/services/module-access-service";
import { listUserPlansWithLines } from "@/lib/services/finance-plan-service";
import { loadPlanOverviews } from "@/lib/services/finance-snapshot-service";
import { getRequestTimeZone } from "@/lib/utils/request-today";
import { todayInTimeZone } from "@/lib/utils/date";

export const metadata: Metadata = {
  title: "Compare plans",
};

export const dynamic = "force-dynamic";

const BACK = { href: "/portal/finance/plans", label: "Plans" };

export default async function ComparePlansPage() {
  const ctx = await requireModulePage("plans");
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
  const timeZone = await getRequestTimeZone();
  const today = todayInTimeZone(timeZone);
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
          plan: o.plan,
          projection: o.projection,
          timeline: o.timeline,
          summary: o.summary,
        }))}
        today={today}
      />
    </section>
  );
}
