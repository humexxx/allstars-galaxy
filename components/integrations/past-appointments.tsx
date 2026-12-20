"use client";

import { useState } from "react";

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
};

/** The appointments the shop has on record that are over, newest first. */
export function PastAppointments({ appointments }: Props): React.ReactElement {
  const [all, setAll] = useState(false);
  const shown = all ? (appointments ?? []) : (appointments ?? []).slice(0, PREVIEW);

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">Past appointments</CardTitle>
        <CardDescription>From the barbershop&apos;s own record, wherever you booked them.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {appointments === null ? (
          <Text variant="muted">The barbershop&apos;s record could not be read just now. Reload to try again.</Text>
        ) : appointments.length === 0 ? (
          <Text variant="muted">Nothing on record yet. An appointment shows here once its time has passed.</Text>
        ) : (
          <ul className="flex flex-col divide-y">
            {shown.map((appointment) => (
              <li key={appointment.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0">
                <div className="flex min-w-0 flex-col">
                  <span className="text-sm font-medium">
                    {formatWeekdayDayYear(appointment.day)} at {formatSlotHour(appointment.hour)}
                  </span>
                  <span className="text-sm text-muted-foreground wrap-anywhere">{what(appointment)}</span>
                </div>
                {appointment.cancelled && <Badge variant="outline">{CANCELLED[appointment.cancelled]}</Badge>}
              </li>
            ))}
          </ul>
        )}
        {appointments !== null && shown.length < appointments.length && (
          <Button variant="ghost" size="sm" className="-ml-2.5 self-start" onClick={() => setAll(true)}>
            Show all {appointments.length}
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
        <Skeleton className="h-6 w-44" />
        <Skeleton className="h-5 w-72 max-w-full" />
      </CardHeader>
      <CardContent className="flex flex-col divide-y">
        {[0, 1, 2].map((n) => (
          <div key={n} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
            <Skeleton className="h-5 w-52 max-w-full" />
            <Skeleton className="h-5 w-40 max-w-full" />
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
