"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { TripDetail } from "../trip-detail";
import { reviveTrip, usePendingProposal } from "./pending-preview";

const TRAVEL = "/portal/entertainment/travel-planner";

/**
 * The page of a trip the open proposal would create: the trip page itself,
 * drawn from the preview, every part of it marked as new. Reached only from
 * the assistant. The proposal lives in the chat, so a reload, the back button
 * after it was decided, or a link kept from earlier finds nothing here: the
 * page then goes to the trips list instead of standing empty.
 */
export function NewTripPreview(): React.ReactElement | null {
  const router = useRouter();
  const proposal = usePendingProposal();
  const open = proposal?.previews.find((p) => p.isNew && p.trip) ?? null;
  // Once shown it stays until the page is left: applying or discarding lets
  // the proposal go a moment before the assistant opens the next page, and
  // sending the reader to the list in that moment would fight it.
  const [shown, setShown] = useState(open);
  if (open && open !== shown) setShown(open);
  const preview = open ?? shown;
  const empty = !preview?.trip;
  useEffect(() => {
    if (empty) router.replace(TRAVEL);
  }, [empty, router]);
  if (!preview?.trip) return null;
  return <TripDetail trip={reviveTrip(preview.trip)} baseUrl="" />;
}
