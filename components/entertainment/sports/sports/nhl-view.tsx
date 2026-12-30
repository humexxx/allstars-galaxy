"use client";

import { roundInPlay } from "@/lib/sports/bracket";
import { splitSeasonLabel } from "@/lib/sports/season";
import type { NewsStory, NhlConference, NhlData, NhlStanding } from "@/types/sports";

import { ConferenceStandings } from "../shared/conference-standings";
import { LeagueView, useTeamsMap } from "../shared/league-view";

type NhlViewProps = {
  data: NhlData;
  /** ESPN's NHL news; no News tab without any. */
  news?: NewsStory[];
  /** `?tab=news` opens on the news. */
  initialTab?: string;
};

const CONFERENCES: ReadonlyArray<{ id: NhlConference; label: string; tableLabel: string }> = [
  { id: "east", label: "East", tableLabel: "Eastern Conference standings" },
  { id: "west", label: "West", tableLabel: "Western Conference standings" },
];

const COLUMNS: ReadonlyArray<{ label: string; short: string; value: (row: NhlStanding) => number | string }> = [
  { label: "Games played", short: "GP", value: (row) => row.gamesPlayed },
  { label: "Wins", short: "W", value: (row) => row.wins },
  { label: "Losses in regulation", short: "L", value: (row) => row.losses },
  { label: "Overtime losses", short: "OTL", value: (row) => row.otLosses },
  { label: "Points", short: "PTS", value: (row) => row.points },
];

export function NhlView({ data, news = [], initialTab }: NhlViewProps): React.ReactElement {
  const teamsMap = useTeamsMap(data.teams);
  return (
    <LeagueView
      sportId="nhl"
      title="Ice Hockey · NHL"
      subtitle={`Season ${splitSeasonLabel(data.season)}`}
      games={data.games}
      teams={teamsMap}
      standings={data.standings}
      playoffs={data.playoffs}
      bracketLabel="Playoffs"
      // The bracket leads while a series is on, and through the summer when
      // there are no games; a finished one waits behind its tab once the
      // season is back.
      opensOnBracket={roundInPlay(data.playoffs) !== undefined || data.games.length === 0}
      news={news}
      initialTab={initialTab}
      emptyTitle="No games scheduled right now."
      table={
        data.standings.length > 0 && (
          <ConferenceStandings
            rows={data.standings}
            teams={teamsMap}
            conferences={CONFERENCES}
            columns={COLUMNS}
            dense
          />
        )
      }
    />
  );
}
