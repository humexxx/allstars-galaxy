"use client";

import { cn } from "@/lib/utils";
import dynamic from "next/dynamic";
import { useState, type ReactNode } from "react";
import { CalendarDays, List as ListIcon } from "lucide-react";

import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { SharedCalendarTrip } from "@/types/travel";

// The calendar is the planner's, dialogs and all, and a recipient opens the
// list first: it is fetched when the Calendar reading is asked for.
const SharedTripCalendar = dynamic(
  () => import("./trip-calendar").then((mod) => mod.SharedTripCalendar),
  { loading: () => <Skeleton className="h-96 w-full" /> }
);

/** Light-on-dark segments: the track sits on a photograph, not on the page. */
const BANNER_SEGMENT =
  // `flex-none`: equal halves gave "Calendar" the width of "List".
  // The `dark:` step too: the segment's own `dark:data-[state=on]:bg-input/30`
  // outranks a plain on-state, and in the dark theme the chosen view was dark
  // text on a dark chip — the switcher looked like it had nothing selected.
  "flex-none text-white/70 hover:text-white data-[state=on]:bg-white data-[state=on]:text-black dark:data-[state=on]:bg-white";

/**
 * The same two readings the planner offers, on a link that grants neither.
 *
 * It owns the page's layout rather than a slot inside it because the switcher
 * sits on the banner while the thing it switches sits below the grid — one
 * piece of state across two parts of the page, so the parts come in as slots.
 *
 * The list arrives already rendered from the server: it is the one a
 * recipient wants first and the one preview cards and crawlers see. The
 * calendar only mounts once it is asked for.
 */
export function PublicTripViews({
  banner,
  list,
  aside,
  calendar,
  viewerName,
}: {
  banner: ReactNode;
  list: ReactNode;
  aside: ReactNode;
  calendar: SharedCalendarTrip;
  viewerName: string | null;
}) {
  const [view, setView] = useState<"list" | "calendar">("list");

  return (
    <article className="flex flex-col gap-6">
      {/* The negative margin is here rather than on the banner itself: this is
          the positioning context for the view switcher below, and the two have
          to share an edge or the switcher floats 16px inside the photograph. */}
      <div className="relative -mx-4 sm:mx-0">
        {banner}
        {/* On the banner, opposite the total. Dark and ringed like the pill,
            for the same reason: the photograph underneath is unknown, and a
            light control over a beach is a control nobody can see. */}
        <div className="absolute right-4 top-4 z-10 sm:right-6 sm:top-6">
          {/* A segmented control, not Tabs: the two readings render into
              the same column below, so there are no panels to own. */}
          <ToggleGroup
            type="single"
            value={view}
            onValueChange={(v) => v && setView(v as "list" | "calendar")}
            aria-label="View"
            className="bg-black/70 ring-1 ring-white/15 backdrop-blur-sm"
          >
            <ToggleGroupItem
              value="list"
              aria-label="List"
              className={BANNER_SEGMENT}
            >
              <ListIcon />
              <span className="hidden sm:inline">List</span>
            </ToggleGroupItem>
            <ToggleGroupItem
              value="calendar"
              aria-label="Calendar"
              className={BANNER_SEGMENT}
            >
              <CalendarDays />
              <span className="hidden sm:inline">Calendar</span>
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      </div>

      {/* Two columns only when there is something for the second. */}
      <div className={cn("grid gap-6", aside && "md:grid-cols-[3fr_2fr] lg:grid-cols-[5fr_3fr]")}>
        <div className="flex min-w-0 flex-col gap-6">
          {view === "list" ? (
            list
          ) : (
            <SharedTripCalendar trip={calendar} viewerName={viewerName} />
          )}
        </div>
        {/* Sticky like the planner's: the money stays beside the days. */}
        {aside && (
          <div className="flex min-w-0 flex-col gap-6 md:sticky md:top-6 md:self-start">{aside}</div>
        )}
      </div>
    </article>
  );
}
