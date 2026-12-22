import { Clock, Phone } from "lucide-react";

import { MapCard } from "@/components/integrations/map-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatTile } from "@/components/ui/stat-tile";
import { Text } from "@/components/ui/typography";
import { deliveryHoursLabel } from "@/lib/integrations/store-hours";
import { calendarDayInTimeZone, formatDay } from "@/lib/utils/date";
import type { FoodOrderSetup, FoodPoints, PastFoodOrder } from "@/types/integrations";

type Store = NonNullable<FoodOrderSetup["store"]>;

/** The Current tab's side: the store making the order, to call when it runs late. */
export function FoodStoreCard({ store, now }: { store: Store; now?: Date }): React.ReactElement {
  const hours = deliveryHoursLabel(store.hours, now);
  const tel = store.phone.replace(/[^\d+]/g, "");
  return (
    <MapCard
      title={store.name}
      description={
        <span className="inline-flex items-center gap-1.5">
          <Clock className="size-3.5" aria-hidden="true" />
          {hours}
        </span>
      }
      query={`${store.latitude},${store.longitude}`}
      address={store.address || store.name}
      label={`${store.name}, the store making your order`}
      footer={
        tel ? (
          <Button asChild variant="outline" size="sm" className="col-span-2">
            <a href={`tel:${tel}`}>
              <Phone data-icon="inline-start" />
              Call the store · {store.phone}
            </a>
          </Button>
        ) : undefined
      }
    />
  );
}


const DAY_MS = 86_400_000;

/**
 * What the order history comes to: how many this year, the favourite item, the
 * last one. Days and the year are calendar days in the reader's zone, the same
 * days the dates beside them are printed in.
 */
export function summarizeFoodOrders(
  orders: PastFoodOrder[],
  now: Date,
  timeZone?: string
): { year: number; thisYear: number; favourite: { name: string; times: number } | null; daysSinceLast: number | null } {
  const today = calendarDayInTimeZone(now, timeZone);
  const year = today.getUTCFullYear();
  const counts = new Map<string, number>();
  for (const o of orders) for (const i of o.items) counts.set(i.name, (counts.get(i.name) ?? 0) + i.quantity);
  const [name, times] = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0] ?? [];
  const last = orders.reduce<string | null>((latest, o) => (!latest || o.createdAt > latest ? o.createdAt : latest), null);
  const dayOf = (createdAt: string): Date => calendarDayInTimeZone(new Date(createdAt), timeZone);
  return {
    year,
    thisYear: orders.filter((o) => dayOf(o.createdAt).getUTCFullYear() === year).length,
    favourite: name ? { name, times: times ?? 0 } : null,
    daysSinceLast: last ? Math.max(0, Math.round((today.getTime() - dayOf(last).getTime()) / DAY_MS)) : null,
  };
}

/** The History tab's side: the record at a glance. */
export function FoodHistorySummary({
  orders,
  now = new Date(),
  shownAtMost,
  timeZone,
}: {
  orders: PastFoodOrder[];
  now?: Date;
  /** How many orders the history reads: a full list says the figures are of the latest ones. */
  shownAtMost: number;
  timeZone?: string;
}): React.ReactElement {
  const { year, thisYear, favourite, daysSinceLast } = summarizeFoodOrders(orders, now, timeZone);
  const last = orders.length ? orders.reduce((a, b) => (b.createdAt > a.createdAt ? b : a)) : null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>At a glance</CardTitle>
        <CardDescription>
          {orders.length >= shownAtMost ? `From your latest ${shownAtMost} orders.` : "From every order on your account."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {orders.length === 0 ? (
          <Text variant="muted">No orders yet.</Text>
        ) : (
          <dl className="flex flex-col gap-4">
            <StatTile label={`Orders in ${year}`} value={String(thisYear)} />
            {favourite && (
              <StatTile
                label="You order most"
                words
                value={favourite.name}
                hint={favourite.times > 1 ? `${favourite.times} times` : "Once so far"}
              />
            )}
            {last && daysSinceLast !== null && (
              <StatTile
                label="Last order"
                words
                value={daysSinceLast === 0 ? "Today" : daysSinceLast === 1 ? "Yesterday" : `${daysSinceLast} days ago`}
                hint={formatDay(last.createdAt, timeZone)}
              />
            )}
          </dl>
        )}
      </CardContent>
    </Card>
  );
}

/** How many orders the next reward is, going by what the usual order earns. */
export function ordersToNextReward(points: FoodPoints, usualPoints: number | null): {
  reward: FoodPoints["rewards"][number] | null;
  left: number;
  orders: number | null;
} {
  const reward = [...points.rewards].sort((a, b) => a.points - b.points).find((r) => r.points > points.total) ?? null;
  const left = reward ? reward.points - points.total : 0;
  return { reward, left, orders: reward && usualPoints ? Math.ceil(left / usualPoints) : null };
}

/** The Points tab's side: the next reward and how many orders away it is. */
export function FoodNextReward({ points, usualPoints }: { points: FoodPoints | null; usualPoints: number | null }): React.ReactElement {
  const next = points ? ordersToNextReward(points, usualPoints) : null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Your next reward</CardTitle>
        <CardDescription>Going by what your usual order earns.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {!points || !next ? (
          <Text variant="muted">Papa Points are unavailable right now.</Text>
        ) : !next.reward ? (
          <Text variant="muted">You have enough points for every reward. Redeem one on papajohns.cr.</Text>
        ) : (
          <>
            <div className="flex items-center gap-3">
              {next.reward.image && (
                // eslint-disable-next-line @next/next/no-img-element -- Papa John's own CDN, not optimised here
                <img src={next.reward.image} alt="" className="size-14 shrink-0 rounded-lg object-cover" />
              )}
              <div className="flex min-w-0 flex-col">
                <Text as="span" weight="medium" className="wrap-anywhere">
                  {next.reward.name}
                </Text>
                <Text as="span" variant="muted">
                  {next.left} points to go
                </Text>
              </div>
            </div>
            <dl className="flex flex-col gap-4">
              {usualPoints ? (
                <>
                  <StatTile label="Your usual order earns" value={`${usualPoints} points`} />
                  <StatTile
                    label="To get there"
                    words
                    value={next.orders === 1 ? "About 1 order" : `About ${next.orders} orders`}
                  />
                </>
              ) : (
                <Text variant="muted">Save your usual order to see how many orders it takes.</Text>
              )}
            </dl>
          </>
        )}
      </CardContent>
    </Card>
  );
}
