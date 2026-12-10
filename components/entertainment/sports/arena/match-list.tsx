"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Mono, Text } from "@/components/ui/typography";
import { isFinished } from "@/lib/sports/arena";
import { cn } from "@/lib/utils";
import type { HighlightSource, Match, Team } from "@/types/sports";

import { GameHighlightsButton } from "../shared/game-highlights";
import { TeamBadge } from "../shared/team-badge";
import { useMatchTime } from "../shared/time-zone-context";

const PAGE = 24;

type Side = "upcoming" | "results";

function TeamLine({
  team,
  href,
  score,
  won,
  faded,
}: {
  team: Team;
  href: string | null;
  score: number | null;
  won: boolean;
  faded: boolean;
}): React.ReactElement {
  const name = (
    <>
      <TeamBadge team={team} size="sm" />
      <span className="min-w-0 truncate">{team.name}</span>
    </>
  );
  return (
    <div className={cn("flex items-center justify-between gap-3", faded && "text-muted-foreground", won && "font-semibold")}>
      {href ? (
        <Link
          href={href}
          className="flex min-w-0 items-center gap-2 rounded-md py-1 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {name}
        </Link>
      ) : (
        <span className="flex min-w-0 items-center gap-2 py-1">{name}</span>
      )}
      {score !== null && <Mono className="tabular-nums">{score}</Mono>}
    </div>
  );
}

function statusOf(match: Match): string {
  if (match.statusText) return match.statusText.short;
  if (match.status === "live") return match.minute ? `${match.minute}\u2032` : "Live";
  if (match.status === "postponed") return "Postponed";
  if (match.status === "cancelled") return "Cancelled";
  return match.status === "aet" ? "AET" : match.status === "pen" ? "Pens" : "FT";
}

/**
 * Games as a list a thumb can read: what is coming and what was played are
 * two halves, chosen by a switch, never one long page to scroll back through.
 * Every team is a link to its own page, and a finished game with clips has
 * its Watch button on the card.
 */
export function MatchList({
  matches,
  teams,
  teamPaths,
  highlights,
  emptyTitle = "No games yet",
}: {
  matches: Match[];
  teams: Team[];
  /** Each team's page; none for a team without one here (an opponent from another competition). */
  teamPaths: Readonly<Record<string, string>>;
  highlights: HighlightSource | null;
  emptyTitle?: string;
}): React.ReactElement {
  const format = useMatchTime();
  const byId = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const { upcoming, results } = useMemo(() => {
    const known = matches.filter((m) => byId.has(m.homeTeamId) && byId.has(m.awayTeamId));
    return {
      upcoming: known.filter((m) => !isFinished(m)).sort((a, b) => a.kickoff.localeCompare(b.kickoff)),
      results: known.filter(isFinished).sort((a, b) => b.kickoff.localeCompare(a.kickoff)),
    };
  }, [matches, byId]);
  const [side, setSide] = useState<Side>(upcoming.length > 0 ? "upcoming" : "results");
  const [shown, setShown] = useState(PAGE);

  if (upcoming.length === 0 && results.length === 0) return <EmptyState title={emptyTitle} />;

  const list = side === "upcoming" ? upcoming : results;
  const days: Array<{ day: string; games: Match[] }> = [];
  for (const match of list.slice(0, shown)) {
    const day = format.longDay(match.kickoff);
    const last = days.at(-1);
    if (last?.day === day) last.games.push(match);
    else days.push({ day, games: [match] });
  }

  return (
    <div className="flex flex-col gap-4">
      <ToggleGroup
        type="single"
        value={side}
        onValueChange={(next) => {
          if (next) {
            setSide(next as Side);
            setShown(PAGE);
          }
        }}
        variant="outline"
        aria-label="Which games"
        className="w-full sm:w-auto"
      >
        <ToggleGroupItem value="upcoming" className="flex-1 sm:flex-none">
          Upcoming
        </ToggleGroupItem>
        <ToggleGroupItem value="results" className="flex-1 sm:flex-none">
          Results
        </ToggleGroupItem>
      </ToggleGroup>

      {list.length === 0 ? (
        <EmptyState title={side === "upcoming" ? "Nothing scheduled" : "Nothing played yet"} />
      ) : (
        days.map(({ day, games }) => (
          <section key={day} className="flex flex-col gap-2">
            <Text className="text-sm text-muted-foreground">{day}</Text>
            <ul className="grid gap-2 lg:grid-cols-2">
              {games.map((match) => {
                const home = byId.get(match.homeTeamId)!;
                const away = byId.get(match.awayTeamId)!;
                const done = isFinished(match);
                const live = match.status === "live";
                const homeWon = done && (match.homeScore ?? 0) > (match.awayScore ?? 0);
                const awayWon = done && (match.awayScore ?? 0) > (match.homeScore ?? 0);
                return (
                  <li key={match.id} className="flex flex-col gap-2 rounded-xl border bg-card p-3">
                    <div className="flex items-stretch gap-3">
                      <div className="flex min-w-0 flex-1 flex-col text-sm">
                        <TeamLine team={home} href={teamPaths[home.id] ?? null} score={match.homeScore} won={homeWon} faded={awayWon} />
                        <TeamLine team={away} href={teamPaths[away.id] ?? null} score={match.awayScore} won={awayWon} faded={homeWon} />
                      </div>
                      <div className="flex w-20 shrink-0 flex-col items-end justify-center gap-1 border-l pl-3 text-right">
                        {done || live || match.status === "postponed" || match.status === "cancelled" ? (
                          <Mono className={cn("text-xs", live ? "text-destructive" : "text-muted-foreground")}>
                            {statusOf(match)}
                          </Mono>
                        ) : (
                          <Mono className="text-xs">{format.time(match.kickoff)}</Mono>
                        )}
                        {match.highlightsId && highlights && (
                          <GameHighlightsButton
                            source={highlights}
                            game={{
                              eventId: match.highlightsId,
                              kickoff: match.kickoff,
                              title: `${home.name} v ${away.name}`,
                            }}
                          />
                        )}
                      </div>
                    </div>
                    {(match.stageLabel || match.broadcasts?.length) && (
                      <Text className="truncate text-xs text-muted-foreground">
                        {[match.stageLabel, match.broadcasts?.join(", ")].filter(Boolean).join(" · ")}
                      </Text>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}

      {list.length > shown && (
        <Button variant="outline" onClick={() => setShown((n) => n + PAGE)} className="self-center">
          Show more
        </Button>
      )}
    </div>
  );
}
