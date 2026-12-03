import type { Metadata } from "next";
import { Suspense } from "react";

import { PortalPageContainer } from "@/components/portal/page-container";
import { DashboardCardSkeleton } from "@/components/portal/dashboard-card-skeleton";
import { DASHBOARD_GRID, DASHBOARD_SECTION } from "@/components/portal/dashboard-layout";
import { DashboardSportCardSkeleton } from "@/components/entertainment/sports/dashboard-sport-card-skeleton";
import { DashboardFinanceCard } from "@/components/finance/dashboard-finance-card";
import { DashboardConfirmationHost } from "@/components/finance/dashboard-confirmation-host";
import { DashboardSportCards } from "@/components/entertainment/sports/dashboard-sport-cards";
import { DashboardTravelCard } from "@/components/travel/dashboard-travel-card";
import { DashboardProductivityCard } from "@/components/productivity/dashboard-productivity-card";
import { Heading } from "@/components/ui/typography";
import { requireEffectiveContext, type EffectiveContext } from "@/lib/services/impersonation";
import { getRequestTimeZone } from "@/lib/utils/request-today";
import { getDisabledModules } from "@/lib/services/module-access-service";

export const metadata: Metadata = {
  title: "Dashboard",
  description: "Your investment dashboard",
};

export const dynamic = "force-dynamic";

function firstName(ctx: EffectiveContext): string | null {
  const full = ctx.impersonatedUser
    ? ctx.impersonatedUser.fullName
    : (ctx.realUser.user_metadata.full_name as string | undefined);
  return full?.trim().split(/\s+/)[0] || null;
}

function greeting(timeZone: string, name: string | null, now: Date = new Date()): string {
  const hour = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone }).format(now));
  const part = hour < 5 ? "Good evening" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  return name ? `${part}, ${name}` : part;
}

/**
 * Every card resolves its own data, and the sports ones wait on third-party
 * APIs. Each sits in its own Suspense boundary so the shell and the fast cards
 * stream in immediately, and one slow feed only delays its own card. A card
 * whose module an admin turned off for the account is not drawn.
 */
export default async function PortalPage() {
  const ctx = await requireEffectiveContext();
  const userId = ctx.effectiveUserId;
  const off = new Set(await getDisabledModules(userId));

  return (
    <PortalPageContainer>
      <section className={DASHBOARD_SECTION}>
        {/* One line, the page's h1: who it is for and what part of the day
            it is, in the reader's own zone. */}
        <Heading level="title" as="h1">{greeting(await getRequestTimeZone(), firstName(ctx))}</Heading>
        <div className={DASHBOARD_GRID}>
          {!off.has("plans") && (
            <Suspense fallback={<DashboardCardSkeleton rail={5} />}>
              <DashboardFinanceCard userId={userId} />
            </Suspense>
          )}
          {/* The card is the day's board; its habits ride along. */}
          {!off.has("board") && (
            <Suspense fallback={<DashboardCardSkeleton board />}>
              <DashboardProductivityCard userId={userId} />
            </Suspense>
          )}
          {!off.has("travel") && (
            <Suspense fallback={<DashboardCardSkeleton trips />}>
              <DashboardTravelCard userId={userId} />
            </Suspense>
          )}
          {/* Two sport cards, a row: the favourites are not known yet. */}
          {!off.has("sports") && (
            <Suspense
              fallback={
                <>
                  <DashboardSportCardSkeleton />
                  <DashboardSportCardSkeleton />
                </>
              }
            >
              <DashboardSportCards userId={userId} />
            </Suspense>
          )}
        </div>
        {!off.has("plans") && (
          <Suspense fallback={null}>
            <DashboardConfirmationHost userId={userId} />
          </Suspense>
        )}
      </section>
    </PortalPageContainer>
  );
}
