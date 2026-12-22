"use client";

import { useCallback, useRef, useId, useMemo, useState, type ReactNode } from "react";

import { getTeamDetailsAction } from "@/app/actions/sports";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Eyebrow, Mono, Text } from "@/components/ui/typography";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import type { TeamDetailsData } from "@/schemas/sports";
import type { Match, Team, TeamDetails, TeamPlayer, TeamRosterGroup, TeamSheetSource } from "@/types/sports";

import { Portrait } from "./portrait";
import { ScoreCard } from "./score-card";
import { TeamBadge } from "./team-badge";
import { TeamPicksContext, usePickTeam } from "./team-filter-context";
import { TeamSheetContext, type TeamSheetOpener } from "./team-sheet-context";

type Loaded = { status: "loading" } | { status: "failed" } | { status: "ready"; details: TeamDetails };

/** A team read in the last few minutes opens at once; the server caches its games for as long. */
const FRESH_MS = 5 * 60_000;
const read = new Map<string, { at: number; details: TeamDetails }>();

function keyOf(source: TeamSheetSource, teamId: string): string {
  return source.sport === "football" ? `football:${source.league}:${teamId}` : `${source.sport}:${teamId}`;
}

function inputFor(source: TeamSheetSource, team: Team): TeamDetailsData {
  if (source.sport !== "football") return { sport: source.sport, teamId: team.id };
  return {
    sport: "football",
    league: source.league,
    teamId: team.id,
    name: team.name,
    shortName: team.shortName,
    ...(team.code ? { code: team.code } : {}),
  };
}

function freshRead(key: string): TeamDetails | null {
  const hit = read.get(key);
  return hit && Date.now() - hit.at < FRESH_MS ? hit.details : null;
}

/**
 * Gives every team named on the view (the table, the match cards) a sheet of
 * its own: a tap opens it, its details read then, once every few minutes.
 * `label` names the league in the sheet's header; `teamIds`, where given,
 * are the only teams with a sheet (a league's own clubs, not the ones its
 * clubs meet in other competitions).
 */
export function TeamSheetProvider({
  source,
  label,
  teamIds,
  children,
}: {
  source: TeamSheetSource;
  label: string;
  teamIds?: ReadonlySet<string>;
  children: ReactNode;
}): React.ReactElement {
  const hintId = useId();
  const [team, setTeam] = useState<Team | null>(null);
  // The sheet opens from no trigger of its own, so closing it hands the focus back here by hand.
  const openedFrom = useRef<HTMLElement | null>(null);
  const [loads, setLoads] = useState<ReadonlyMap<string, Loaded>>(() => new Map());

  const load = useCallback(
    (picked: Team): void => {
      const key = keyOf(source, picked.id);
      const settle = (state: Loaded): void => setLoads((prev) => new Map(prev).set(key, state));
      // Kept here too, so a sheet left open past the freshness window still has what it shows.
      const fresh = freshRead(key);
      if (fresh) return settle({ status: "ready", details: fresh });
      settle({ status: "loading" });
      getTeamDetailsAction(inputFor(source, picked))
        .then((result) => {
          if (!result.success) return settle({ status: "failed" });
          read.set(key, { at: Date.now(), details: result.data });
          settle({ status: "ready", details: result.data });
        })
        .catch(() => settle({ status: "failed" }));
    },
    [source]
  );

  const opener = useMemo(
    (): TeamSheetOpener => ({
      has: (teamId) => !teamIds || teamIds.has(teamId),
      open: (picked) => {
        openedFrom.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        setTeam(picked);
        load(picked);
      },
      hintId,
    }),
    [hintId, load, teamIds]
  );

  const key = team ? keyOf(source, team.id) : null;
  const cached = key ? freshRead(key) : null;
  const state: Loaded = cached ? { status: "ready", details: cached } : ((key ? loads.get(key) : undefined) ?? { status: "loading" });

  return (
    <TeamSheetContext.Provider value={opener}>
      {children}
      <span id={hintId} hidden>
        Shows this team&apos;s matches and players
      </span>
      <TeamSheet
        team={team}
        label={label}
        state={state}
        onRetry={() => team && load(team)}
        onClose={() => setTeam(null)}
        returnFocus={() => openedFrom.current?.focus()}
      />
    </TeamSheetContext.Provider>
  );
}

/**
 * One team's sheet: its games in every competition and its players, from
 * the right on a wide screen and from the bottom on a phone. Its button
 * narrows the view's match list to the team, where the list has its games.
 */
