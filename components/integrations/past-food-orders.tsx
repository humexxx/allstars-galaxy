"use client";

import { Pizza } from "lucide-react";

import { useReaderTimeZone } from "@/components/reader-time-zone";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Eyebrow, Mono, Text } from "@/components/ui/typography";
import { formatColones } from "@/lib/integrations/format";
import { formatDay, formatTime } from "@/lib/utils/date";
import type { PastFoodOrder } from "@/types/integrations";

const MONTH = (timeZone: string): Intl.DateTimeFormat =>
  new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone });

/** What an order held: "2 × Pepperoni, Breadsticks". */
function itemsLine(order: PastFoodOrder): string {
  if (order.items.length === 0) return "Order";
  return order.items.map((i) => (i.quantity > 1 ? `${i.quantity} × ${i.name}` : i.name)).join(", ");
}

/** The account's orders at Papa John's, newest first, by month, wherever they were placed. */
export function PastFoodOrders({ orders, problem }: { orders: PastFoodOrder[] | null; problem?: string }): React.ReactElement {
  const timeZone = useReaderTimeZone();
  if (orders === null) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Papa John&apos;s order history could not be read</AlertTitle>
        <AlertDescription>{problem ?? "Ordering still works. Reload the page to try again."}</AlertDescription>
      </Alert>
    );
  }
  if (orders.length === 0) {
    return (
      <EmptyState
        icon={Pizza}
        title="No orders on record yet"
        description="Every order shows here once it is placed, from here or on papajohns.cr."
      />
    );
  }
  const month = MONTH(timeZone ?? "America/Costa_Rica");
  const groups = orders.reduce<{ label: string; items: PastFoodOrder[] }[]>((acc, order) => {
    const label = month.format(new Date(order.createdAt));
    const last = acc.at(-1);
    if (last?.label === label) last.items.push(order);
    else acc.push({ label, items: [order] });
    return acc;
  }, []);
  const spent = orders.reduce((sum, o) => sum + (o.total ?? 0), 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">Your orders</CardTitle>
        <CardDescription>
          {orders.length === 1 ? "1 order" : `${orders.length} orders`}
          {spent > 0 ? ` · ${formatColones(spent)} in all` : ""}, from Papa John&apos;s own record.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {groups.map((group) => (
          <section key={group.label} aria-label={group.label} className="flex flex-col gap-2">
            <Eyebrow asChild>
              <h3>{group.label}</h3>
            </Eyebrow>
            <ul className="flex flex-col gap-2">
              {group.items.map((order) => (
                <li key={order.id} className="flex items-center gap-3 rounded-lg p-2">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-muted" aria-hidden="true">
                    <Pizza className="size-4 text-muted-foreground" />
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <Text as="span" weight="medium" className="wrap-anywhere">
                      {itemsLine(order)}
                    </Text>
                    <Text as="span" variant="muted">
                      {formatDay(order.createdAt, timeZone)} · {formatTime(order.createdAt, timeZone)}
                    </Text>
                  </div>
                  {order.total !== null && <Mono className="shrink-0 text-sm tabular-nums">{formatColones(order.total)}</Mono>}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </CardContent>
    </Card>
  );
}

export function PastFoodOrdersSkeleton(): React.ReactElement {
  return (
    <Card aria-hidden="true" data-skeleton-wave>
      <CardHeader>
        <Skeleton className="h-6 w-32 sm:h-7" />
        <Skeleton className="h-5 w-64 max-w-full" />
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <Skeleton className="h-4 w-28" />
        {Array.from({ length: 4 }, (_, n) => (
          <div key={n} className="flex items-center gap-3 p-2">
            <Skeleton className="size-10 shrink-0 rounded-md" />
            <div className="flex flex-1 flex-col gap-1">
              <Skeleton className="h-5 w-48 max-w-full" />
              <Skeleton className="h-5 w-32" />
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
