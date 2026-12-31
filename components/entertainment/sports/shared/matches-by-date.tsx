"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { CalendarX, ChevronDown, History, ListFilter } from "lucide-react";

import { useReaderTimeZone } from "@/components/reader-time-zone";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { EmptyState } from "@/components/ui/empty-state";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Eyebrow, Heading } from "@/components/ui/typography";
import { matchDays, type MatchDay } from "@/lib/sports/match-days";
import { cn } from "@/lib/utils";
import type { Match, MatchStatus, Team } from "@/types/sports";

import { EASE, fadeIn, holdScrollStill, holdStill, SLIDE_MS } from "./reveal";
import { RevealPill } from "./reveal-pill";
import { ScoreCard } from "./score-card";
import { scrollParent } from "./scroll";
import { TeamBadge } from "./team-badge";
import { useTeamPicks } from "./team-picks";
import { useMatchTime, useSportsToday } from "./time-zone-context";

const FINISHED: ReadonlySet<MatchStatus> = new Set<MatchStatus>(["ft", "aet", "pen"]);
const UPCOMING: ReadonlySet<MatchStatus> = new Set<MatchStatus>(["live", "scheduled"]);

/** Days one tap of the clock brings in: a matchday, a week of the NFL, three NBA nights. */
const EARLIER_STEP = 3;

/**
 * Match days from today on that the list opens with, the rest behind "Later":
 * a season listed whole put the table thirteen phone screens down (the NHL's
 * 118 cards). A team plays once a day, so its own fixtures get a few more.
 */
const AHEAD_DAYS = 3;
const TEAM_AHEAD_DAYS = 5;

/** Results a team's own fixtures open on: one is a single day, too little to read its form by. */
const TEAM_RESULTS = 3;

/**
 * Where the list opens: far enough back for `results` results up to today,
 * so the freshest lead and what is next follows. The whole list needs one
 * day's; a season with no result yet opens on its first day, and one with
 * fewer than asked for on its first result.
 *
 * The whole list opens on today instead while today still has a game on or
 * to come: yesterday's results would push those a screen or two down a phone,
 * and they are one tap on "Earlier" away.
 */
export function openingDayIndex(days: MatchDay[], today: string, results = 1): number {
  if (results === 1) {
    const now = days.findIndex((d) => d.day === today);
    if (now >= 0 && days[now].matches.some((m) => UPCOMING.has(m.status))) {
      // A late game still in play started on the reader's yesterday: it is not "earlier".
      let open = now;
      while (open > 0 && days[open - 1].matches.some((m) => m.status === "live")) open--;
      return open;
    }
  }
  let seen = 0;
  let first = -1;
  for (let i = days.length - 1; i >= 0; i--) {
    const { day, matches } = days[i];
    if (day > today) continue;
    const played = matches.filter((m) => FINISHED.has(m.status)).length;
    if (played === 0) continue;
    seen += played;
    first = i;
    if (seen >= results) return i;
  }
  return Math.max(first, 0);
}

/**
 * Where the list stops, as the index after its last day: `ahead` match days
 * from today on, counted from the day it opens on. A single day left over is
 * shown rather than hidden behind a tap of its own.
 */
export function closingDayIndex(
  days: MatchDay[],
  today: string,
  from: number,
  ahead: number
): number {
  let seen = 0;
  for (let i = from; i < days.length; i++) {
    if (days[i].day < today) continue;
    seen += 1;
    if (seen === ahead) return days.length - (i + 1) <= 1 ? days.length : i + 1;
  }
  return days.length;
}

/** The stage every match of a day shares ("Matchday 5"), for its heading to say once. */
function sharedStage(list: Match[]): string | null {
  const stage = list[0]?.stageLabel;
  return stage && list.every((m) => m.stageLabel === stage) ? stage : null;
}

/** A run of days by its dates: "Oct 10 – Oct 14", or the one day. */
function dateRange(batch: MatchDay[], shortDay: (day: string) => string): string {
  if (batch.length === 0) return "";
  const first = shortDay(batch[0].day);
  return batch.length > 1 ? `${first} – ${shortDay(batch[batch.length - 1].day)}` : first;
}

/**
 * Every match, one day at a time: oldest first, each day under its own
 * heading in the reader's zone. A team filter, on the first day's heading,
 * narrows it to some teams' fixtures and results, opening on their last three
 * results. It opens on the teams last picked in this list and remembers a new
 * pick when its menu closes. Inside a view that shares its picks
 * (`TeamPicksProvider`), a tap on a team in the table or a card picks it too.
 *
 * The page is the only scroller. The list opens on its freshest results
 * rather than scrolling to them, with the days before behind a clock on the
 * first day's heading: a scroll on load never ran on a phone, where the list
 * had no box of its own to scroll. Each tap brings in a few more days above
 * without moving the page: the days on screen slide down to make room, the
 * new ones fade in where the reader is looking, and the clock stays on top
 * for the next few. Ahead it stops a few match days from today, the rest
 * behind "Later" under the last day, which brings them in the same few at a
 * time and hands the focus to the first of them.
 *
 * It opens on a day heading, not a label of its own, so that a column beside
 * it which opens on a line like one (`OverviewSplit`'s table) starts its card
 * level with the first match.
 */
