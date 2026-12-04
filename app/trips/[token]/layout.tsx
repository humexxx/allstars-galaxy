import type { ReactNode } from "react";

import { PublicTripShell } from "@/components/travel/public-trip-shell";
import { getPublicTripByToken } from "@/lib/services/travel-service";

/**
 * This layout exists rather than the parent one because the invitation is
 * token-specific — the sign-up prefills the email the link was labelled with,
 * and returns the reader here afterwards. `getPublicTripByToken` is
 * `React.cache`d, so sharing it with the page costs nothing.
 */
export default async function PublicTripLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const view = await getPublicTripByToken(token);
  return (
    <PublicTripShell inviteeEmail={view?.share.inviteeEmail ?? null} path={`/trips/${token}`}>
      {children}
    </PublicTripShell>
  );
}
