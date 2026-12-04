import type { ReactNode } from "react";

import { PublicTripShell } from "@/components/travel/public-trip-shell";
import { getPublicTripBundle } from "@/lib/services/trip-share-bundle-service";
import { shareTokenSchema } from "@/schemas/travel";

/** The bar over a set of trips: the same one a single trip's link has. `getPublicTripBundle` is cached, so the page pays nothing more. */
export default async function PublicTripBundleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const bundle = shareTokenSchema.safeParse(token).success ? await getPublicTripBundle(token) : null;
  return (
    <PublicTripShell inviteeEmail={bundle?.inviteeEmail ?? null} path={`/trips/set/${token}`}>
      {children}
    </PublicTripShell>
  );
}