export function MatchesByDate({
  matches,
  teams,
  filterTeamIds,
  emptyTitle = "No matches available yet",
  className,
}: {
  matches: Match[];
  teams: Map<string, Team>;
  /**
   * The teams the filter offers, where `matches` also holds games against
   * others (a club's cup ties beside its league): every team in them otherwise.
   */
  filterTeamIds?: ReadonlySet<string>;
  emptyTitle?: string;
  className?: string;
}): React.ReactElement {
  const timeZone = useReaderTimeZone();
  const format = useMatchTime();
  const today = useSportsToday();
  const { picks, setPicks, save } = useTeamPicks();
  // The filter's menu is the list's, not its pill's: the pill rides the first
  // day's heading, and a tick that changes which day comes first moves it to
  // another heading, while the menu stays open as it was, search and all.
  const [filterOpen, setFilterOpen] = useState(false);
  const pickedAtOpen = useRef("");
  const listRef = useRef<HTMLDivElement>(null);
  const reveal = useRef<{ tops: Map<string, number>; added: string[]; later?: boolean } | null>(
    null
  );

  const options = useMemo(() => {
    const ids = filterTeamIds ?? new Set(matches.flatMap((m) => [m.homeTeamId, m.awayTeamId]));
    return [...ids]
      .map((id) => teams.get(id))
      .filter((t): t is Team => Boolean(t))
      .sort((a, b) => a.shortName.localeCompare(b.shortName));
  }, [filterTeamIds, matches, teams]);

  // A remembered team that has left the list (relegated, knocked out) is
  // let go rather than leaving the list empty.
  const picked = useMemo(() => {
    const present = new Set(options.map((t) => t.id));
    return picks.filter((id) => present.has(id));
  }, [options, picks]);

  const days = useMemo(
    () => matchDays(matches, timeZone, new Set(picked)),
    [matches, picked, timeZone]
  );

  const filtering = options.length > 1;
  const crests = picked
    .map((id) => options.find((t) => t.id === id))
    .filter((t): t is Team => Boolean(t));

  // How many days before the opening one, and past the closing one, are
  // shown. Other teams, picked here or anywhere on the view, open on their
  // own freshest results and next few fixtures.
  const pickKey = sameTeams(picked);
  const [revealed, setRevealed] = useState({ pickKey, extra: 0, more: 0 });
  const { extra, more } = revealed.pickKey === pickKey ? revealed : { extra: 0, more: 0 };

  const ofTeams = picked.length > 0;
  const ahead = ofTeams ? TEAM_AHEAD_DAYS : AHEAD_DAYS;
  const opening = openingDayIndex(days, today, ofTeams ? TEAM_RESULTS : 1);
  const earlier = Math.max(0, opening - extra);
  const end = Math.min(days.length, closingDayIndex(days, today, opening, ahead) + more);
  const shown = days.slice(earlier, end);
  const step = Math.min(EARLIER_STEP, earlier);
  const laterBatch = days.slice(end, end + ahead);

  // The new days are in, above the ones that were shown, and the page has
  // not scrolled. The focus goes to the clock on the new first heading, for
  // the next few days, or to that heading's day once there are none.
  useLayoutEffect(() => {
    const done = reveal.current;
    const list = listRef.current;
    reveal.current = null;
    if (!done || !list) return;
    // Later days go in under the ones shown: nothing slides, and the focus
    // goes to the first of them, which is what the tap asked to read.
    const target = done.later
      ? list.querySelector<HTMLElement>(`[data-day="${done.added[0]}"]`)
      : (list.querySelector<HTMLElement>("[data-earlier]") ??
        list.querySelector<HTMLElement>("[data-day]"));
    target?.focus({ preventScroll: true });
    slideIn(list, done.tops, done.added);
  }, [extra, more]);

  // A pick can leave the new, shorter list starting above the screen: the
  // filter rides the first day's heading, stuck under the bar while that day
  // is read, and a team tapped in the table (under the list on a phone) is
  // further down still. Put its first day back under the bar; a list already
  // in view stays put.
  const pickedKey = useRef(pickKey);
  useLayoutEffect(() => {
    if (pickedKey.current === pickKey) return;
    pickedKey.current = pickKey;
    const first = listRef.current?.querySelector<HTMLElement>("[data-day]");
    if (first && hiddenUnderBar(first)) first.scrollIntoView({ block: "start" });
  }, [pickKey]);

  const revealEarlier = (): void => {
    const list = listRef.current;
    if (!list || step === 0) return;
    const tops = new Map<string, number>();
    for (const el of list.querySelectorAll<HTMLElement>("[data-day]")) {
      tops.set(el.dataset.day ?? "", el.getBoundingClientRect().top);
    }
    holdScrollStill(list);
    reveal.current = { tops, added: days.slice(earlier - step, earlier).map((d) => d.day) };
    setRevealed({ pickKey, extra: extra + step, more });
  };

  const revealLater = (): void => {
    if (laterBatch.length === 0) return;
    reveal.current = { tops: new Map(), added: laterBatch.map((d) => d.day), later: true };
    setRevealed({ pickKey, extra, more: more + laterBatch.length });
  };

  // Saved once, when the menu closes having changed: a run of ticks is one write.
  const openFilter = (open: boolean): void => {
    if (open) pickedAtOpen.current = pickKey;
    else if (pickKey !== pickedAtOpen.current) save(picked);
    setFilterOpen(open);
  };

  // What a tap brings in, by its dates: "Show Oct 10 – Oct 14", or one day.
  const earlierLabel = `Show ${dateRange(days.slice(earlier - step, earlier), format.shortDay)}`;
  const laterLabel = `Show ${dateRange(laterBatch, format.shortDay)}`;
  const daysLeft = days.length - end;

  return (
    // Its own container, so the columns follow the list's width: beside a
    // table it is two-thirds of the row, alone it is all of it.
    <section className={cn("@container flex min-w-0 flex-col", className)}>
      {days.length === 0 ? (
        <EmptyState icon={CalendarX} title={emptyTitle} />
      ) : (
        <Popover open={filterOpen} onOpenChange={openFilter}>
          <div ref={listRef} className="flex flex-col gap-4">
            {shown.map(({ day, matches: list }, i) => {
              const stage = sharedStage(list);
              return (
                // The heading's offset clears the sport bar (and on a phone the
                // app header above it), as the scroller's scroll padding does
                // for a day scrolled to: SPACING.md.
                <div key={day} data-day={day} tabIndex={-1} className="flex flex-col gap-2 outline-none">
                  {/* At least as tall as a `SectionHeading`, the table's beside it. */}
                  <div className="sticky top-12 z-10 flex min-h-8 items-center justify-between gap-2 bg-background py-1 sm:min-h-9 md:bg-background/75 md:backdrop-blur">
                    {/* The day alone: the controls beside it stay out of its name. */}
                    <Heading level="h6" as="h2" className="min-w-0">
                      {day === today && (
                        <>
                          <span className="text-primary">Today</span>
                          {" · "}
                        </>
                      )}
                      {/* Short in a narrow list, so the day, its stage and the
                          pills beside them keep to one line on a phone. */}
                      <span className="@xl:hidden">
                        {day === today ? format.shortDay(day) : format.weekdayDay(day)}
                      </span>
                      <span className="hidden @xl:inline">{format.longDay(day)}</span>
                      {stage && (
                        <>
                          {" · "}
                          <span className="whitespace-nowrap">{stage}</span>
                        </>
                      )}
                    </Heading>
                    {/* On the first day's line: the teams, then the days before. */}
                    {i === 0 && (filtering || earlier > 0) && (
                      <span className="flex items-center gap-1.5">
                        {filtering && <TeamFilterPill crests={crests} />}
                        {earlier > 0 && (
                          <RevealPill
                            icon={History}
                            label="Earlier"
                            detail={earlierLabel}
                            data-earlier
                            onClick={revealEarlier}
                          />
                        )}
                      </span>
                    )}
                  </div>
                  <ul role="list" className="grid gap-2 @xl:grid-cols-2 @5xl:grid-cols-3">
                    {list.map((match) => (
                      <ScoreCard key={match.id} as="li" match={match} teams={teams} hideDay hideStage={stage !== null} />
                    ))}
                  </ul>
                </div>
              );
            })}
            {daysLeft > 0 && (
              // What is left, then the tap that brings the next few in.
              <Eyebrow size="sm" as="div" className="flex items-center justify-between gap-2 py-1">
                <span className="min-w-0">
                  {daysLeft} more match {daysLeft === 1 ? "day" : "days"}
                </span>
                <RevealPill
                  icon={ChevronDown}
                  label="Later"
                  detail={laterLabel}
                  data-later
                  onClick={revealLater}
                />
              </Eyebrow>
            )}
          </div>
          {filtering && <TeamFilterMenu options={options} picked={picked} onPick={setPicks} />}
        </Popover>
      )}
    </section>
  );
}

