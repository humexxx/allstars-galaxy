import Link from "next/link";
import { ArrowRight, Bike, Check, ChefHat, ExternalLink, MapPin, Package, ReceiptText, type LucideIcon } from "lucide-react";

import { AppointmentGone } from "@/components/integrations/appointment-gone";
import { CancelAppointmentButton } from "@/components/integrations/cancel-appointment-button";
import { IntegrationLogo } from "@/components/integrations/integration-logo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Eyebrow, Mono, Text } from "@/components/ui/typography";
import { Refusal } from "@/lib/errors/refusal";
import { formatColones, formatSlotHour, prettyBarberName, prettyServiceName } from "@/lib/integrations/format";
import { getIntegrationDefinition, type IntegrationDefinition, type IntegrationKey } from "@/lib/integrations/catalog";
import { getActiveFoodOrder } from "@/lib/services/food-order-service";
import { bookingWindow, listUserIntegrationsCached } from "@/lib/services/integrations-service";
import { formatMonthShort, formatTime, formatWeekday } from "@/lib/utils/date";
import { getRequestTimeZone } from "@/lib/utils/request-today";
import { cn } from "@/lib/utils";
import type { ActiveFoodOrder, FoodOrderStage, UpcomingAppointment } from "@/types/integrations";

const PAGE = "/portal/integrations";
const DAY_MS = 86_400_000;

/** The steps of an order on its way, in Papa John's order; "scheduled" is shown before them. */
const STEPS: { stage: FoodOrderStage; label: string; icon: LucideIcon }[] = [
  { stage: "received", label: "Received", icon: ReceiptText },
  { stage: "cooking", label: "In the oven", icon: ChefHat },
  { stage: "ready", label: "Ready", icon: Package },
  { stage: "on-the-way", label: "On its way", icon: Bike },
];

/** "Today", "Tomorrow", "In 3 days": a day against the shop's today, both `YYYY-MM-DD`. */
export function daysAway(day: string, today: string): string {
  const days = Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS);
  if (days <= 0) return "Today";
  if (days === 1) return "Tomorrow";
  return `In ${days} days`;
}

/** A dashboard card for one integration's one thing coming: its kind's icon, what it is, the way to it. */
function ComingUpCard({
  href,
  definition,
  title,
  badge,
  children,
  footer,
}: {
  href: string;
  definition: IntegrationDefinition;
  title: string;
  badge?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
}): React.ReactElement {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <IntegrationLogo definition={definition} size="sm" icon />
          <div className="flex min-w-0 flex-col gap-0.5">
            <CardTitle as="h2" className="flex flex-wrap items-center gap-2">
              {title}
              {badge}
            </CardTitle>
            <CardDescription>{definition.name}</CardDescription>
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
      <CardContent className="mt-auto">{children}</CardContent>
      {footer && <CardFooter className="flex flex-wrap gap-2">{footer}</CardFooter>}
    </Card>
  );
}

/**
 * The next haircut booked from here, as its own card: drawn only when there
 * is one, with the day on a calendar tile, how far it is, and the two things
 * done from here (directions, cancelling). Read from what the app stored at
 * booking, so it costs no call.
 */
export async function DashboardHaircutCard({
  userId,
  impersonating,
}: {
  userId: string;
  impersonating: boolean;
}): Promise<React.ReactElement | null> {
  const added = await listUserIntegrationsCached(userId);
  const haircut = added
    .filter((i) => i.connected && i.upcoming.length > 0)
    .map((i) => ({ def: getIntegrationDefinition(i.key), next: i.upcoming[0] }))
    .find((h): h is { def: IntegrationDefinition; next: UpcomingAppointment } => !!h.def && h.def.provider.kind === "bewe-booking");
  if (!haircut) return null;
  const { def, next } = haircut;
  const key = def.key as IntegrationKey;
  const month = formatMonthShort(next.day);
  const dayNumber = Number(next.day.slice(8, 10));

  return (
    <AppointmentGone key={`${def.key} ${next.day} ${next.hour}`}>
      <ComingUpCard
        href={`${PAGE}/${def.group ?? def.key}`}
        definition={def}
        title="Your haircut"
        badge={<Badge variant="secondary">{daysAway(next.day, bookingWindow(key).first)}</Badge>}
        footer={
          <>
            {def.place && (
              <Button asChild variant="outline" size="sm">
                <a
                  href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(def.place.plusCode)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <MapPin data-icon="inline-start" />
                  Directions
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              </Button>
            )}
            {/* Cancelling is the owner's own; an admin looking at the account only reads. */}
            {!impersonating && <CancelAppointmentButton integrationKey={key} appointment={next} />}
          </>
        }
      >
        <div className="flex items-center gap-4">
          <div
            className="flex w-16 shrink-0 flex-col items-center overflow-hidden rounded-xl bg-muted ring-1 ring-border"
            aria-hidden="true"
          >
            <span className="w-full bg-primary-fill py-0.5 text-center text-2xs font-medium uppercase text-primary-foreground">
              {month}
            </span>
            <Mono className="pt-1 text-2xl leading-none font-medium tabular-nums">{dayNumber}</Mono>
            <Text as="span" variant="small" className="pb-1.5 uppercase">
              {formatWeekday(next.day)}
            </Text>
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <span className="sr-only">
              {formatWeekday(next.day)}, {month} {dayNumber},
            </span>
            <Mono className="text-lg font-medium tabular-nums">{formatSlotHour(next.hour)}</Mono>
            <Text as="span" weight="medium" className="wrap-anywhere">
              {prettyServiceName(next.serviceName)}
              {next.employeeName ? ` with ${prettyBarberName(next.employeeName)}` : ""}
            </Text>
            <Text variant="small">{formatColones(next.price)}</Text>
          </div>
        </div>
      </ComingUpCard>
    </AppointmentGone>
  );
}

