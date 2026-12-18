"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight, Flag } from "lucide-react";
import { useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Eyebrow, Heading, Mono, Text } from "@/components/ui/typography";
import { isRaceWeekend, racesTabGroups, weekendPhrase } from "@/lib/sports/f1-weekend";
import { cn } from "@/lib/utils";
import { f1RacePath } from "@/lib/sports/paths";
import type { F1Data, F1Race, F1SessionResult, F1WeekendResults } from "@/types/sports";

import { F1CircuitOutline } from "./f1-circuit-outline";
import { racePlace, raceWhen, SprintBadge } from "./f1-race-labels";
import { ResultsLine, SessionList } from "./f1-race-parts";
import { StatusPill } from "./shared/status-pill";
import {
  EarlierPill,
  SectionHeading,
  TILE,
  TileSection,
  useRevealEarlier,
  ViewDetailsLink,
} from "./shared/tile-section";
import { useMatchTime } from "./shared/time-zone-context";
import { useNow } from "./use-now";

/**
 * F1's races, the left of its Overview: the race on now or next, large, then
 * every race still to come, then the ones run, latest first, brought in from
 * their heading as the match lists bring in earlier days (`useRevealEarlier`).
 * Every race opens its own page.
 *
 * Its own container, so the tiles follow the column's width rather than the
 * page's. Each part opens on a heading set like a day heading in the match
 * lists, which is what puts the first card level with the standings card
 * beside it (`OverviewSplit`).
 */
export function F1Races({
  data,
  weekend,
  justRunRound,
}: {
  data: F1Data;
  /** The sessions run so far of the race the page leads with, read with the page. */
  weekend?: F1WeekendResults;
  /**
   * The round just run (`justRunRace`): it leads, with its results, until the
   * reader moves on to the next race — as the dashboard card keeps it.
   */
  justRunRound?: number;
}): React.ReactElement {
  const format = useMatchTime();
  const groups = useMemo(() => racesTabGroups(data.races), [data.races]);
  const justRun = data.races.find((r) => r.round === justRunRound && r.status === "completed");
  const [onToNext, setOnToNext] = useState(false);
  const leadsJustRun = justRun !== undefined && !onToNext;
  const lead = leadsJustRun ? justRun : groups.featured;
  // While the race just run leads, it is not also the first of the earlier ones.
  // and the next race, out of the lead, is the first of those coming up.
  const played = leadsJustRun ? groups.justFinished.filter((r) => r !== justRun) : groups.justFinished;
  const comingUp = leadsJustRun && groups.featured ? [groups.featured, ...groups.comingUp] : groups.comingUp;
  const leadResults = lead && weekend?.round === lead.round ? weekend.sessions : [];
  const { listRef, earlier, next, reveal } = useRevealEarlier(played, { open: !groups.featured, attr: "data-race" });

  const heading = leadsJustRun ? "Just run" : lead?.status === "live" ? "On now" : "Next race";
  const toggle =
    justRun === undefined ? null : leadsJustRun ? (
      groups.featured && (
        <Button variant="outline" size="xs" className={PILL} onClick={() => setOnToNext(true)}>
          Next race
          <span className="sr-only">: {groups.featured.name}</span>
          <ArrowRight data-icon="inline-end" />
        </Button>
      )
    ) : (
      <Button variant="outline" size="xs" className={PILL} onClick={() => setOnToNext(false)}>
        <ArrowLeft data-icon="inline-start" />
        <span className="sr-only">Back to</span> {justRun.name}
      </Button>
    );

  return (
    <div ref={listRef} className="@container flex min-w-0 flex-col gap-6">
      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <SectionHeading>{heading}</SectionHeading>
          {toggle}
        </div>
        {lead ? (
          <FeaturedRace race={lead} results={leadResults} drivers={data.drivers} />
        ) : (
          <EmptyState
            icon={Flag}
            title={`The ${data.season} season is over`}
            description={seasonOverNote(data, format.shortDay)}
          />
        )}
      </section>

      {comingUp.length > 0 && (
        <TileSection title="Coming up">
          {comingUp.map((r) => (
            <RaceTile key={r.id} race={r} />
          ))}
        </TileSection>
      )}

      {/* Its line stands from the start, the pill on it: what a tap brings in
          lands right under it rather than past the races to come. */}
      {played.length > 0 && (
        <TileSection
          title="Earlier races"
          action={next.length > 0 && <EarlierPill detail={showRounds(next)} onClick={reveal} />}
        >
          {earlier.map((r) => (
            <RaceTile key={r.id} race={r} />
          ))}
        </TileSection>
      )}
    </div>
  );
}

/** The lead's switch, a pill like "Earlier" that keeps the heading's line (`RevealPill`). */
const PILL = "-my-1.5 rounded-full font-medium tracking-normal normal-case";

