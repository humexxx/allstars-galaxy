import type { Metadata } from "next";

import { VideosView } from "@/components/videos/videos-view";
import { requireModulePage } from "@/lib/services/module-access-service";
import { getVideosOverview } from "@/lib/services/video-packs-service";
import { getRequestTodayIso } from "@/lib/utils/request-today";

export const metadata: Metadata = { title: "Videos" };

type Props = { searchParams: Promise<{ play?: string | string[] }> };

export default async function VideosPage({ searchParams }: Props): Promise<React.ReactElement> {
  const ctx = await requireModulePage("videos");
  const [overview, today] = await Promise.all([getVideosOverview(ctx.effectiveUserId), getRequestTodayIso()]);
  const { play } = await searchParams;
  return <VideosView overview={overview} today={today} play={typeof play === "string" ? play : undefined} />;
}
