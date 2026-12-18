import type { Metadata } from "next";

import { VideosView } from "@/components/videos/videos-view";
import { requireModulePage } from "@/lib/services/module-access-service";
import { getVideosOverview } from "@/lib/services/video-packs-service";
import { getRequestTodayIso } from "@/lib/utils/request-today";

export const metadata: Metadata = { title: "Videos" };

export default async function VideosPage(): Promise<React.ReactElement> {
  const ctx = await requireModulePage("videos");
  const [overview, today] = await Promise.all([getVideosOverview(ctx.effectiveUserId), getRequestTodayIso()]);
  return <VideosView overview={overview} today={today} />;
}