/**
 * A Papa John's order still under way, as its own card: drawn only while
 * there is one, with its steps, when it should arrive, what it holds, and the
 * courier's page when there is one. Read live with the owner's sign-in, so
 * not while an admin looks at the account.
 */
export async function DashboardPizzaCard({
  userId,
  impersonating,
}: {
  userId: string;
  impersonating: boolean;
}): Promise<React.ReactElement | null> {
  if (impersonating) return null;
  const added = await listUserIntegrationsCached(userId);
  const pizza = added.find((i) => i.connected && getIntegrationDefinition(i.key)?.provider.kind === "papajohns-order");
  const def = pizza ? getIntegrationDefinition(pizza.key) : null;
  if (!pizza || !def) return null;
  const order = await getActiveFoodOrder(userId, pizza.key).catch((err: unknown) => {
    // An expired sign-in is the owner's to renew on the integration's page, not a failure to log.
    if (!(err instanceof Refusal)) console.error("[dashboard] papa john's active order unavailable:", err);
    return null;
  });
  if (!order) return null;
  const timeZone = (await getRequestTimeZone()) ?? undefined;

  return (
    <ComingUpCard
      href={`${PAGE}/${def.key}?tab=current`}
      definition={def}
      title="Your pizza"
      badge={order.delayed ? <Badge variant="warning">Running late</Badge> : undefined}
      footer={
        order.trackingUrl ? (
          <Button asChild variant="outline" size="sm">
            <a href={order.trackingUrl} target="_blank" rel="noreferrer">
              <ExternalLink data-icon="inline-start" />
              Track the delivery
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          </Button>
        ) : undefined
      }
    >
      <ActiveFoodOrderDetails order={order} timeZone={timeZone} />
    </ComingUpCard>
  );
}

/** Where an order under way stands: its steps, when it arrives, its total and what is in it. */
export function ActiveFoodOrderDetails({ order, timeZone }: { order: ActiveFoodOrder; timeZone?: string }): React.ReactElement {
  const items = order.items.map((i) => (i.quantity > 1 ? `${i.quantity} × ${i.name}` : i.name)).join(", ");
  return (
    <div className="flex flex-col gap-4">
      <OrderSteps order={order} />
      <dl className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-0.5">
          <Eyebrow asChild>
            <dt>{order.expectedAt ? "Arrives around" : "Ordered at"}</dt>
          </Eyebrow>
          <dd>
            <Mono className="font-medium tabular-nums">{formatTime(order.expectedAt ?? order.createdAt, timeZone)}</Mono>
          </dd>
        </div>
        {order.total !== null && (
          <div className="flex flex-col gap-0.5">
            <Eyebrow asChild>
              <dt>Total</dt>
            </Eyebrow>
            <dd>
              <Mono className="font-medium tabular-nums">{formatColones(order.total)}</Mono>
            </dd>
          </div>
        )}
      </dl>
      {(items || order.expectedAt) && (
        <Text variant="small" className="wrap-anywhere">
          {[items, order.expectedAt ? `ordered at ${formatTime(order.createdAt, timeZone)}` : ""].filter(Boolean).join(" · ")}
        </Text>
      )}
    </div>
  );
}

/** Four labelled steps, the ones done ticked and the current one named; a scheduled order says only that. */
function OrderSteps({ order }: { order: ActiveFoodOrder }): React.ReactElement {
  if (order.stage === "scheduled") {
    return (
      <Text as="span" weight="medium">
        Scheduled for later
      </Text>
    );
  }
  const at = STEPS.findIndex((s) => s.stage === order.stage);
  return (
    <ol className="grid grid-cols-4 gap-2" aria-label={`Step ${at + 1} of ${STEPS.length}: ${STEPS[at].label}`}>
      {STEPS.map(({ stage, label, icon: Icon }, i) => {
        const current = i === at;
        return (
          <li key={stage} className="flex min-w-0 flex-col gap-1.5" aria-current={current ? "step" : undefined}>
            <span
              className={cn("h-1 rounded-full", i <= at ? "bg-primary" : "bg-muted", current && "animate-pulse motion-reduce:animate-none")}
            />
            <span className={cn("flex min-w-0 items-center gap-1", current ? "text-foreground" : "text-muted-foreground")}>
              {i < at ? <Check className="size-3.5 shrink-0" aria-hidden="true" /> : <Icon className="size-3.5 shrink-0" aria-hidden="true" />}
              <Text as="span" variant="small" className={cn("truncate", current && "font-medium text-foreground")}>
                {label}
              </Text>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