/** A pick as a key that ignores the order the teams were ticked in. */
function sameTeams(ids: readonly string[]): string {
  return [...ids].sort().join(",");
}

/**
 * The days that were on screen slide from where they were to where they are
 * now (down, by the height of the days added), and the added days fade in
 * after them. Nothing moves for a reader who asked for less motion, or where
 * there is no Web Animations API (a test).
 */
function slideIn(list: HTMLElement, tops: Map<string, number>, added: string[]): void {
  if (holdStill(list)) return;
  for (const el of list.querySelectorAll<HTMLElement>("[data-day]")) {
    const day = el.dataset.day ?? "";
    const was = tops.get(day);
    if (was !== undefined) {
      const by = was - el.getBoundingClientRect().top;
      if (by !== 0) {
        el.animate([{ transform: `translateY(${by}px)` }, { transform: "none" }], {
          duration: SLIDE_MS,
          easing: EASE,
        });
      }
    } else if (added.includes(day)) {
      fadeIn(el, SLIDE_MS / 2);
    }
  }
}

/** Whether `day`'s top is up under the sport bar, which the scroller's scroll padding clears. */
function hiddenUnderBar(day: HTMLElement): boolean {
  const scroller = scrollParent(day);
  const margin = Number.parseFloat(getComputedStyle(day).scrollMarginTop) || 0;
  return day.getBoundingClientRect().top < (scroller?.getBoundingClientRect().top ?? 0) + margin;
}

