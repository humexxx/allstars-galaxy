import Link from "next/link";

import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Heading } from "@/components/ui/typography";
import type { ArenaTable } from "@/lib/sports/arena";
import { cn } from "@/lib/utils";
import type { Team } from "@/types/sports";

import { TeamBadge } from "../shared/team-badge";

/**
 * A competition's tables. The team is the row's header and a link to its
 * page; on a phone the name gives way to the club's code before the figures
 * do, so the last column (the one the table is sorted by) never scrolls off.
 */
export function LeagueTables({
  tables,
  teams,
  teamHref,
  highlightTeamId,
}: {
  tables: ArenaTable[];
  teams: Team[];
  teamHref: (teamId: string) => string;
  highlightTeamId?: string;
}): React.ReactElement {
  const byId = new Map(teams.map((t) => [t.id, t]));
  return (
    <div className={cn("grid items-start gap-4", tables.length > 1 && "xl:grid-cols-2")}>
      {tables.map((table, i) => (
        <Card key={table.label ?? i} size="sm">
          <CardContent className="flex flex-col gap-3">
            {table.label && (
              <Heading level="h6" as="h2">
                {table.label}
              </Heading>
            )}
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-8 text-right">#</TableHead>
                  <TableHead className="w-full">Team</TableHead>
                  {table.columns.map((column, c) => (
                    <TableHead
                      key={column.label}
                      title={column.title}
                      className={cn("text-right", c < table.columns.length - 3 && "hidden sm:table-cell")}
                    >
                      <abbr title={column.title} className="no-underline">
                        {column.label}
                      </abbr>
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {table.rows.map((row) => {
                  const team = byId.get(row.teamId);
                  if (!team) return null;
                  return (
                    <TableRow key={row.teamId} className={cn(row.teamId === highlightTeamId && "bg-primary/10")}>
                      <TableCell className="text-right font-mono text-xs text-muted-foreground tabular-nums">
                        {row.position}
                      </TableCell>
                      <TableHead scope="row" className="w-full max-w-0 font-normal">
                        <Link
                          href={teamHref(team.id)}
                          className="flex min-w-0 items-center gap-2 rounded-md py-1 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                        >
                          <TeamBadge team={team} size="sm" />
                          <span className="truncate">{team.shortName}</span>
                        </Link>
                      </TableHead>
                      {row.cells.map((cell, c) => (
                        <TableCell
                          key={c}
                          className={cn(
                            "text-right font-mono text-xs tabular-nums",
                            c < row.cells.length - 3 && "hidden sm:table-cell",
                            c === row.cells.length - 1 && "font-semibold"
                          )}
                        >
                          {cell}
                        </TableCell>
                      ))}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