export function TeamSheet({
  team,
  label,
  state,
  onRetry,
  onClose,
  returnFocus,
}: {
  team: Team | null;
  label: string;
  state: Loaded;
  onRetry: () => void;
  onClose: () => void;
  returnFocus?: () => void;
}): React.ReactElement {
  const phone = useIsMobile();
  const picker = usePickTeam();
  // Kept while the sheet slides away, so its content does not vanish first.
  const [shown, setShown] = useState<Team | null>(team);
  if (team && team !== shown) setShown(team);
  const current = team ?? shown;
  const canPick = !!current && !!picker?.can(current.id);
  const only = !!current && !!picker?.only(current.id);

  return (
    <Sheet open={team !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side={phone ? "bottom" : "right"}
        className={cn("gap-0", phone ? "h-[85svh]" : "data-[side=right]:w-full")}
        onCloseAutoFocus={(e) => {
          if (!returnFocus) return;
          e.preventDefault();
          returnFocus();
        }}
      >
        {/* One region, on the page from the start, whose words change: announced as they do. */}
        <span role="status" className="sr-only">
          {current && state.status === "loading" ? `Loading ${current.name}…` : state.status === "failed" ? "Couldn't load this team" : ""}
        </span>
        {current && (
          <>
            <SheetHeader className="flex-row items-center gap-3 pr-12">
              <TeamBadge team={current} size="lg" />
              <div className="flex min-w-0 flex-col gap-0.5">
                <SheetTitle className="truncate text-base">{current.name}</SheetTitle>
                <SheetDescription className="truncate">{label}</SheetDescription>
              </div>
            </SheetHeader>
            {/* The view's own pickers stay outside: a team named in here is read, not tapped. */}
            <TeamPicksContext.Provider value={null}>
              <TeamSheetContext.Provider value={null}>
                <Tabs key={current.id} defaultValue="matches" className="min-h-0 flex-1 gap-0">
                  <TabsList variant="line" className="mx-4">
                    <TabsTrigger value="matches">Matches</TabsTrigger>
                    <TabsTrigger value="players">Players</TabsTrigger>
                  </TabsList>
                  <TabsContent value="matches" className="min-h-0 overflow-y-auto overscroll-contain px-4 py-4">
                    <SheetBody state={state} onRetry={onRetry} skeleton={<MatchesSkeleton />}>
                      {(details) => <TeamMatches details={details} />}
                    </SheetBody>
                  </TabsContent>
                  <TabsContent value="players" className="min-h-0 overflow-y-auto overscroll-contain px-4 py-4">
                    <SheetBody state={state} onRetry={onRetry} skeleton={<PlayersSkeleton />}>
                      {(details) => <TeamPlayers groups={details.groups} />}
                    </SheetBody>
                  </TabsContent>
                </Tabs>
              </TeamSheetContext.Provider>
            </TeamPicksContext.Provider>
            {canPick && (
              <SheetFooter className="border-t">
                <Button
                  variant={only ? "outline" : "default"}
                  onClick={() => {
                    picker?.pick(current.id);
                    onClose();
                  }}
                >
                  {only ? "Show every team" : "Show only this team's games"}
                </Button>
              </SheetFooter>
            )}
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function SheetBody({
  state,
  onRetry,
  skeleton,
  children,
}: {
  state: Loaded;
  onRetry: () => void;
  skeleton: ReactNode;
  children: (details: TeamDetails) => ReactNode;
}): React.ReactElement {
  if (state.status === "loading") {
    return <>{skeleton}</>;
  }
  if (state.status === "failed") {
    return (
      <EmptyState
        title="Couldn't load this team"
        description="ESPN didn't answer. Try again in a moment."
        action={
          <Button variant="outline" size="sm" onClick={onRetry}>
            Try again
          </Button>
        }
      />
    );
  }
  if (state.details.unresolved) {
    return (
      <EmptyState
        title="This club isn't listed at ESPN"
        description="Its players and its games in other competitions can't be shown."
      />
    );
  }
  return <>{children(state.details)}</>;
}

const FINISHED = new Set<Match["status"]>(["ft", "aet", "pen", "postponed", "cancelled"]);

/** Next games first, soonest at the top, then the results, latest at the top. */
function TeamMatches({ details }: { details: TeamDetails }): React.ReactElement {
  const teams = useMemo(
    () => new Map<string, Team>([details.team, ...details.teams].map((t) => [t.id, t])),
    [details]
  );
  const upcoming = details.matches.filter((m) => !FINISHED.has(m.status));
  const results = details.matches.filter((m) => FINISHED.has(m.status)).reverse();
  if (upcoming.length === 0 && results.length === 0) {
    return <EmptyState title="No games listed" description="ESPN has no results or fixtures for this team yet." />;
  }
  return (
    <div className="flex flex-col gap-6">
      {upcoming.length > 0 && <MatchGroup title="Upcoming" matches={upcoming} teams={teams} />}
      {results.length > 0 && <MatchGroup title="Results" matches={results} teams={teams} />}
    </div>
  );
}

function MatchGroup({
  title,
  matches,
  teams,
}: {
  title: string;
  matches: Match[];
  teams: Map<string, Team>;
}): React.ReactElement {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <Eyebrow asChild>
        <h3>{title}</h3>
      </Eyebrow>
      <ul role="list" className="flex flex-col gap-2">
        {matches.map((match) => (
          <ScoreCard key={match.id} as="li" match={match} teams={teams} className="ring-1 ring-border" />
        ))}
      </ul>
    </section>
  );
}

function TeamPlayers({ groups }: { groups: TeamRosterGroup[] }): React.ReactElement {
  if (groups.length === 0) {
    return <EmptyState title="No roster published" description="ESPN lists no players for this team yet." />;
  }
  return (
    <div className="flex flex-col gap-6">
      {groups.map((group) => (
        <section key={group.label} aria-label={group.label} className="flex flex-col gap-2">
          <Eyebrow asChild>
            <h3>{group.label}</h3>
          </Eyebrow>
          <ul role="list" className="flex flex-col divide-y divide-border">
            {group.players.map((player) => (
              <PlayerRow key={player.id} player={player} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function initials(name: string): string {
  const words = name.split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0], words.at(-1) ?? ""] : words;
  return letters.map((w) => w.charAt(0).toUpperCase()).join("");
}

function PlayerRow({ player }: { player: TeamPlayer }): React.ReactElement {
  const facts = [player.position, player.age !== null ? `${player.age} yrs` : null, player.country].filter(
    (f): f is string => !!f
  );
  return (
    <li className="flex items-center gap-3 py-2">
      <Portrait
        subject={{ name: player.name, imageUrl: player.photo ?? undefined }}
        size="md"
        fallback={
          <span className="grid size-full place-items-center rounded-full bg-muted text-2xs font-semibold text-muted-foreground">
            {initials(player.name)}
          </span>
        }
      />
      <Mono className="w-6 shrink-0 text-right text-xs text-muted-foreground">
        {player.jersey && <span className="sr-only">Number </span>}
        {player.jersey ?? ""}
      </Mono>
      <div className="flex min-w-0 flex-col">
        <Text as="span" weight="medium" className="truncate">
          {player.name}
        </Text>
        {facts.length > 0 && (
          <Text as="span" variant="small" className="truncate">
            {facts.join(" · ")}
          </Text>
        )}
      </div>
    </li>
  );
}

function MatchesSkeleton(): React.ReactElement {
  return (
    <div aria-hidden="true" data-skeleton-wave className="flex flex-col gap-2">
      <Skeleton className="h-3 w-16" />
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="grid grid-cols-[1fr_auto] items-center gap-3 rounded-xl px-3 py-2.5 ring-1 ring-border">
          <div className="flex flex-col gap-1.5">
            <Skeleton className="h-2.5 w-24" />
            <div className="flex items-center gap-2">
              <Skeleton className="size-6 rounded-full" />
              <Skeleton className="h-3.5 w-28" />
            </div>
            <div className="flex items-center gap-2">
              <Skeleton className="size-6 rounded-full" />
              <Skeleton className="h-3.5 w-20" />
            </div>
          </div>
          <div className="flex min-w-16 flex-col items-end gap-1 border-l pl-3">
            <Skeleton className="h-2.5 w-8" />
            <Skeleton className="h-2.5 w-12" />
          </div>
        </div>
      ))}
    </div>
  );
}

function PlayersSkeleton(): React.ReactElement {
  return (
    <div aria-hidden="true" data-skeleton-wave className="flex flex-col gap-2">
      <Skeleton className="h-3 w-20" />
      <div className="flex flex-col divide-y divide-border">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 py-2">
          <Skeleton className="size-7 rounded-full" />
          <Skeleton className="h-3 w-6" />
          <div className="flex flex-col gap-1.5">
            <Skeleton className={cn("h-3.5", i % 2 ? "w-28" : "w-36")} />
            <Skeleton className="h-2.5 w-24" />
          </div>
        </div>
      ))}
      </div>
    </div>
  );
}