/**
 * The team filter's pill, on the first day's heading line beside "Earlier",
 * set as that one is: a filter icon or the picked teams' crests, with what is
 * picked and a chevron once the list has room; on a phone the icons alone,
 * so the line keeps room for the day. Its name says which teams the crests
 * are.
 */
function TeamFilterPill({ crests }: { crests: Team[] }): React.ReactElement {
  const label =
    crests.length === 0
      ? "All teams"
      : crests.length === 1
        ? crests[0].shortName
        : `${crests.length} teams`;
  const names = crests.length > 1 ? ` (${crests.map((t) => t.shortName).join(", ")})` : "";

  return (
    <PopoverTrigger asChild>
      <Button
        variant="outline"
        size="xs"
        aria-label={`Filter by team: ${label}${names}`}
        className="-my-1.5 rounded-full font-medium tracking-normal normal-case"
      >
        {crests.length === 0 ? (
          <ListFilter data-icon="inline-start" />
        ) : (
          <span className="flex -space-x-1.5">
            {crests.slice(0, 3).map((t) => (
              <TeamBadge key={t.id} team={t} size="sm" className="size-4 ring-2 ring-background" />
            ))}
          </span>
        )}
        <span className="sr-only @md:not-sr-only">{label}</span>
        <ChevronDown data-icon="inline-end" className="@max-md:hidden" />
      </Button>
    </PopoverTrigger>
  );
}

/**
 * The filter's menu: several teams, with a search for a twenty- or
 * thirty-six-team league. The list behind it follows each tick. It is
 * rendered once, beside the days rather than under the pill (it is portalled,
 * so where it sits in the tree is all that changes), so a tick that moves the
 * pill to another day keeps the search, the highlight and the focus.
 *
 * A tick is `aria-checked`, not a selection: cmdk spends `aria-selected` on
 * its highlight, so the list is not `aria-multiselectable`.
 */
function TeamFilterMenu({
  options,
  picked,
  onPick,
}: {
  options: Team[];
  picked: readonly string[];
  onPick: (teamIds: readonly string[]) => void;
}): React.ReactElement {
  const chosen = new Set(picked);
  const toggle = (id: string): void =>
    onPick(chosen.has(id) ? picked.filter((p) => p !== id) : [...picked, id]);

  return (
    <PopoverContent aria-label="Filter by team" align="end" className="w-64 p-0">
      <Command label="Search teams">
        <CommandInput placeholder="Search teams…" />
        <CommandList label="Teams, pick one or more">
          <CommandEmpty>No team found.</CommandEmpty>
          {/* A rule under it rather than a separator, which a listbox may not hold. */}
          <CommandGroup className="border-b">
            <CommandItem
              value="All teams"
              data-checked={picked.length === 0}
              aria-checked={picked.length === 0}
              onSelect={() => onPick([])}
            >
              <ListFilter />
              All teams
            </CommandItem>
          </CommandGroup>
          <CommandGroup>
            {options.map((t) => (
              <CommandItem
                key={t.id}
                value={t.id}
                keywords={[t.shortName, t.name, t.code]}
                data-checked={chosen.has(t.id)}
                aria-checked={chosen.has(t.id)}
                onSelect={() => toggle(t.id)}
              >
                <TeamBadge team={t} size="sm" className="size-5" />
                {t.shortName}
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </Command>
    </PopoverContent>
  );
}
