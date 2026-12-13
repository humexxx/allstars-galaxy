import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { TripDetail } from "@/components/travel/trip-detail";
import { getBaseUrl } from "@/lib/env";
import { requireModulePage } from "@/lib/services/module-access-service";
import { getTripWithRelations } from "@/lib/services/travel-service";
import { listTripMessageCopies } from "@/lib/services/trip-message-service";
import { idSchema } from "@/schemas/common";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  // A malformed id is a missing trip, not a Postgres uuid syntax error (a 500).
  if (!idSchema.safeParse(id).success) return { title: "Trip" };
  const ctx = await requireModulePage("travel");
  const trip = await getTripWithRelations(id, ctx.effectiveUserId);
  if (!trip) return { title: "Trip" };
  return {
    title: trip.title,
    description: trip.description ?? trip.destination ?? undefined,
  };
}

export default async function TripDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!idSchema.safeParse(id).success) notFound();
  const ctx = await requireModulePage("travel");
  const [trip, messageCopies] = await Promise.all([
    getTripWithRelations(id, ctx.effectiveUserId),
    listTripMessageCopies(id, ctx.effectiveUserId),
  ]);
  if (!trip) notFound();

  // Identity comes from the effective context, so an impersonating admin sees
  // the impersonated user marked rather than themselves.
  return (
    <TripDetail
      trip={trip}
      baseUrl={getBaseUrl()}
      messageCopies={messageCopies}
      currentUserEmail={ctx.impersonatedUser?.email ?? ctx.realUser.email ?? null}
      currentUserName={
        ctx.impersonatedUser?.fullName ??
        (ctx.realUser.user_metadata?.full_name as string | undefined) ??
        null
      }
    />
  );
}
