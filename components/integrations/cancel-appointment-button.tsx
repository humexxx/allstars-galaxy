"use client";

import { useState } from "react";

import { cancelAppointmentAction } from "@/app/actions/integrations";
import { useAppointmentGone } from "@/components/integrations/appointment-gone";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { runAction } from "@/lib/actions/run";
import { formatSlotHour } from "@/lib/integrations/format";
import type { IntegrationKey } from "@/lib/integrations/catalog";
import { formatWeekdayDayYear } from "@/lib/utils/date";
import type { UpcomingAppointment } from "@/types/integrations";

/**
 * Cancels an appointment at the barbershop, after asking. The question stays
 * up until the shop answers; the shop's refusal (too close to the start, no
 * online cancellations) is said in a toast and the appointment stays.
 */
export function CancelAppointmentButton({
  integrationKey,
  appointment,
  disabled = false,
}: {
  integrationKey: IntegrationKey;
  appointment: Pick<UpcomingAppointment, "day" | "hour" | "taskId">;
  disabled?: boolean;
}): React.ReactElement {
  const [cancelling, setCancelling] = useState(false);
  const gone = useAppointmentGone();
  const when = `${formatWeekdayDayYear(appointment.day)} at ${formatSlotHour(appointment.hour)}`;

  const cancel = async (): Promise<void> => {
    setCancelling(true);
    const result = await runAction(
      cancelAppointmentAction({ key: integrationKey, day: appointment.day, hour: appointment.hour }),
      { success: "Appointment cancelled at the barbershop", failure: "The appointment was not cancelled" }
    );
    setCancelling(false);
    if (result.ok) gone();
  };

  return (
    <ConfirmAction
      title="Cancel this appointment?"
      description={`${when} is cancelled at the barbershop now, and leaves your appointments${appointment.taskId ? " and your board" : ""}. It cannot be undone: to go, book again.`}
      confirmLabel="Cancel appointment"
      cancelLabel="Keep it"
      pending={cancelling}
      pendingLabel="Cancelling…"
      onConfirm={cancel}
    >
      <Button size="sm" variant="outline" className="text-destructive hover:text-destructive" disabled={disabled || cancelling}>
        Cancel appointment
      </Button>
    </ConfirmAction>
  );
}
