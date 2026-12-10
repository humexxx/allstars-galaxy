"use client";

import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Mono, Text } from "@/components/ui/typography";
import type { HighlightSource, Match, Team } from "@/types/sports";

import { GameHighlightsButton } from "../shared/game-highlights";
import { TeamBadge } from "../shared/team-badge";
import { useMatchTime } from "../shared/time-zone-context";

const PAGE = 18;

/**
 * Every game with a recap out, newest first: the highlights as a place of
 * their own, where they were a button to find game by game. The clips load
 * when a game is opened, never with the page.
 */
export function VideoList({
  matches,
  teams,
  highlights,
}: {
  matches: Match[];
  teams: Team[];
  highlights: HighlightSource;
}): React.ReactElement {
  const format = useMatchTime();
  const [shown, setShown] = useState(PAGE);
  const byId = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const games = useMemo(
    () =>
      matches
        .filter((m) => m.highlightsId && byId.has(m.homeTeamId) && byId.has(m.awayTeamId))
        .sort((a, b) => b.kickoff.localeCompare(a.kickoff)),
    [matches, byId]
  );
  if (games.length === 0) {
    return <EmptyState title="No highlights yet" description="A game's recap shows up here once it is published." />;
  }
  return (
    <div className="flex flex-col gap-4">
      <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {games.slice(0, shown).map((match) => {
          const home = byId.get(match.homeTeamId)!;
          const away = byId.get(match.awayTeamId)!;
          return (
            <li key={match.id} className="flex items-center gap-3 rounded-xl border bg-card p-3">
              <div className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
                {[
                  { team: home, score: match.homeScore },
                  { team: away, score: match.awayScore },
                ].map(({ team, score }) => (
                  <div key={team.id} className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2">
                      <TeamBadge team={team} size="sm" />
                      <span className="truncate">{team.shortName}</span>
                    </span>
                    <Mono className="tabular-nums">{score ?? ""}</Mono>
                  </div>
                ))}
                <Text className="text-xs text-muted-foreground">{format.weekdayDay(match.kickoff)}</Text>
              </div>
              <GameHighlightsButton
                source={highlights}
                game={{ eventId: match.highlightsId!, kickoff: match.kickoff, title: `${home.name} v ${away.name}` }}
              />
            </li>
          );
        })}
      </ul>
      {games.length > shown && (
        <Button variant="outline" onClick={() => setShown((n) => n + PAGE)} className="self-center">
          Show more
        </Button>
      )}
    </div>
  );
}
