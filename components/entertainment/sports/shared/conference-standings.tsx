"use client";

import { useState } from "react";

import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import type { Team } from "@/types/sports";

import { StandingsTeamCell } from "./league-view";
import { ShowMoreRows, useShownRows } from "./show-more";
import { SportsTh, TableCellNum } from "./table-primitives";

type ConferenceRow<C extends string> = { teamId: string; position: number; conference: C };

type ConferenceStandingsProps<S extends ConferenceRow<C>, C extends string> = {
  rows: readonly S[];
  teams: Map<string, Team>;
  /** The first one is shown first. `tableLabel` names the table for a screen reader. */
  conferences: ReadonlyArray<{ id: C; label: string; tableLabel: string }>;
  /** The figures after the team; `label` is what the short header stands for. */
  columns: ReadonlyArray<{ label: string; short: string; value: (row: S) => number | string }>;
  /**
   * For five figures and a name in a third of the row: the figures keep tight
   * padding and the name gives way, cut short rather than pushing the table
   * past its card.
   */
  dense?: boolean;
};

/** A league's table by conference, one at a time (NBA, NFL, NHL). */
export function ConferenceStandings<S extends ConferenceRow<C>, C extends string>({
  rows,
  teams,
  conferences,
  columns,
  dense = false,
}: ConferenceStandingsProps<S, C>): React.ReactElement {
  const [conference, setConference] = useState<C>(conferences[0].id);
  const ranked = rows
    .filter((s) => s.conference === conference)
    .sort((a, b) => a.position - b.position);
  const shownRows = useShownRows(ranked, conference);

  return (
    <Card size="sm">
      <CardContent className="flex flex-col gap-3">
        {/* A segmented control: both conferences share the one table below. */}
        <ToggleGroup
          type="single"
          size="sm"
          value={conference}
          onValueChange={(v) => v && setConference(v as C)}
          aria-label="Conference"
        >
          {conferences.map((c) => (
            <ToggleGroupItem key={c.id} value={c.id}>
              {c.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <Table aria-label={conferences.find((c) => c.id === conference)?.tableLabel}>
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40">
              <SportsTh className="w-8" label="Seed">
                #
              </SportsTh>
              <SportsTh>Team</SportsTh>
              {columns.map((column) => (
                <SportsTh key={column.short} className={cn(dense && "px-1", "text-center")} label={column.label}>
                  {column.short}
                </SportsTh>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {shownRows.shown.map((row) => (
              <TableRow key={row.teamId} className="hover:bg-transparent">
                <TableCell className="text-sm tabular-nums text-muted-foreground">
                  {row.position}
                </TableCell>
                <StandingsTeamCell
                  team={teams.get(row.teamId)}
                  teamId={row.teamId}
                  isLeader={row.position === 1}
                />
                {columns.map((column) => (
                  <TableCellNum key={column.short} value={column.value(row)} className={dense ? "px-1" : undefined} />
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <ShowMoreRows rows={shownRows} />
      </CardContent>
    </Card>
  );
}
