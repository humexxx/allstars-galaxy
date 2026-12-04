import { MapPin } from "lucide-react";

import { Mono } from "@/components/ui/typography";
import type { AreaState } from "@/lib/travel/map";
import { cn } from "@/lib/utils";
import { formatDayRange, formatShortDay } from "@/lib/utils/date";
import type { TravelMapTrip, TravelMapVisit } from "@/types/travel";

import { CategoryIcon } from "../category";

import { STATE_DOT, STATE_LABEL, tripCount, visitWhen } from "./map-style";

const SUMMARY_TRIPS = 3;

/** The trip a reader is most likely asking about first: one under way, then the planned, then the latest past. */
export function byRelevance(trips: TravelMapTrip[]): TravelMapTrip[] {
  return [
    ...trips.filter((t) => t.state === "current"),
    ...trips.filter((t) => t.state === "upcoming"),
    ...trips.filter((t) => t.state === "past").reverse(),
  ];
}

/** What a country or a region answers when rested on: its trips, and the start of the first one's itinerary. */
export function AreaSummary({
  name,
  flag,
  state,
  trips,
  visits = [],
  hint,
}: {
  name: string;
  flag: string;
  state: AreaState;
  /** Earliest first, as the map holds them. */
  trips: TravelMapTrip[];
  /** Visits logged here outside any trip. */
  visits?: TravelMapVisit[];
  hint: string | null;
}): React.ReactElement {
  const ordered = byRelevance(trips);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <span className="truncate text-sm font-medium">
          {flag && <span aria-hidden>{flag} </span>}
          {name}
        </span>
        {state && (
          <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
            <span aria-hidden className={cn("size-2 rounded-sm", STATE_DOT[state])} />
            {STATE_LABEL[state]}
          </span>
        )}
      </div>
      {ordered.length === 0 && visits.length === 0 && (
        <span className="text-xs text-muted-foreground">No trips here yet</span>
      )}
      {ordered.slice(0, SUMMARY_TRIPS).map((trip, n) => (
        <div key={trip.id} className="flex flex-col gap-1 border-t pt-2">
          <span className="flex items-center gap-1.5 text-xs font-medium">
            <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: trip.color }} />
            <span className="truncate">{trip.title}</span>
          </span>
          <span className="text-xs text-muted-foreground">
            {formatDayRange(trip.startDate, trip.endDate)}
            {trip.state === "current" && " · there now"}
          </span>
          {n === 0 && trip.highlights.length > 0 && (
            <ul className="mt-1 flex flex-col gap-1">
              {trip.highlights.map((item, i) => (
                <li key={i} className="flex items-center gap-2 text-xs">
                  <CategoryIcon category={item.category} className="size-5 [&_svg]:size-3" />
                  <span className="min-w-0 flex-1 truncate">{item.title}</span>
                  {item.on && <Mono className="shrink-0 text-2xs text-muted-foreground">{formatShortDay(item.on)}</Mono>}
                </li>
              ))}
              {trip.more > 0 && <li className="text-2xs text-muted-foreground">and {trip.more} more on the itinerary</li>}
            </ul>
          )}
        </div>
      ))}
      {ordered.length > SUMMARY_TRIPS && (
        <span className="text-2xs text-muted-foreground">and {tripCount(ordered.length - SUMMARY_TRIPS)} more</span>
      )}
      {visits.slice(0, SUMMARY_TRIPS).map((visit) => (
        <div key={visit.id} className="flex flex-col gap-0.5 border-t pt-2">
          <span className="flex items-center gap-1.5 text-xs font-medium">
            <MapPin aria-hidden className="size-3 shrink-0 text-muted-foreground" />
            <span className="truncate">{visit.place}</span>
          </span>
          <span className="text-xs text-muted-foreground">{visitWhen(visit) ?? "Been there"}</span>
          {visit.note && <span className="line-clamp-2 text-xs text-muted-foreground">{visit.note}</span>}
        </div>
      ))}
      {visits.length > SUMMARY_TRIPS && (
        <span className="text-2xs text-muted-foreground">and {visits.length - SUMMARY_TRIPS} more logged</span>
      )}
      {hint && <span className="text-2xs text-muted-foreground">{hint}</span>}
    </div>
  );
}
