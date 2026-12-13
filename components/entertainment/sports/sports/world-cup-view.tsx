"use client";

import { useMemo, type ReactNode } from "react";

import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Eyebrow } from "@/components/ui/typography";
import type { FootballLeagueData, NewsStory, Team } from "@/types/sports";

import { ChampionCard } from "../shared/champion-card";
import { KnockoutBracket } from "../shared/knockout-bracket";
import { NewsTab } from "../shared/news-list";
import { SportShell } from "../shared/sport-shell";
import { StandingsTable } from "../shared/standings-table";
import { TableCard } from "../shared/table-primitives";

type WorldCupViewProps = {
  data: FootballLeagueData;
  /** Football's competitions, under the title: the World Cup is one of its leagues. */
  leagues?: ReactNode;
  /** The same competitions as a row of chips (`CompetitionRail`). */
  rail?: ReactNode;
  /** ESPN's World Cup news; no News tab without any. */
  news?: NewsStory[];
  /** `?tab=`: the tab to open on, when the tournament has it. */
  initialTab?: string;
};

export function WorldCupView({
  data,
  leagues,
  rail,
  news = [],
  initialTab,
}: WorldCupViewProps): React.ReactElement {
  const teamsMap = useMemo(
    () => new Map<string, Team>(data.teams.map((t) => [t.id, t])),
    [data],
  );

  const hasKnockout = !!data.knockout && data.knockout.length > 0;
  const hasGroups = !!data.groups && data.groups.length > 0;
  // The groups, then the knockout, in the order they are played — and the
  // knockout to open on: it is what is decided last.
  const asked =
    (initialTab === "news" && news.length > 0) ||
    (initialTab === "knockout" && hasKnockout) ||
    (initialTab === "groups" && hasGroups)
      ? initialTab
      : null;
  const defaultTab = asked ?? (hasKnockout ? "knockout" : "groups");
  const final = data.knockout?.find((r) => r.id === "final")?.matches.at(-1);

  return (
    <Tabs defaultValue={defaultTab} className="gap-6">
      <SportShell
        emoji="🏆"
        title={data.league.name}
        subtitle={`${data.league.region} · ${data.league.season}`}
        titleMenu={leagues}
        rail={rail}
        tabs={
          <TabsList variant="line">
            {hasGroups && <TabsTrigger value="groups">Groups</TabsTrigger>}
            {hasKnockout && <TabsTrigger value="knockout">Knockout</TabsTrigger>}
            {news.length > 0 && <TabsTrigger value="news">News</TabsTrigger>}
          </TabsList>
        }
      >
        <div className="flex flex-col gap-4">
          {final?.winnerTeamId && (
            <ChampionCard
              competition={data.league.name}
              championId={final.winnerTeamId}
              final={final}
              teams={teamsMap}
            />
          )}
          <TabsContent value="knockout">
            {hasKnockout && data.knockout ? (
              <Card size="sm">
                <CardContent>
                  <KnockoutBracket rounds={data.knockout} teams={teamsMap} />
                </CardContent>
              </Card>
            ) : (
              <EmptyState title="The knockout stage hasn't started yet." />
            )}
          </TabsContent>

          <TabsContent value="groups">
            {hasGroups && data.groups ? (
              // Two to a row only once a row can hold two: any narrower, a
              // table is clipped before its points column.
              <div className="grid gap-4 @2xl:grid-cols-2">
                {data.groups.map((group) => (
                  <div key={group.label} className="flex min-w-0 flex-col gap-2">
                    <Eyebrow size="sm" asChild>
                      <h2>{group.label}</h2>
                    </Eyebrow>
                    <TableCard>
                      <StandingsTable
                        standings={group.standings}
                        teams={teamsMap}
                        competition="world-cup"
                        label={group.label}
                      />
                    </TableCard>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState title="Group tables are not available." />
            )}
          </TabsContent>

          {news.length > 0 && (
            <TabsContent value="news">
              <NewsTab stories={news} interest={{ names: [] }} />
            </TabsContent>
          )}
        </div>
      </SportShell>
    </Tabs>
  );
}
