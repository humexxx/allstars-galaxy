import type { ReactNode } from "react";

import { PublicTripShell } from "@/components/travel/public-trip-shell";
import { getPublicTripByToken } from "@/lib/services/travel-public-service";

/**
 * This layout exists rather than the parent one because the invitation is
 * token-specific — the sign-up prefills the email the link was labelled with,
 * and returns the reader here afterwards. `getPublicTripByToken` is
 * `React.cache`d, so sharing it with the page costs nothing.
 *
 * The trip is read by the bar's buttons, not here: a layout that waited for
 * it would sit above `loading.tsx` and keep the skeleton from painting.
 */
export default async function PublicTripLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ token: string }>;
}): Promise<React.ReactElement> {
  const { token } = await params;
  const loadInviteeEmail = async (): Promise<string | null> =>
    (await getPublicTripByToken(token))?.share.inviteeEmail ?? null;
  return (
    <PublicTripShell loadInviteeEmail={loadInviteeEmail} path={`/trips/${token}`}>
      {children}
    </PublicTripShell>
  );
}
