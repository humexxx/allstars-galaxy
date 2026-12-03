import Link from "next/link";
import { MapPinOff } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Eyebrow, Heading, Mono, Text } from "@/components/ui/typography";
import { countryFlag } from "@/lib/travel/airports";
import type { MapShape } from "@/lib/travel/map-geometry";
import { formatDayRange } from "@/lib/utils/date";
import type { TravelMap } from "@/types/travel";

import type { AreaInfo } from "./map-layers";
import { MAP_STATES, STATE_LABEL, tripCount, tripPath } from "./map-style";

const TRIP_STATE_LABEL = { past: "Visited", current: "There now", upcoming: "Upcoming" } as const;

/** Under the whole world: the countries as a list, which is also how a keyboard or a phone opens one. */
export function WorldPanel({
  map,
  areas,
  onOpen,
}: {
  map: TravelMap;
  areas: Readonly<Record<string, AreaInfo>>;
  onOpen: (country: string) => void;
}): React.ReactElement {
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
          None of your trips is on the map yet. Write a city or a country in a trip&apos;s destination and it appears here.
        </Text>
      )}
      {groups.map(({ state, countries: list }) => (
        <section key={state} className="flex flex-col gap-3">
          <Eyebrow asChild>
            <h2>{STATE_LABEL[state]}</h2>
          </Eyebrow>
          <ul className="flex flex-wrap gap-2">
            {list.map(([code, area]) => (
              <li key={code}>
                <Button variant="outline" size="sm" onClick={() => onOpen(code)}>
                  <span aria-hidden>{countryFlag(code)}</span>
                  {area.name}
                  <Mono className="text-xs text-muted-foreground">
                    <span className="sr-only">, </span>
                    {area.tripIds.length}
                    <span className="sr-only"> {area.tripIds.length === 1 ? "trip" : "trips"}</span>
                  </Mono>
                </Button>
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
}: {
  country: MapShape;
  map: TravelMap;
  area: AreaInfo | undefined;
}): React.ReactElement {
  const trips = (map.countries[country.id]?.tripIds ?? []).map((id) => map.trips[id]);
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <Heading level="h3" asChild>
          <h2>
            <span aria-hidden>{countryFlag(country.id)} </span>
            {country.name}
          </h2>
        </Heading>
        <Text variant="small">{area ? `${STATE_LABEL[area.state]} · ${tripCount(trips.length)}` : "No trips here yet"}</Text>
      </div>
      {trips.length > 0 && (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {trips.map((trip) => {
            const here = trip.regions.filter((code) => code.startsWith(`${country.id}-`)).map((code) => map.regions[code].name);
            return (
              <li key={trip.id}>
                <Link
                  href={tripPath(trip.id)}
                  className="flex h-full flex-col gap-1 rounded-lg bg-card p-3 ring-1 ring-foreground/10 transition-shadow hover:shadow-md hover:ring-foreground/15"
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
    </section>
  );
}
