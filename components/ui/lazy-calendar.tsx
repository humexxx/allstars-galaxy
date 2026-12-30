"use client";

import dynamic from "next/dynamic";
import type { ComponentProps, ComponentType } from "react";

import type { Calendar } from "@/components/ui/calendar";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";

type CalendarProps = ComponentProps<typeof Calendar>;

const DAYS = 7;
/** Most months take five rows, and the popover holds still for those. */
const WEEKS = 5;

/** A month as `Calendar` draws it: caption, weekdays, weeks, at the same sizes. */
function CalendarSkeleton(): React.ReactElement {
  return (
    <div role="status" aria-label="Loading the calendar" className="flex w-62 flex-col gap-4 p-3">
      <div className="flex h-8 items-center justify-center">
        <Skeleton className="h-4 w-28" />
      </div>
      <div className="flex flex-col">
        <div className="flex h-4 items-center">
          {Array.from({ length: DAYS }, (_, day) => (
            <div key={day} className="flex w-8 justify-center">
              <Skeleton className="h-3 w-4" />
            </div>
          ))}
        </div>
        {Array.from({ length: WEEKS }, (_, week) => (
          <div key={week} className="mt-2 flex">
            {Array.from({ length: DAYS }, (_, day) => (
              <div key={day} className="flex size-8 items-center justify-center">
                <Skeleton className="size-6" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function CalendarFailed(): React.ReactElement {
  return (
    <Text role="alert" variant="small" className="w-62 p-3">
      Couldn&apos;t load the calendar. Reload the page and try again.
    </Text>
  );
}

const loadCalendar = () => import("@/components/ui/calendar");

/** Fetches the calendar ahead of the popover that will show it. */
export function preloadCalendar(): void {
  void loadCalendar().catch(() => undefined);
}

/**
 * `Calendar` for a popover: react-day-picker arrives when a date field is
 * about to open, not with every page that has one. A failed fetch says so in
 * the popover; thrown, it would replace the page with its error boundary.
 */
export const LazyCalendar: ComponentType<CalendarProps> = dynamic<CalendarProps>(
  () =>
    loadCalendar().then(
      (mod): ComponentType<CalendarProps> => mod.Calendar,
      () => CalendarFailed
    ),
  { ssr: false, loading: CalendarSkeleton }
);
