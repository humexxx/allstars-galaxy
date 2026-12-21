"use client";

import { useTransition } from "react";
import Link from "next/link";
import { ArrowRight, CalendarCheck } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { forgetAppointmentAction } from "@/app/actions/integrations";
import { CancelAppointmentButton } from "@/components/integrations/cancel-appointment-button";
import { runAction } from "@/lib/actions/run";
import { formatColones, formatSlotHour, prettyBarberName, prettyServiceName } from "@/lib/integrations/format";
import type { IntegrationKey } from "@/lib/integrations/catalog";
import { formatWeekdayDayYear } from "@/lib/utils/date";
import type { UpcomingAppointment } from "@/types/integrations";

type Props = {
  integrationKey: IntegrationKey;
  appointments: UpcomingAppointment[];
  /** While an admin looks at somebody's account, the appointment is read-only. */
  readOnly?: boolean;
};

/** "Mon, Dec 14, 2026 at 3:30 PM", in the shop's own clock. */
export function appointmentWhen(appointment: Pick<UpcomingAppointment, "day" | "hour">): string {
  return `${formatWeekdayDayYear(appointment.day)} at ${formatSlotHour(appointment.hour)}`;
}

/** The bookings made from here that are still ahead, each with its day on the board. */
export function UpcomingAppointments({ integrationKey, appointments, readOnly = false }: Props): React.ReactElement | null {
  const [pending, startTransition] = useTransition();
  if (appointments.length === 0) return null;


  const forget = (appointment: UpcomingAppointment): void => {
    startTransition(async () => {
      await runAction(forgetAppointmentAction({ key: integrationKey, day: appointment.day, hour: appointment.hour }), {
        success: "Appointment no longer shown",
        failure: "Failed to stop showing the appointment",
      });
    });
  };

  return (
    <ul className="flex flex-col gap-3" aria-label="Upcoming appointments">
      {appointments.map((appointment, index) => {
        const when = appointmentWhen(appointment);
        return (
          <li key={`${appointment.day} ${appointment.hour} ${index}`}>
            <Alert role="status">
              <CalendarCheck />
              <AlertTitle>Your appointment</AlertTitle>
              <AlertDescription>
                <p className="font-medium text-foreground">{when}</p>
                <p>
                  {prettyServiceName(appointment.serviceName)}
                  {appointment.employeeName ? ` with ${prettyBarberName(appointment.employeeName)}` : ""} ·{" "}
                  {formatColones(appointment.price)}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {appointment.taskId && (
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/portal/productivity/board?day=${appointment.day}`}>
                        Open that day&apos;s board
                        <ArrowRight data-icon="inline-end" />
                      </Link>
                    </Button>
                  )}
                  {!readOnly && (
                    <CancelAppointmentButton integrationKey={integrationKey} appointment={appointment} disabled={pending} />
                  )}
                  {!readOnly && (
                    <ConfirmAction
                      title="Stop showing this appointment?"
                      description={`${when} will no longer show here${appointment.taskId ? ", and its task leaves your board" : ""}. The appointment itself stays booked: to cancel it, contact the barbershop.`}
                      confirmLabel="Stop showing"
                      onConfirm={() => forget(appointment)}
                    >
                      <Button size="sm" variant="ghost" disabled={pending}>
                        Stop showing
                      </Button>
                    </ConfirmAction>
                  )}
                </div>
              </AlertDescription>
            </Alert>
          </li>
        );
      })}
    </ul>
  );
}
