import Link from "next/link";
import { ArrowRight, CalendarClock } from "lucide-react";

import { IntegrationLogo } from "@/components/integrations/integration-logo";
import { Button } from "@/components/ui/button";
import { Refusal } from "@/lib/errors/refusal";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/typography";
import { formatSlotHour, prettyBarberName, prettyServiceName } from "@/lib/integrations/format";
import { getIntegrationDefinition, type IntegrationDefinition } from "@/lib/integrations/catalog";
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

/**
 * What the integrations have coming: the next haircut booked from here, and a
 * Papa John's order still under way. Drawn only when there is one of them;
 * the order is read live with the owner's sign-in, so not while an admin looks.
 */
export async function DashboardIntegrationsCard({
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

  const pizza = added.find((i) => i.connected && getIntegrationDefinition(i.key)?.provider.kind === "papajohns-order");
  const order =
    pizza && !impersonating
      ? await getActiveFoodOrder(userId, pizza.key).catch((err: unknown) => {
          // An expired sign-in is the owner's to renew on the integration's page, not a failure to log.
          if (!(err instanceof Refusal)) console.error("[dashboard] papa john's active order unavailable:", err);
          return null;
        })
      : null;
  const pizzaDef = pizza ? getIntegrationDefinition(pizza.key) : null;

  if (!haircut && !(order && pizzaDef)) return null;
  const timeZone = await getRequestTimeZone();

  return (
    <Card className="col-span-full">
      <CardHeader>
        <CardTitle as="h2" className="flex items-center gap-2">
          <CalendarClock className="size-5" />
          Coming up
        </CardTitle>
        <CardAction>
          <Button asChild variant="outline" size="sm">
            <Link href={PAGE} aria-label="Open Integrations">
              Open
              <ArrowRight data-icon="inline-end" />
            </Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="@container">
        <ul className="grid gap-3 @xl:grid-cols-2">
          {order && pizzaDef && (
            <li>
              <ComingUp href={`${PAGE}/${pizzaDef.key}`} definition={pizzaDef} title="Your pizza">
                <OrderSteps order={order} />
                <Text variant="small">
                  Ordered at {formatTime(order.createdAt, timeZone ?? undefined)}
                  {order.delayed ? " · the kitchen is running late" : ""}
                </Text>
              </ComingUp>
            </li>
          )}
          {haircut && (
            <li>
              <ComingUp href={`${PAGE}/${haircut.def.group ?? haircut.def.key}`} definition={haircut.def} title="Your haircut">
                <Text as="span" weight="medium">
                  {formatWeekdayDay(haircut.next.day)} at {formatSlotHour(haircut.next.hour)}
                </Text>
                <Text variant="small">
                  {prettyServiceName(haircut.next.serviceName)}
                  {haircut.next.employeeName ? ` with ${prettyBarberName(haircut.next.employeeName)}` : ""} · {haircut.def.name}
                </Text>
              </ComingUp>
            </li>
          )}
        </ul>
      </CardContent>
    </Card>
  );
}

function ComingUp({
  href,
  definition,
  title,
  children,
}: {
  href: string;
  definition: IntegrationDefinition;
  title: string;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <Link
      href={href}
      className="group flex h-full items-center gap-3 rounded-xl p-3 ring-1 ring-border transition-colors outline-none hover:bg-muted/40 hover:ring-foreground/25 focus-visible:ring-2 focus-visible:ring-ring"
    >
      <IntegrationLogo definition={definition} size="sm" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Text as="span" variant="small">
          {title}
        </Text>
        {children}
      </div>
      <ArrowRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
    </Link>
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