/** What a tap brings in: "Show rounds 13 – 15", or "Show round 13". */
function showRounds(races: F1Race[]): string {
  const rounds = races.map((r) => r.round).sort((a, b) => a - b);
  return rounds.length > 1
    ? `Show rounds ${rounds[0]} – ${rounds[rounds.length - 1]}`
    : `Show round ${rounds[0]}`;
}

/**
 * The weekend as it stands: on track, next up, or a race weekend under way.
 * Read from the browser's clock after mount, never the server's render.
 */
function WhatsNext({ race }: { race: F1Race }): React.ReactElement {
  const now = useNow();
  const phrase = now === null ? null : weekendPhrase(race, now);
  const weekend = now !== null && isRaceWeekend(race, now);
  return (
    // Holds a badge's height before mount, so the timetable does not jump.
    <div className="flex min-h-6 flex-wrap items-center gap-2">
      {weekend && phrase?.tone !== "live" && (
        <Badge variant="info" className="text-foreground">
          Race weekend
        </Badge>
      )}
      {phrase?.tone === "live" && <StatusPill status="live" label={phrase.text} />}
      {phrase && phrase.tone !== "live" && (
        <Text as="span" weight="medium">
          {phrase.text}
        </Text>
      )}
    </div>
  );
}

function FeaturedRace({
  race,
  results,
  drivers,
}: {
  race: F1Race;
  results: F1SessionResult[];
  drivers: F1Data["drivers"];
}): React.ReactElement {
  const format = useMatchTime();
  const now = useNow();
  return (
    // The card is not one big link that greys on hover: "View details"
    // opens the race's page, and the card itself stays still.
    <Card>
      {/* The circuit gets two-fifths of the card, centred in it: sized by
          what the sessions left over, it came out small and pushed right. */}
      <CardContent className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-5 @2xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] @2xl:gap-x-8">
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {/* "Next race" or "On now" is the heading above the card. */}
            <Eyebrow>Round {race.round}</Eyebrow>
            {race.sprint && <SprintBadge />}
          </div>
          <Heading level="h4" as="h3" className="flex items-center gap-2">
            <span aria-hidden className="text-xl leading-none sm:text-2xl">
              {race.flagEmoji}
            </span>
            {race.name}
          </Heading>
          <Text variant="muted">{racePlace(race)}</Text>
          <Mono className="text-sm">{raceWhen(race, format)}</Mono>
        </div>

        <F1CircuitOutline
          circuitId={race.circuitId}
          className="size-20 text-foreground @2xl:row-span-3 @2xl:size-auto @2xl:w-full @2xl:max-w-72 @2xl:place-self-center"
        />

        {/* Pinned to the first column: a circuit with no outline leaves the
            second one empty, and they would flow into it. */}
        <div className="col-span-2 @2xl:col-span-1 @2xl:col-start-1">
          {race.status === "completed" ? <ResultsLine race={race} /> : <WhatsNext race={race} />}
        </div>

        <div className="col-span-2 @2xl:col-span-1 @2xl:col-start-1">
          <SessionList race={race} format={format} now={now} results={results} drivers={drivers} />
        </div>

        <div className="col-span-2 flex justify-end">
          <ViewDetailsLink href={f1RacePath(race.round)} name={race.name} />
        </div>
      </CardContent>
    </Card>
  );
}

function RaceTile({ race }: { race: F1Race }): React.ReactElement {
  const format = useMatchTime();
  return (
    <Link href={f1RacePath(race.round)} data-race={race.id} className={cn(TILE, "gap-3")}>
      <span className="flex w-full items-start justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2">
          <span aria-hidden className="text-xl leading-none">
            {race.flagEmoji}
          </span>
          <span className="flex min-w-0 flex-col leading-tight">
            <Text variant="small" as="span">
              Round {race.round}
              {race.sprint && " · Sprint"}
            </Text>
            <Text as="span" weight="semibold" className="truncate">
              {race.name}
            </Text>
          </span>
        </span>
        <F1CircuitOutline circuitId={race.circuitId} className="size-10 text-muted-foreground" />
      </span>
      <span className="flex min-w-0 flex-col gap-1">
        <Text variant="small" as="span" className="truncate">
          {racePlace(race)}
        </Text>
        <Mono className="text-xs text-muted-foreground">{raceWhen(race, format)}</Mono>
      </span>
      {race.status === "completed" && (
        <span className="border-t pt-2">
          <ResultsLine race={race} />
        </span>
      )}
    </Link>
  );
}

/** Under "the season is over": when the next one starts, once that is known. */
function seasonOverNote(data: F1Data, shortDay: (value: string) => string): string {
  const next = data.nextSeason;
  const opener = next?.opener;
  if (!next) return "Every round is under Earlier races below.";
  if (!opener) {
    return `The ${next.season} calendar is not out yet. Every ${data.season} round is under Earlier races below.`;
  }
  return `The ${next.season} season starts ${shortDay(opener.startsAt ?? opener.date)} with the ${opener.name}, the first of ${next.rounds} rounds.`;
}
