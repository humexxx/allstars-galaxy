import Link from "next/link";
import { cn } from "@/lib/utils";
import { ArrowRight, CalendarDays, Image as ImageIcon, MapPin } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Heading, Mono, Text } from "@/components/ui/typography";
import { formatTripMoney, moneyRange } from "@/lib/travel/format";
import { formatDayRange } from "@/lib/utils/date";
import type { PublicBundleTrip, PublicTripBundle } from "@/types/travel";

import { TripPhoto } from "./trip-photo";

type Bill = { low: number; high: number; paid: number; currency: string };

/**
 * The reader's bill over every trip, when there is one figure to give: each
 * trip carries their part, and all of them in one currency. Dollars and euros
 * are not added up.
 */
export function bundleBill(trips: PublicBundleTrip[]): Bill | null {
  const currencies = new Set(trips.map((trip) => trip.currency));
  if (currencies.size !== 1 || trips.some((trip) => !trip.scope)) return null;
  const bill = { low: 0, high: 0, paid: 0, currency: trips[0].currency };
  for (const { scope } of trips) {
    bill.low += scope!.owedLow;
    bill.high += scope!.owedHigh;
    bill.paid += scope!.paid;
  }
  return bill.high > 0 ? bill : null;
}

const leftOf = (low: number, paid: number): number => Math.max(0, low - paid);

/**
 * Several trips sent as one link: who they are for, what they come to
 * together, and a card for each that opens the trip as its own link shows
 * it. Nothing to press but the cards — a share link grants a view.
 */
export function PublicBundleView({ bundle, token }: { bundle: PublicTripBundle; token: string }): React.ReactElement {
  const { trips, memberName } = bundle;
  const bill = bundleBill(trips);
  const first = trips[0].startDate;
  const last = trips.reduce((day, trip) => {
    const end = trip.endDate ?? trip.startDate;
    return end > day ? end : day;
  }, first);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <Heading level="title" as="h1">
          {memberName ? `${memberName}'s trips` : "Trips shared with you"}
        </Heading>
        <Text variant="muted">
          {trips.length === 1 ? "1 trip" : `${trips.length} trips`} · <Mono>{formatDayRange(first, last)}</Mono>
        </Text>
      </header>

      {bill && (
        <Card>
          <CardHeader>
            <CardTitle as="h2">
              {memberName ? `${memberName}'s part` : "Your part"}, {trips.length === 2 ? "both trips" : `all ${trips.length} trips`}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <Mono className="text-xl font-semibold tabular-nums sm:text-2xl">
                {formatTripMoney(bill.paid, bill.currency)}
              </Mono>
              <Mono className="shrink-0 text-xs text-muted-foreground">
                of {moneyRange(bill.low, bill.high, bill.currency)}
              </Mono>
            </div>
            <Progress
              value={bill.low > 0 ? Math.min(100, (bill.paid / bill.low) * 100) : 100}
              aria-label="Paid so far"
            />
            <Text variant="small">
              {leftOf(bill.low, bill.paid) > 0
                ? `${formatTripMoney(leftOf(bill.low, bill.paid), bill.currency)} still to go`
                : "Covered against the low estimate."}
            </Text>
          </CardContent>
        </Card>
      )}

      <ul className={cn("grid gap-4 sm:grid-cols-2", trips.length >= 3 && "lg:grid-cols-3")}>
        {trips.map((trip) => (
          <li key={trip.token}>
            <BundleTripCard trip={trip} set={token} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function BundleTripCard({ trip, set }: { trip: PublicBundleTrip; set: string }): React.ReactElement {
  const { scope } = trip;
  const left = scope ? leftOf(scope.owedLow, scope.paid) : 0;
  return (
    <Link
      href={`/trips/${trip.token}?set=${set}`}
      className="group block h-full rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      <Card className="h-full overflow-hidden pt-0 ring-1 ring-transparent transition-shadow group-hover:ring-foreground/25">
        <div className="relative aspect-video w-full overflow-hidden bg-muted" style={{ backgroundColor: trip.color }}>
          {trip.coverPhotoUrl ? (
            <TripPhoto
              src={trip.coverPhotoUrl}
              alt=""
              sizes="(max-width: 640px) 100vw, 480px"
              fallback="none"
              className="transition-transform duration-300 ease-out group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
            />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center text-white/70">
              <ImageIcon aria-hidden className="size-10" />
            </div>
          )}
        </div>
        <CardContent className="flex flex-1 flex-col gap-2">
          <div className="flex items-start justify-between gap-2">
            <Heading level="h6" as="h2" className="line-clamp-2">
              {trip.title}
            </Heading>
            <ArrowRight
              aria-hidden
              className="mt-1 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
            />
          </div>
          {trip.destination && (
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <MapPin aria-hidden className="size-3.5 shrink-0" />
              <span className="line-clamp-1">{trip.destination}</span>
            </div>
          )}
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <CalendarDays aria-hidden className="size-3.5 shrink-0" />
            <Mono>{formatDayRange(trip.startDate, trip.endDate)}</Mono>
          </div>
          {scope && scope.owedHigh > 0 && (
            // Pinned to the bottom, so the figures line up across a row
            // whatever the titles above them run to.
            <div className="mt-auto flex items-baseline justify-between gap-2 border-t pt-3">
              <Mono className="text-sm font-semibold tabular-nums">
                {moneyRange(scope.owedLow, scope.owedHigh, trip.currency)}
              </Mono>
              <Text className="shrink-0 text-xs text-muted-foreground">
                {left > 0 ? `${formatTripMoney(left, trip.currency)} to go` : "Paid"}
              </Text>
            </div>
          )}
        </CardContent>
      </Card>
    </Link>
  );
}
