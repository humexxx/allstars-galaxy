"use client";

import { useTransition } from "react";
import Link from "next/link";
import { MapPin, MapPinOff, Trash2 } from "lucide-react";

import { deleteVisitAction } from "@/app/actions/travel";
import { runAction } from "@/lib/actions/run";

import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { Skeleton } from "@/components/ui/skeleton";
import { Heading, Mono, Text } from "@/components/ui/typography";
import { countryFlag } from "@/lib/travel/airports";
import type { MapShape } from "@/lib/travel/map-geometry";
import { formatDayRange } from "@/lib/utils/date";
import type { TravelMap, TravelMapVisit } from "@/types/travel";

import type { AreaInfo } from "./map-layers";
import { areaCount, MAP_STATES, STATE_LABEL, tripPath, visitWhen } from "./map-style";

const TRIP_STATE_LABEL = { past: "Visited", current: "There now", upcoming: "Upcoming" } as const;

const COUNTRY_GRID = "grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5";

/** What the number on a country's button counts: trips, or times once logged visits are among them. */
function timesNoun(trips: number, visits: number): string {
  if (visits === 0) return trips === 1 ? "trip" : "trips";
  return trips + visits === 1 ? "visit" : "times";
}

/** Under the whole world: the countries as a list, which is also how a keyboard or a phone opens one. */
export function WorldPanel({
  map,
  areas,
  onOpen,
  loading = false,
}: {
  map: TravelMap;
  areas: Readonly<Record<string, AreaInfo>>;
  onOpen: (country: string) => void;
  /** The trips are still being placed: the list's shape stands in for it. */
  loading?: boolean;
}): React.ReactElement {
  if (loading) {
    return (
      <div role="status" aria-label="Placing your trips on the map" className="flex flex-col gap-3">
        <Skeleton className="my-1 h-4 w-16 sm:h-5" />
        <div className={COUNTRY_GRID}>
          {Array.from({ length: 6 }, (_, n) => (
            <Skeleton key={n} className="h-11 rounded-lg" />
          ))}
        </div>
      </div>
    );
  }
  const countries = Object.entries(map.countries).sort(([, a], [, b]) => a.name.localeCompare(b.name));
  const groups = MAP_STATES.map((state) => ({
    state,
    countries: countries.filter(([code]) => areas[code]?.state === state),
  })).filter((group) => group.countries.length > 0);
  // One mention a place, however many trips name it.
  const unplaced = [...new Set(map.unplaced.map((u) => u.text))];

  return (
    <div className="flex flex-col gap-6">
      {groups.length === 0 && (
        <Text variant="small">
          None of your trips is on the map yet. Write a city or a country in a trip&apos;s destination, or log a place
          you have been, and it appears here.
        </Text>
      )}
      {groups.map(({ state, countries: list }) => (
        <section key={state} className="flex flex-col gap-3">
          <Heading level="h5" as="h2">
            {STATE_LABEL[state]}
          </Heading>
          {/* Columns, not a cloud of chips: names of every length line up and the counts share an edge. */}
          <ul className={COUNTRY_GRID}>
            {list.map(([code, area]) => (
              <li key={code} className="min-w-0">
                <button
                  type="button"
                  onClick={() => onOpen(code)}
                  title={area.name}
                  className="flex h-11 w-full items-center gap-2 rounded-lg bg-card px-3 text-left text-sm ring-1 ring-foreground/10 transition-colors outline-none hover:bg-muted/40 hover:ring-foreground/25 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span aria-hidden className="shrink-0">
                    {countryFlag(code)}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-medium">{area.name}</span>
                  <Mono className="shrink-0 text-xs text-muted-foreground">
                    <span className="sr-only">, </span>
                    {area.tripIds.length + (area.visitIds?.length ?? 0)}
                    <span className="sr-only"> {timesNoun(area.tripIds.length, area.visitIds?.length ?? 0)}</span>
                  </Mono>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {unplaced.length > 0 && (
        <p className="flex items-start gap-2 text-xs text-muted-foreground">
          <MapPinOff aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          <span>
            Not on the map: {unplaced.join(", ")}. Add its city or country to the trip&apos;s destination to place it.
          </span>
        </p>
      )}
    </div>
  );
}

/** Under one country: its trips, each a way into the trip, with the regions it touches there. */
export function CountryPanel({
  country,
  map,
  area,
  onChanged,
}: {
  country: MapShape;
  map: TravelMap;
  area: AreaInfo | undefined;
  /** A visit was removed from the list. */
  onChanged: () => void;
}): React.ReactElement {
  const trips = (map.countries[country.id]?.tripIds ?? []).map((id) => map.trips[id]);
  const visits = (map.countries[country.id]?.visitIds ?? []).flatMap((id) => map.visits?.[id] ?? []);
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <Heading level="h5" asChild>
          <h2>
            <span aria-hidden>{countryFlag(country.id)} </span>
            {country.name}
          </h2>
        </Heading>
        <Text variant="small">{area ? `${STATE_LABEL[area.state]} · ${areaCount(trips.length, visits.length)}` : "No trips here yet"}</Text>
      </div>
      {trips.length > 0 && (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {trips.map((trip) => {
            const here = trip.regions.filter((code) => code.startsWith(`${country.id}-`)).map((code) => map.regions[code].name);
            return (
              <li key={trip.id}>
                <Link
                  href={tripPath(trip.id)}
                  className="flex h-full flex-col gap-1 rounded-lg bg-card p-3 ring-1 ring-foreground/10 transition-shadow hover:ring-foreground/25"
                >
                  <span className="flex items-center gap-2 text-sm font-medium">
                    <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: trip.color }} />
                    <span className="truncate">{trip.title}</span>
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {TRIP_STATE_LABEL[trip.state]} · {formatDayRange(trip.startDate, trip.endDate)}
                  </span>
                  {here.length > 0 && <span className="text-xs text-muted-foreground">{here.join(" · ")}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {visits.length > 0 && (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {visits.map((visit) => (
            <VisitCard key={visit.id} visit={visit} onRemoved={onChanged} />
          ))}
        </ul>
      )}
    </section>
  );
}

/** A logged visit: no trip behind it to open, so what it offers is a way to take it back. */
function VisitCard({ visit, onRemoved }: { visit: TravelMapVisit; onRemoved: () => void }): React.ReactElement {
  const [removing, startRemoving] = useTransition();
  const remove = (): void => {
    startRemoving(async () => {
      const { ok } = await runAction(deleteVisitAction(visit.id), {
        success: `${visit.place} removed from your map`,
        failure: `Could not remove ${visit.place}`,
      });
      if (ok) onRemoved();
    });
  };
  return (
    <li className="flex items-start gap-2 rounded-lg border border-dashed p-3">
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex items-center gap-2 text-sm font-medium">
          <MapPin aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate">{visit.place}</span>
        </span>
        <span className="text-xs text-muted-foreground">Logged visit{visitWhen(visit) ? ` · ${visitWhen(visit)}` : ""}</span>
        {visit.note && <span className="line-clamp-2 text-xs text-muted-foreground">{visit.note}</span>}
      </span>
      <ConfirmAction
        title={`Remove ${visit.place} from your map?`}
        description="The logged visit is deleted. This cannot be undone."
        confirmLabel="Remove"
        onConfirm={remove}
      >
        <Button
          variant="ghost"
          size="icon-sm"
          className="-mt-1 -mr-1 shrink-0 text-muted-foreground"
          aria-label={`Remove ${visit.place} from your map`}
          title="Remove from your map"
          disabled={removing}
        >
          <Trash2 />
        </Button>
      </ConfirmAction>
    </li>
  );
}
