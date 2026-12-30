import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { PublicTripViewRenderer } from "@/components/travel/public-trip-view";
import { getBaseUrl } from "@/lib/env";
import { getPublicTripByToken } from "@/lib/services/travel-public-service";
import { formatDayRange } from "@/lib/utils/date";

export const dynamic = "force-dynamic";

type Params = { token: string };

function describeTrip(trip: {
  destination: string | null;
  startDate: string;
  endDate: string | null;
}): string {
  const dateLabel = formatDayRange(trip.startDate, trip.endDate);
  return trip.destination ? `${trip.destination} · ${dateLabel}` : dateLabel;
}

// generateMetadata is what makes link previews render on WhatsApp, X, Slack,
// Telegram, iMessage and Instagram DMs. Crawlers fetch the URL anonymously,
// so this route MUST be reachable without auth and MUST emit OpenGraph +
// Twitter tags on the very first server render (no client hydration needed).
export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { token } = await params;
  const view = await getPublicTripByToken(token);
  if (!view) {
    return {
      title: "Trip not found",
      description: "This share link is no longer available.",
    };
  }
  const { trip } = view;
  const title = trip.title;
  const description = trip.description?.trim()
    ? trip.description.trim().slice(0, 200)
    : `Trip plan — ${describeTrip(trip)}`;
  const baseUrl = getBaseUrl();
  const url = `${baseUrl.replace(/\/$/, "")}/trips/${token}`;
  const images = trip.coverPhotoUrl
    ? [
        {
          url: trip.coverPhotoUrl,
          alt: `${title} cover photo`,
        },
      ]
    : undefined;

  return {
    metadataBase: new URL(baseUrl),
    title,
    description,
    openGraph: {
      title,
      description,
      url,
      siteName: "Allstars Galaxy",
      type: "article",
      images,
    },
    twitter: {
      card: images ? "summary_large_image" : "summary",
      title,
      description,
      images: images?.map((i) => i.url),
    },
    robots: { index: false, follow: false },
  };
}

export default async function PublicTripPage({
  params,
  searchParams,
}: {
  params: Promise<Params>;
  searchParams: Promise<{ set?: string }>;
}) {
  const { token } = await params;
  const { set } = await searchParams;
  // Independent: who is reading does not depend on what the token resolves to.
  // Awaiting them in turn made the session lookup wait out the trip query for
  // no reason. A bad token now costs one wasted session read, which is the
  // rare case and the cheap one.
  // `React.cache` means the layout above already paid for this.
  const view = await getPublicTripByToken(token);
  if (!view) notFound();

  // The way back to the set is only for a reader who came from it. This
  // trip's link is also listed in its own share dialog and can be sent alone:
  // whoever holds only this one must not be handed the other trips, on the
  // page or in what the page ships to the browser.
  const bundleToken = set !== undefined && set === view.share.bundleToken ? set : null;
  view.share = { ...view.share, bundleToken: null };
  return (
    <>
      {bundleToken && (
        <Link
          href={`/trips/set/${bundleToken}`}
          className="inline-flex items-center gap-1.5 self-start rounded-sm text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft aria-hidden className="size-4" />
          All the trips in this link
        </Link>
      )}
      <PublicTripViewRenderer view={view} />
    </>
  );
}
