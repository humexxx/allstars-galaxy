import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PublicBundleView } from "@/components/travel/public-bundle-view";
import { getBaseUrl } from "@/lib/env";
import { getPublicTripBundle } from "@/lib/services/trip-share-bundle-service";
import { shareTokenSchema } from "@/schemas/travel";

export const dynamic = "force-dynamic";

type Params = { token: string };

/** Null for a token no link could have: no query is spent on it. */
async function bundleFor(params: Promise<Params>): Promise<Awaited<ReturnType<typeof getPublicTripBundle>>> {
  const { token } = await params;
  return shareTokenSchema.safeParse(token).success ? getPublicTripBundle(token) : null;
}

// Reachable without auth and described on the first render, like a single
// trip's link: the chat apps fetch it anonymously for the preview.
export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const bundle = await bundleFor(params);
  if (!bundle) {
    return { title: "Trips not found", description: "This share link is no longer available." };
  }
  const { token } = await params;
  const title = bundle.memberName ? `${bundle.memberName}'s trips` : "Trips shared with you";
  const description = bundle.trips.map((trip) => trip.title).join(" · ").slice(0, 200);
  const baseUrl = getBaseUrl();
  const cover = bundle.trips.find((trip) => trip.coverPhotoUrl)?.coverPhotoUrl;
  const images = cover ? [{ url: cover, alt: `${title} cover photo` }] : undefined;
  return {
    metadataBase: new URL(baseUrl),
    title,
    description,
    openGraph: {
      title,
      description,
      url: `${baseUrl.replace(/\/$/, "")}/trips/set/${token}`,
      siteName: "Allstars Galaxy",
      type: "article",
      images,
    },
    twitter: { card: images ? "summary_large_image" : "summary", title, description, images: images?.map((i) => i.url) },
    robots: { index: false, follow: false },
  };
}

export default async function PublicTripBundlePage({ params }: { params: Promise<Params> }) {
  const [bundle, { token }] = await Promise.all([bundleFor(params), params]);
  if (!bundle) notFound();
  return <PublicBundleView bundle={bundle} token={token} />;
}
