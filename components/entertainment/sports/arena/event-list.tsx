"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronRight } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Mono, Text } from "@/components/ui/typography";
import type { SoloEvent } from "@/lib/sports/arena-solo";
import { formatDayRange, isCalendarDay } from "@/lib/utils/date";
import { cn } from "@/lib/utils";

import { useMatchTime } from "../shared/time-zone-context";

type Side = "upcoming" | "results";

/**
 * A season's races, tournaments or stops: what is on or coming, soonest
 * first, and what is done, latest first, behind the same switch the games
 * use. One with a page of its own is a link to it.
 */
export function EventList({ events, label }: { events: SoloEvent[]; label: string }): React.ReactElement {
  const format = useMatchTime();
  const upcoming = events.filter((e) => e.status !== "completed").sort((a, b) => a.start.localeCompare(b.start));
  const results = events.filter((e) => e.status === "completed").sort((a, b) => b.start.localeCompare(a.start));
  const [side, setSide] = useState<Side>(upcoming.length > 0 ? "upcoming" : "results");
  const list = side === "upcoming" ? upcoming : results;
  const when = (event: SoloEvent): string =>
    isCalendarDay(event.start) ? formatDayRange(event.start, event.end) : format.dayTime(event.start);

  return (
    <div className="flex flex-col gap-4">
      <ToggleGroup
        type="single"
        value={side}
        onValueChange={(next) => next && setSide(next as Side)}
        variant="outline"
        aria-label={`Which ${label.toLowerCase()}`}
        className="w-full sm:w-auto"
      >
        <ToggleGroupItem value="upcoming" className="flex-1 sm:flex-none">
          Upcoming
        </ToggleGroupItem>
        <ToggleGroupItem value="results" className="flex-1 sm:flex-none">
          Results
        </ToggleGroupItem>
      </ToggleGroup>
      {list.length === 0 ? (
        <EmptyState title={side === "upcoming" ? "The season is over" : "Nothing finished yet"} />
      ) : (
        <ul className="grid gap-2 lg:grid-cols-2">
          {list.map((event) => {
            const body = (
              <>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex items-center gap-2">
                    {event.lead && (
                      <span className="shrink-0 text-xs text-muted-foreground">{event.lead}</span>
                    )}
                    {event.status === "live" && <Badge variant="destructive">Live</Badge>}
                  </div>
                  <span className="truncate text-sm font-medium">{event.name}</span>
                  {event.place && <Text className="truncate text-xs text-muted-foreground">{event.place}</Text>}
                  {event.result && <Text className="truncate text-xs">{event.result}</Text>}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Mono className="max-w-28 text-right text-xs text-muted-foreground">{when(event)}</Mono>
                  {event.href && <ChevronRight aria-hidden className="size-4 text-muted-foreground" />}
                </div>
              </>
            );
            const box = "flex h-full min-w-0 items-center gap-3 rounded-xl border bg-card p-3";
            return (
              <li key={event.id} className="min-w-0">
                {event.href ? (
                  <Link
                    href={event.href}
                    className={cn(
                      box,
                      "outline-none transition-colors hover:bg-muted/40 hover:ring-1 hover:ring-foreground/25 focus-visible:ring-3 focus-visible:ring-ring/50"
                    )}
                  >
                    {body}
                  </Link>
                ) : (
                  <div className={box}>{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
