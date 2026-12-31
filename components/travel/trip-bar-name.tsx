"use client";

import type { RefObject } from "react";

import { useUnderPhoneBar } from "@/hooks/use-under-phone-bar";
import { cn } from "@/lib/utils";

/**
 * The trip's name in a phone's top bar, shown once the banner's own has gone
 * under it. Faded rather than removed, so the buttons beside it stay put; and
 * a component of its own, so the turn does not draw the itinerary again.
 */
export function TripBarName({
  titleRef,
  children,
}: {
  titleRef: RefObject<HTMLElement | null>;
  children: string;
}): React.ReactElement {
  const shown = useUnderPhoneBar(titleRef);
  return (
    // Its own block: truncated by the bar, a hidden long name left its "…" behind.
    <span className={cn("block truncate transition-opacity duration-200", !shown && "opacity-0")}>{children}</span>
  );
}
