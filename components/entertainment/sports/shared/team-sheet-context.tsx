"use client";

import { createContext, useContext } from "react";

import type { Team } from "@/types/sports";

export type TeamSheetOpener = {
  /** Whether the team has a sheet: a club of the league on screen, not one met in another competition. */
  has: (teamId: string) => boolean;
  open: (team: Team) => void;
  /** The line that says what a tap on a team does. */
  hintId: string;
};

/** Set by `TeamSheetProvider` (`team-sheet.tsx`); null where a team has no sheet to open. */
export const TeamSheetContext = createContext<TeamSheetOpener | null>(null);

export function useTeamSheet(): TeamSheetOpener | null {
  return useContext(TeamSheetContext);
}
