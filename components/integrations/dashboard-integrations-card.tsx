import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { CancelAppointmentButton } from "@/components/integrations/cancel-appointment-button";
import { IntegrationLogo } from "@/components/integrations/integration-logo";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/typography";
import { Refusal } from "@/lib/errors/refusal";
import { formatSlotHour, prettyBarberName, prettyServiceName } from "@/lib/integrations/format";
import { getIntegrationDefinition, type IntegrationDefinition, type IntegrationKey } from "@/lib/integrations/catalog";
import { getActiveFoodOrder } from "@/lib/services/food-order-service";
import { listUserIntegrations } from "@/lib/services/integrations-service";
import { formatTime, formatWeekdayDay } from "@/lib/utils/date";
import { getRequestTimeZone } from "@/lib/utils/request-today";
import { cn } from "@/lib/utils";
import type { ActiveFoodOrder, FoodOrderStage, UpcomingAppointment } from "@/types/integrations";

const PAGE = "/portal/integrations";

/** The steps of an order on its way, in Papa John's order; "scheduled" is shown before them. */
const STEPS: { stage: FoodOrderStage; label: string }[] = [
  { stage: "received", label: "Received" },
  { stage: "cooking", label: "In the oven" },
  { stage: "ready", label: "Ready" },
  { stage: "on-the-way", label: "On its way" },
];

/** A dashboard card for one integration's one thing coming: its logo, what it is, and the way to it. */
function ComingUpCard({
  href,
  definition,
  title,
  description,
  children,
}: {
  href: string;
  definition: IntegrationDefinition;
  title: string;
  description: string;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <IntegrationLogo definition={definition} size="sm" icon />
          <div className="flex min-w-0 flex-col gap-0.5">
            <CardTitle as="h2">{title}</CardTitle>
            <CardDescription>{description}</CardDescription>
          </div>
        </div>
        <CardAction>
          <Button asChild variant="outline" size="sm">
            <Link href={href} aria-label={`Open ${definition.name}`}>
              Open
              <ArrowRight data-icon="inline-end" />
            </Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="mt-auto flex flex-col gap-2">{children}</CardContent>
    </Card>
  );
}

/**
 * The next haircut booked from here, as its own card: drawn only when there
 * is one, with the way to cancel it. Read from what the app stored at
 * booking, so it costs no call.
 */
export async function DashboardHaircutCard({
  userId,
  impersonating,
}: {
  userId: string;
  impersonating: boolean;
}): Promise<React.ReactElement | null> {
  const added = await listUserIntegrations(userId);
  const haircut = added
    .filter((i) => i.connected && i.upcoming.length > 0)
    .map((i) => ({ def: getIntegrationDefinition(i.key), next: i.upcoming[0] }))
    .find((h): h is { def: IntegrationDefinition; next: UpcomingAppointment } => !!h.def && h.def.provider.kind === "bewe-booking");
  if (!haircut) return null;
  const { def, next } = haircut;
  return (
    <ComingUpCard href={`${PAGE}/${def.group ?? def.key}`} definition={def} title="Your haircut" description={def.name}>
      <Text as="span" weight="medium">
        {formatWeekdayDay(next.day)} at {formatSlotHour(next.hour)}
      </Text>
      <Text variant="small">
        {prettyServiceName(next.serviceName)}
        {next.employeeName ? ` with ${prettyBarberName(next.employeeName)}` : ""}
      </Text>
      {/* Cancelling is the owner's own; an admin looking at the account only reads. */}
      {!impersonating && (
        <div className="pt-1">
          <CancelAppointmentButton integrationKey={def.key as IntegrationKey} appointment={next} />
        </div>
      )}
    </ComingUpCard>
  );
}

/**
 * A Papa John's order still under way, as its own card: drawn only while
 * there is one. Read live with the owner's sign-in, so not while an admin
 * looks at the account.
 */
export async function DashboardPizzaCard({
  userId,
  impersonating,
}: {
  userId: string;
  impersonating: boolean;
}): Promise<React.ReactElement | null> {
  if (impersonating) return null;
  const added = await listUserIntegrations(userId);
  const pizza = added.find((i) => i.connected && getIntegrationDefinition(i.key)?.provider.kind === "papajohns-order");
  const def = pizza ? getIntegrationDefinition(pizza.key) : null;
  if (!pizza || !def) return null;
  const order = await getActiveFoodOrder(userId, pizza.key).catch((err: unknown) => {
    // An expired sign-in is the owner's to renew on the integration's page, not a failure to log.
    if (!(err instanceof Refusal)) console.error("[dashboard] papa john's active order unavailable:", err);
    return null;
  });
  if (!order) return null;
  const timeZone = await getRequestTimeZone();
  return (
    <ComingUpCard href={`${PAGE}/${def.key}`} definition={def} title="Your pizza" description={def.name}>
      <OrderSteps order={order} />
      <Text variant="small">
        Ordered at {formatTime(order.createdAt, timeZone ?? undefined)}
        {order.delayed ? " · the kitchen is running late" : ""}
      </Text>
    </ComingUpCard>
  );
}

/** Four steps, the current one named; a scheduled order says only that. */
function OrderSteps({ order }: { order: ActiveFoodOrder }): React.ReactElement {
  if (order.stage === "scheduled") {
    return (
      <Text as="span" weight="medium">
        Scheduled
      </Text>
    );
  }
  const at = STEPS.findIndex((s) => s.stage === order.stage);
  return (
    <div className="flex flex-col gap-1.5">
      <Text as="span" weight="medium">
        {STEPS[at].label}
      </Text>
      <ol className="grid grid-cols-4 gap-1" aria-label={`Step ${at + 1} of ${STEPS.length}: ${STEPS[at].label}`}>
        {STEPS.map((step, i) => (
          <li
            key={step.stage}
            className={cn("h-1 rounded-full", i <= at ? "bg-primary" : "bg-muted", i === at && "animate-pulse motion-reduce:animate-none")}
          >
            <span className="sr-only">{step.label}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
