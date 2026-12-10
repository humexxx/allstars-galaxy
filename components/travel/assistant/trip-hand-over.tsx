"use client";

import type { ReactNode } from "react";
import { useParams } from "next/navigation";

import { TripDetail } from "../trip-detail";
import { reviveTrip, useTripHandOver } from "./pending-preview";

/**
 * The trip page's loading state: its skeleton, except for a trip the assistant
 * created a moment ago, which stays on screen as it was previewed until the
 * saved one replaces it.
 */
export function TripHandOver({ children }: { children: ReactNode }): ReactNode {
  const { id } = useParams<{ id?: string }>();
  const trip = useTripHandOver(id);
  return trip ? <TripDetail trip={reviveTrip(trip)} baseUrl="" /> : children;
}
