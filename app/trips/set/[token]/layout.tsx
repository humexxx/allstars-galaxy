import type { ReactNode } from "react";

import { PublicTripShell } from "@/components/travel/public-trip-shell";
import { getPublicTripBundle } from "@/lib/services/trip-share-bundle-service";
import { shareTokenSchema } from "@/schemas/travel";

/**
 * The bar over a set of trips: the same one a single trip's link has.
 * `getPublicTripBundle` is cached, so the page pays nothing more. The bar's
 * buttons read it, not the layout, which would hold `loading.tsx` back.
 */
export default async function PublicTripBundleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ token: string }>;
}): Promise<React.ReactElement> {
  const { token } = await params;
  const loadInviteeEmail = async (): Promise<string | null> =>
    shareTokenSchema.safeParse(token).success
      ? ((await getPublicTripBundle(token))?.inviteeEmail ?? null)
      : null;
  return (
    <PublicTripShell loadInviteeEmail={loadInviteeEmail} path={`/trips/set/${token}`}>
      {children}
    </PublicTripShell>
  );
}
