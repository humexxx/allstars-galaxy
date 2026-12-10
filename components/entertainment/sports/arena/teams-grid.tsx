import Link from "next/link";

import type { Team } from "@/types/sports";

import { TeamBadge } from "../shared/team-badge";

/** Every team of the competition, each a door to its own page. */
export function TeamsGrid({ teams, teamHref }: { teams: Team[]; teamHref: (teamId: string) => string }): React.ReactElement {
  const sorted = [...teams].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {sorted.map((team) => (
        <li key={team.id}>
          <Link
            href={teamHref(team.id)}
            className="flex h-full items-center gap-3 rounded-xl border bg-card p-3 text-sm outline-none transition-colors hover:bg-muted/40 hover:ring-1 hover:ring-foreground/25 focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <TeamBadge team={team} size="md" />
            <span className="min-w-0 truncate">{team.shortName}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
