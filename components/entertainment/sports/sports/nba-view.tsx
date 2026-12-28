"use client";

import type { ReactElement } from "react";

import { Card, CardContent } from "@/components/ui/card";
import { Text } from "@/components/ui/typography";
import type { NbaConference, NbaCup as NbaCupData, NbaData, NbaStanding, NewsStory, Team } from "@/types/sports";

import { ConferenceStandings } from "../shared/conference-standings";
import { LeagueView, useTeamsMap } from "../shared/league-view";
import { TeamBadge } from "../shared/team-badge";
import { useMatchTime } from "../shared/time-zone-context";
import { NbaCup } from "./nba-cup";

type NbaViewProps = {
  data: NbaData;
  /** ESPN's NBA news; no News tab without any. */
  news?: NewsStory[];
  /** `?tab=news` opens on the news, `?tab=cup` on the Cup. */
  initialTab?: string;
  /** The NBA Cup, November to December: a tab of its own while there is one. */
  cup?: NbaCupData | null;
};

const CONFERENCES: ReadonlyArray<{ id: NbaConference; label: string; tableLabel: string }> = [
  { id: "east", label: "East", tableLabel: "Eastern Conference standings" },
  { id: "west", label: "West", tableLabel: "Western Conference standings" },
];

const COLUMNS: ReadonlyArray<{ label: string; short: string; value: (row: NbaStanding) => number | string }> = [
  { label: "Wins", short: "W", value: (row) => row.won },
  { label: "Losses", short: "L", value: (row) => row.lost },
  { label: "Games behind", short: "GB", value: (row) => (row.gamesBehind === 0 ? "—" : row.gamesBehind) },
];

export function NbaView({ data, news = [], initialTab, cup }: NbaViewProps): React.ReactElement {
  const teamsMap = useTeamsMap(data.teams);
  // ESPN's table rides along with balldontlie's games; a table invented next
  // to real scores is worse than none, so without it the games fill the row.
  const hasStandings = data.standings.length > 0;
  return (
    <LeagueView
      sportId="nba"
      title="NBA"
      subtitle={`Season ${data.season}`}
      games={data.games}
      teams={teamsMap}
      standings={data.standings}
      playoffs={data.playoffs ?? []}
      bracketLabel="Postseason"
      news={news}
      initialTab={initialTab}
      emptyTitle="No games scheduled right now."
      lead={<SeasonNote data={data} teamsMap={teamsMap} hasStandings={hasStandings} />}
      table={
        hasStandings && (
          <ConferenceStandings rows={data.standings} teams={teamsMap} conferences={CONFERENCES} columns={COLUMNS} />
        )
      }
      extraTab={cup ? { value: "cup", label: "NBA Cup", content: <NbaCup cup={cup} teams={teamsMap} /> } : undefined}
    />
  );
}

/**
 * Until the opener: who won last season, when this one tips off and, with no
 * table yet, when there will be one. Gone from the first regular-season game,
 * when the season's own results and table take over.
 */
function SeasonNote({
  data,
  teamsMap,
  hasStandings,
}: {
  data: NbaData;
  teamsMap: Map<string, Team>;
  hasStandings: boolean;
}): ReactElement | null {
  const format = useMatchTime();
  if (!data.tipOff) return null;
  const { champion } = data;
  const team = champion ? teamsMap.get(champion.teamId) : undefined;
  const detail = [
    `Tips off ${format.weekdayDay(data.tipOff)}`,
    !hasStandings && "Standings start with the opener",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Card size="sm">
      <CardContent className="flex items-center gap-3">
        {team && <TeamBadge team={team} size="lg" />}
        <div className="flex min-w-0 flex-col gap-0.5">
          {champion && (
            <Text weight="medium">
              {champion.season} champions: {champion.summary}
            </Text>
          )}
          <Text variant="small">{detail}</Text>
        </div>
      </CardContent>
    </Card>
  );
}
