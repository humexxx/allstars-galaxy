"use client";

import type { NewsStory, NflConference, NflData, NflStanding } from "@/types/sports";

import { ConferenceStandings } from "../shared/conference-standings";
import { LeagueView, useTeamsMap } from "../shared/league-view";

type NflViewProps = {
  data: NflData;
  /** ESPN's NFL news; no News tab without any. */
  news?: NewsStory[];
  /** `?tab=news` opens on the news. */
  initialTab?: string;
};

const CONFERENCES: ReadonlyArray<{ id: NflConference; label: string; tableLabel: string }> = [
  { id: "afc", label: "AFC", tableLabel: "AFC standings" },
  { id: "nfc", label: "NFC", tableLabel: "NFC standings" },
];

const COLUMNS: ReadonlyArray<{ label: string; short: string; value: (row: NflStanding) => number | string }> = [
  { label: "Wins", short: "W", value: (row) => row.wins },
  { label: "Losses", short: "L", value: (row) => row.losses },
  { label: "Ties", short: "T", value: (row) => row.ties },
];

export function NflView({ data, news = [], initialTab }: NflViewProps): React.ReactElement {
  const teamsMap = useTeamsMap(data.teams);
  return (
    <LeagueView
      sportId="nfl"
      title="American Football · NFL"
      subtitle={`Season ${data.season}`}
      games={data.games}
      teams={teamsMap}
      standings={data.standings}
      playoffs={data.playoffs}
      bracketLabel="Playoffs"
      news={news}
      initialTab={initialTab}
      emptyTitle="No games this week."
      table={<ConferenceStandings rows={data.standings} teams={teamsMap} conferences={CONFERENCES} columns={COLUMNS} />}
    />
  );
}
