"use client";

import { useEffect, useRef, useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";
import { formatSlotHour, prettyBarberName, prettyServiceName } from "@/lib/integrations/format";
import { formatWeekdayDayYear } from "@/lib/utils/date";
import type { PastAppointment } from "@/types/integrations";

/** Rows shown before "Show all": about half a year of haircuts. */
const PREVIEW = 6;

const CANCELLED: Record<NonNullable<PastAppointment["cancelled"]>, string> = {
  "by-you": "Cancelled",
  late: "Cancelled late",
  "by-shop": "Cancelled by the shop",
};

function what(appointment: PastAppointment): string {
  const services = appointment.services.map(prettyServiceName).join(", ") || "Appointment";
  return appointment.barber ? `${services} with ${prettyBarberName(appointment.barber)}` : services;
}

type Props = {
  /** Null when the shop's record could not be read this time. */
  appointments: PastAppointment[] | null;
  /** Why, when it is something the owner can fix. */
  problem?: string;
};

/** The appointments the shop has on record that are over, newest first. */
export function PastAppointments({ appointments, problem }: Props): React.ReactElement {
  const [all, setAll] = useState(false);
  const firstRevealed = useRef<HTMLLIElement>(null);
  // The button leaves once everything shows; focus goes to the first row it revealed.
  useEffect(() => {
    if (all) firstRevealed.current?.focus();
  }, [all]);
  const shown = all ? (appointments ?? []) : (appointments ?? []).slice(0, PREVIEW);

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">Past appointments</CardTitle>
        <CardDescription>From the barbershop&apos;s own record, wherever you booked them.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {appointments === null ? (
          <Alert variant="destructive">
            <AlertTitle>The barbershop&apos;s record could not be read</AlertTitle>
            <AlertDescription>{problem ?? "Booking still works. Reload the page to try again."}</AlertDescription>
          </Alert>
        ) : appointments.length === 0 ? (
          <Text variant="muted">Nothing on record yet. An appointment shows here the day after it.</Text>
        ) : (
          <ul className="flex flex-col divide-y">
            {shown.map((appointment, index) => (
              <li
                key={appointment.id}
                ref={index === PREVIEW ? firstRevealed : undefined}
                tabIndex={index === PREVIEW ? -1 : undefined}
                className="outline-none focus-visible:bg-muted/40 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0">
                <div className="flex min-w-0 flex-col">
                  <Text as="span" weight="medium">
                    {formatWeekdayDayYear(appointment.day)} at {formatSlotHour(appointment.hour)}
                  </Text>
                  <Text as="span" variant="muted" className="wrap-anywhere">
                    {what(appointment)}
                  </Text>
                </div>
                {appointment.cancelled && <Badge variant="outline">{CANCELLED[appointment.cancelled]}</Badge>}
              </li>
            ))}
          </ul>
        )}
        {appointments !== null && shown.length < appointments.length && (
          <Button variant="ghost" size="sm" className="-ml-2.5 self-start" onClick={() => setAll(true)}>
            Show {appointments.length - shown.length} more
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

/** The card while the shop answers: its title, then three appointments, each two lines. */
export function PastAppointmentsSkeleton(): React.ReactElement {
  return (
    <Card aria-hidden="true">
      <CardHeader>
        <Skeleton className="h-6 w-44 sm:h-7" />
        <Skeleton className="h-5 w-72 max-w-full" />
      </CardHeader>
      <CardContent className="flex flex-col divide-y">
        {Array.from({ length: PREVIEW }, (_, n) => (
          <div key={n} className="flex flex-col py-3 first:pt-0 last:pb-0">
            <Skeleton className="h-5 w-52 max-w-full" />
            <Skeleton className="h-5 w-40 max-w-full" />
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
