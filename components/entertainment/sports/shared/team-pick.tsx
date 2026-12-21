"use client";

import type { ReactNode } from "react";

import { cn } from "@/lib/utils";
import type { Team } from "@/types/sports";

import { usePickTeam } from "./team-filter-context";
import { useTeamSheet } from "./team-sheet-context";

const TAPPABLE =
  "-mx-2 -my-1 cursor-pointer rounded-md px-2 py-1 text-left transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden";

/** Whether a team's name on this view answers a tap: a table row then keeps its own hover still. */
export function useTeamTappable(): boolean {
  const sheet = useTeamSheet();
  const picker = usePickTeam();
  return sheet !== null || picker !== null;
}

/**
 * A team's badge and name where a tap on them does something. Where the view
 * has team sheets (`TeamSheetProvider`), it opens the team's: its players and
 * its games in every competition, with the way to narrow the match list to
 * it. Elsewhere, where a match list follows it, a toggle that narrows the
 * list to the team's fixtures, pressed while it shows that team alone.
 * Otherwise the same content, inert.
 */
export function TeamPick({
  team,
  className,
  children,
}: {
  team: Team;
  className?: string;
  children: ReactNode;
}): React.ReactElement {
  const sheet = useTeamSheet();
  const picker = usePickTeam();
  const layout = cn("flex min-w-0 items-center gap-2", className);
  // Named by what it shows (the club's code in a narrow table), so a voice
  // user can say what they see; what a tap does is its description.
  if (sheet?.has(team.id)) {
    const only = picker?.only(team.id) ?? false;
    return (
      <button
        type="button"
        aria-haspopup="dialog"
        aria-describedby={sheet.hintId}
        data-picked={only || undefined}
        onClick={() => sheet.open(team)}
        className={cn(layout, TAPPABLE, "data-picked:bg-muted")}
      >
        {children}
        {only && <span className="sr-only">, only its games shown</span>}
      </button>
    );
  }
  // Where teams open sheets, one without a sheet (an opponent from another competition) does
  // nothing: a name that looks like the others never narrows the list behind the reader's back.
  if (sheet) return <span className={layout}>{children}</span>;
  if (!picker || !picker.can(team.id)) return <span className={layout}>{children}</span>;
  return (
    <button
      type="button"
      aria-pressed={picker.only(team.id)}
      aria-describedby={picker.hintId}
      onClick={() => picker.pick(team.id)}
      className={cn(layout, TAPPABLE, "aria-pressed:bg-muted")}
    >
      {children}
    </button>
  );
}
