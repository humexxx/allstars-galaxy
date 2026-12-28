import { Text } from "@/components/ui/typography";
import { PhoneHeader } from "@/components/portal/phone-header";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Route } from "lucide-react";

import { PageHeader } from "@/components/portal/page-header";
import { CreateRoadPathButton } from "@/components/productivity/road-paths/create-road-path-button";
import { RoadPathDetail } from "@/components/productivity/road-paths/road-path-detail";
import { RoadPathMenu } from "@/components/productivity/road-paths/road-path-menu";
import { RoadPathDetailSkeleton } from "@/components/productivity/road-paths/road-path-detail-skeleton";
import { RoadPathsView } from "@/components/productivity/road-paths/road-paths-view";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { requireModulePage } from "@/lib/services/module-access-service";
import { getRoadPathDetail, getUserRoadPaths } from "@/lib/services/road-path-service";
import { idSchema } from "@/schemas/common";
import { getRequestTimeZone, getRequestTodayIso } from "@/lib/utils/request-today";
import { ThumbBar } from "@/components/portal/thumb-bar";

export const metadata: Metadata = {
  title: "Road Paths",
  description: "Habits on the days you choose, with a streak and a calendar",
};

const LIST_HREF = "/portal/productivity/road-paths";

/**
 * The open path lives in the URL (`?path=`), not in component state: Back
 * returns to the list, a refresh keeps the detail, and it can be linked to.
 * It is read here on the server, so the detail arrives with the page and the
 * actions' `revalidatePath` keeps it current — no client fetch, no refresh.
 */
export default async function RoadPathsPage({
  searchParams,
}: {
  searchParams: Promise<{ path?: string }>;
}) {
  const { path } = await searchParams;

  if (path) {
    // Keyed on the id so opening another path shows the skeleton again
    // instead of the previous path's figures.
    return (
      <Suspense key={path} fallback={<RoadPathDetailSkeleton />}>
        <RoadPathDetailScreen id={path} />
      </Suspense>
    );
  }

  const ctx = await requireModulePage("road-paths");
  const [roadPaths, timeZone, today] = await Promise.all([
    getUserRoadPaths(ctx.effectiveUserId),
    getRequestTimeZone(),
    getRequestTodayIso(),
  ]);

  return (
    <>
      <PageHeader
        title="Road paths"
        actions={
          roadPaths.length > 0 ? (
            <ThumbBar>
              <CreateRoadPathButton />
            </ThumbBar>
          ) : undefined
        }
      />
      {roadPaths.length === 0 ? (
        <EmptyState
          variant="card"
          icon={Route}
          title="No road paths yet"
          description="Pick a habit and the days it repeats on — it shows up on your board by itself."
          action={<CreateRoadPathButton />}
        />
      ) : (
        <RoadPathsView roadPaths={roadPaths} today={today} timeZone={timeZone} />
      )}
    </>
  );
}

async function RoadPathDetailScreen({ id }: { id: string }) {
  const ctx = await requireModulePage("road-paths");
  const [timeZone, today] = await Promise.all([getRequestTimeZone(), getRequestTodayIso()]);
  const detail = idSchema.safeParse(id).success
    ? await getRoadPathDetail(id, ctx.effectiveUserId, today, timeZone)
    : null;

  // Deleted, or somebody else's link.
  if (!detail) {
    return (
      <EmptyState
        variant="card"
        icon={Route}
        title="Road path not found"
        description="It may have been deleted."
        action={
          <Button variant="outline" asChild>
            <Link href={LIST_HREF}>Back to all road paths</Link>
          </Button>
        }
      />
    );
  }

  return (
    <>
      <PhoneHeader back={{ href: LIST_HREF, label: "Road paths" }} title={detail.roadPath.title} heading>
        <RoadPathMenu roadPath={detail.roadPath} variant="phone" afterDeleteHref={LIST_HREF} />
      </PhoneHeader>
      {detail.roadPath.description && (
        <Text variant="muted" className="md:hidden">{detail.roadPath.description}</Text>
      )}
      <PageHeader
        className="max-md:hidden"
        back={{ href: LIST_HREF, label: "Road paths" }}
        title={detail.roadPath.title}
        description={detail.roadPath.description ?? undefined}
        actions={
          <RoadPathMenu roadPath={detail.roadPath} variant="header" afterDeleteHref={LIST_HREF} />
        }
      />
      <RoadPathDetail detail={detail} today={today} timeZone={timeZone} />
    </>
  );
}
