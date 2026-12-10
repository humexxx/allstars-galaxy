import Link from "next/link";
import { ArrowRight, ListChecks, MapPin, Plane, Users } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Eyebrow, Heading, Mono } from "@/components/ui/typography";
import { formatDayRange, formatShortDay } from "@/lib/utils/date";
import { getDashboardTravelSummary } from "@/lib/services/travel-service";
import { daysBetween } from "@/lib/travel/calendar";
import { tripCountdown, tripNights } from "@/lib/travel/countdown";
import { cn } from "@/lib/utils";
import { getRequestTodayIso } from "@/lib/utils/request-today";
import type {
  DashboardTravelFeaturedTrip,
  DashboardTravelTripState,
} from "@/types/travel";

import { CategoryIcon } from "./category";
import { TripPhoto } from "./trip-photo";

const TRAVEL_PATH = "/portal/entertainment/travel-planner";

type DashboardTravelCardProps = {
  userId: string;
};

export async function DashboardTravelCard({ userId }: DashboardTravelCardProps) {
  const today = await getRequestTodayIso();
  const summary = await getDashboardTravelSummary(userId, today);

  // No trips, no card: the dashboard shows what there is, and Travel Planner
  // is where a first trip is made.
  if (summary.featured.length === 0) return null;

  const { featured, totalTrips, upcomingCount, inProgressCount } = summary;
  const subtitle = buildSubtitle({ totalTrips, upcomingCount, inProgressCount });

  return (
    <Card className="col-span-full">
      <CardHeader>
        <CardTitle as="h2" className="flex items-center gap-2">
          <Plane className="size-5" />
          Travel Planner
        </CardTitle>
        <CardDescription>{subtitle}</CardDescription>
        <CardAction>
          <Button variant="outline" size="sm" asChild>
            <Link href={TRAVEL_PATH}>
              Open <ArrowRight />
            </Link>
          </Button>
        </CardAction>
      </CardHeader>
      {/* Laid out on the card's width: two trips side by side when there is
          room for both, and only the first one on a phone, where a second
          cover photo would double the card's height. */}
      <CardContent className="@container">
        <div className={cn("grid gap-3", featured.length > 1 && "@3xl:grid-cols-2")}>
          {featured.map((trip, i) => (
            <FeaturedTripCard
              key={trip.id}
              trip={trip}
              today={today}
              className={cn(i > 0 && "hidden @3xl:block")}
            />
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function FeaturedTripCard({
  trip,
  today,
  className,
}: {
  trip: DashboardTravelFeaturedTrip;
  today: string;
  className?: string;
}) {
  const countdown = tripCountdown(trip, today);
  return (
    <Link
      href={`${TRAVEL_PATH}/${trip.id}`}
      className={cn(
        "@container group block overflow-hidden rounded-lg border bg-card transition-colors hover:bg-muted/40",
        className
      )}
    >
      {/* Sized by the tile, not the viewport: half a row on a desktop is
          narrower than the whole card on a tablet. */}
      <div className="grid h-full @sm:grid-cols-[10rem_1fr] @xl:grid-cols-[14rem_1fr]">
        <div
          className={cn(
            "relative aspect-video overflow-hidden @sm:aspect-auto @sm:h-full @sm:min-h-44",
            trip.state === "past" && "grayscale"
          )}
          // The trip colour under the photo too: it is what shows if the
          // cover link has died.
          style={{ backgroundColor: trip.color }}
        >
          {trip.coverPhotoUrl ? (
            <TripPhoto
              src={trip.coverPhotoUrl}
              alt={`${trip.title} cover photo`}
              sizes="(max-width: 640px) 100vw, 224px"
              fallback="none"
            />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center text-white/70">
              <Plane className="size-10" />
            </div>
          )}
          {/* The count sits on the photograph: dark under it rather than a
              theme tint, which no cover leaves readable. */}
          <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/75 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 flex flex-col p-3 text-white">
            <Mono className="text-3xl font-semibold leading-none">{countdown.figure}</Mono>
            <span className="mt-1 text-xs font-medium text-white/85">{countdown.unit}</span>
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-2 p-4">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <StateBadge state={trip.state} />
            <Mono className="text-xs text-muted-foreground">
              {formatDayRange(trip.startDate, trip.endDate)}
            </Mono>
            <Eyebrow>· {tripNights(trip)}</Eyebrow>
          </div>
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 flex-col gap-1">
              <Heading level="h6" as="h3" className="line-clamp-2">
                {trip.title}
              </Heading>
              {trip.destination && (
                <span className="inline-flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                  <MapPin className="size-3.5 shrink-0" />
                  <span className="truncate">{trip.destination}</span>
                </span>
              )}
            </div>
            <ArrowRight className="mt-1 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
          </div>
          {trip.next && (
            <div className="flex min-w-0 items-center gap-2 rounded-md bg-muted/50 p-2">
              <CategoryIcon category={trip.next.category} />
              <div className="flex min-w-0 flex-col">
                <Eyebrow>{trip.state === "in_progress" ? "Next" : "First up"}</Eyebrow>
                <span className="truncate text-sm font-medium">{trip.next.title}</span>
              </div>
              <Mono className="ml-auto shrink-0 text-xs text-muted-foreground">
                {nextDay(trip.next.on, today)}
              </Mono>
            </div>
          )}
          {/* Pinned to the bottom, so two tiles line up whatever is above. */}
          <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <ListChecks className="size-3.5" />
              <Mono>
                {trip.itemCount} {trip.itemCount === 1 ? "item" : "items"}
              </Mono>
            </span>
            {trip.travellers > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <Users className="size-3.5" />
                <Mono>
                  {trip.travellers} {trip.travellers === 1 ? "traveller" : "travellers"}
                </Mono>
              </span>
            )}
          </div>
        </div>
      </div>
    </Link>
  );
}

/** When the next entry is, the way one says it: "Today", "Tomorrow", else its day. */
function nextDay(on: string, today: string): string {
  const days = daysBetween(today, on);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  return formatShortDay(on);
}

/**
 * The Badge status variants rather than a colour chosen per card: happening
 * now is success, next is info, finished is a neutral outline.
 */
const STATE_BADGE: Record<
  DashboardTravelTripState,
  { label: string; variant: "success" | "info" | "outline" }
> = {
  in_progress: { label: "In progress", variant: "success" },
  upcoming: { label: "Upcoming", variant: "info" },
  past: { label: "Past", variant: "outline" },
};

function StateBadge({ state }: { state: DashboardTravelTripState }) {
  const { label, variant } = STATE_BADGE[state];
  return <Badge variant={variant}>{label}</Badge>;
}

function buildSubtitle({
  totalTrips,
  upcomingCount,
  inProgressCount,
}: {
  totalTrips: number;
  upcomingCount: number;
  inProgressCount: number;
}): string {
  const parts: string[] = [`${totalTrips} ${totalTrips === 1 ? "trip" : "trips"}`];
  if (inProgressCount > 0) {
    parts.push(`${inProgressCount} in progress`);
  }
  if (upcomingCount > 0) {
    parts.push(`${upcomingCount} upcoming`);
  }
  return parts.join(" · ");
}
