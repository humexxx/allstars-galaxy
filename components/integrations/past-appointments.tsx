"use client";

import { useEffect, useRef, useState } from "react";
import { Scissors } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Eyebrow, Mono, Text } from "@/components/ui/typography";
import { formatSlotHour, prettyBarberName, prettyServiceName } from "@/lib/integrations/format";
import { formatMonthLong } from "@/lib/utils/date";
import { cn } from "@/lib/utils";
import type { PastAppointment } from "@/types/integrations";

/** Visits shown before "Show more": about half a year of haircuts. */
const PREVIEW = 6;

const CANCELLED: Record<NonNullable<PastAppointment["cancelled"]>, string> = {
  "by-you": "Cancelled",
  late: "Cancelled late",
  "by-shop": "Cancelled by the shop",
};

const WEEKDAY = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" });
const DAY_MS = 86_400_000;

const dayNumber = (day: string): number => Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) / DAY_MS;

/** "today", "yesterday", "6 days ago", "3 weeks ago", "2 months ago" */
function ago(days: number): string {
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.round(days / 7)} weeks ago`;
  return `${Math.round(days / 30)} months ago`;
}

/** "every 2 weeks" from the median gap between visits; null with fewer than three. */
function rhythm(days: number[]): string | null {
  if (days.length < 3) return null;
  const gaps = days.slice(0, -1).map((d, i) => d - days[i + 1]).sort((a, b) => a - b);
  const median = gaps[Math.floor(gaps.length / 2)];
  if (median < 10) return `every ${median} days`;
  const weeks = Math.round(median / 7);
  return weeks < 8 ? `every ${weeks} weeks` : `every ${Math.round(median / 30)} months`;
}

function barberLine(appointment: PastAppointment): string | null {
  if (appointment.barber) return `with ${prettyBarberName(appointment.barber)}`;
  return appointment.anyBarber ? "Any barber" : null;
}

type Props = {
  /** Null when the shop's record could not be read this time. */
  appointments: PastAppointment[] | null;
  /** The shop's today, `YYYY-MM-DD`, to say how long ago a visit was. */
  today: string;
  /** Why, when it is something the owner can fix. */
  problem?: string;
};

/** The haircuts the shop has on record that are over, newest first, by month. */
export function PastAppointments({ appointments, today, problem }: Props): React.ReactElement {
  const [all, setAll] = useState(false);
  const firstRevealed = useRef<HTMLLIElement>(null);
  // The button leaves once everything shows; focus goes to the first visit it revealed.
  useEffect(() => {
    if (all) firstRevealed.current?.focus();
  }, [all]);

  if (appointments === null) {
    return (
      <Alert variant="destructive">
        <AlertTitle>The barbershop&apos;s record could not be read</AlertTitle>
        <AlertDescription>{problem ?? "Booking still works. Reload the page to try again."}</AlertDescription>
      </Alert>
    );
  }
  if (appointments.length === 0) {
    return (
      <EmptyState
        icon={Scissors}
        title="No haircuts on record yet"
        description="Each visit shows here the day after it, wherever you booked it."
      />
    );
  }

  const visits = appointments.filter((a) => !a.cancelled);
  const visitDays = visits.map((a) => dayNumber(a.day));
  const last = visits[0];
  const usual = rhythm(visitDays);
  const shown = all ? appointments : appointments.slice(0, PREVIEW);
  const months = shown.reduce<{ month: string; items: { appointment: PastAppointment; index: number }[] }[]>(
    (groups, appointment, index) => {
      const month = appointment.day.slice(0, 7);
      const group = groups.at(-1);
      if (group?.month === month) group.items.push({ appointment, index });
      else groups.push({ month, items: [{ appointment, index }] });
      return groups;
    },
    []
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">Your haircuts</CardTitle>
        <CardDescription>From the barbershop&apos;s own record, wherever you booked them.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <dl className="grid grid-cols-3 gap-3">
          <Stat label="Visits" value={String(visits.length)} />
          <Stat label="Last visit" value={last ? ago(dayNumber(today) - dayNumber(last.day)) : "—"} />
          <Stat label="You go" value={usual ?? "—"} />
        </dl>

        <div className="flex flex-col gap-5">
          {months.map(({ month, items }) => (
            <section key={month} aria-labelledby={`visits-${month}`} className="flex flex-col gap-2">
              <Eyebrow asChild>
                <h3 id={`visits-${month}`}>{formatMonthLong(`${month}-01`)}</h3>
              </Eyebrow>
              <ul className="flex flex-col gap-2">
                {items.map(({ appointment, index }) => {
                  const barber = barberLine(appointment);
                  return (
                    <li
                      key={appointment.id}
                      ref={index === PREVIEW ? firstRevealed : undefined}
                      tabIndex={index === PREVIEW ? -1 : undefined}
                      className={cn(
                        "flex items-center gap-3 rounded-lg p-2 outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        appointment.cancelled && "text-muted-foreground"
                      )}
                    >
                      <span
                        className={cn(
                          "flex size-12 shrink-0 flex-col items-center justify-center rounded-md bg-muted",
                          appointment.cancelled && "bg-transparent ring-1 ring-border"
                        )}
                        aria-hidden="true"
                      >
                        <Text as="span" variant="small" className="leading-none uppercase">
                          {WEEKDAY.format(new Date(`${appointment.day}T00:00:00Z`))}
                        </Text>
                        <Mono className={cn("text-lg leading-tight", appointment.cancelled && "line-through")}>
                          {Number(appointment.day.slice(8, 10))}
                        </Mono>
                      </span>
                      <div className="flex min-w-0 flex-1 flex-col">
                        <Text as="span" weight="medium" className="wrap-anywhere">
                          {appointment.services.map(prettyServiceName).join(", ") || "Appointment"}
                        </Text>
                        <Text as="span" variant="muted">
                          <span className="sr-only">{formatMonthLong(appointment.day)} {Number(appointment.day.slice(8, 10))}, </span>
                          {formatSlotHour(appointment.hour)}
                          {barber ? ` · ${barber}` : ""}
                        </Text>
                      </div>
                      {appointment.cancelled && (
                        <Badge variant="outline" className="shrink-0">
                          {CANCELLED[appointment.cancelled]}
                        </Badge>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>

        {shown.length < appointments.length && (
          <Button variant="outline" size="sm" className="self-start" onClick={() => setAll(true)}>
            Show {appointments.length - shown.length} more
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }): React.ReactElement {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-lg bg-muted/50 p-3">
      <dt>
        <Text as="span" variant="small">
          {label}
        </Text>
      </dt>
      <dd>
        <Text as="span" weight="medium" className="wrap-anywhere">
          {value}
        </Text>
      </dd>
    </div>
  );
}

/** The tab while the shop answers: the three figures, a month, then its visits. */
export function PastAppointmentsSkeleton(): React.ReactElement {
  return (
    <Card aria-hidden="true" data-skeleton-wave>
      <CardHeader>
        <Skeleton className="h-6 w-36 sm:h-7" />
        <Skeleton className="h-5 w-72 max-w-full" />
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <div className="grid grid-cols-3 gap-3">
          {[0, 1, 2].map((n) => (
            <Skeleton key={n} className="h-16 rounded-lg" />
          ))}
        </div>
        <div className="flex flex-col gap-2">
          <Skeleton className="h-4 w-28" />
          {Array.from({ length: 4 }, (_, n) => (
            <div key={n} className="flex items-center gap-3 p-2">
              <Skeleton className="size-12 shrink-0 rounded-md" />
              <div className="flex flex-1 flex-col gap-1">
                <Skeleton className="h-5 w-40 max-w-full" />
                <Skeleton className="h-5 w-28" />
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
