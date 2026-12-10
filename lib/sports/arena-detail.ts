import { isBracketDrawn } from "@/lib/sports/bracket";
import type { DrawState, F1Race, F1SessionResult } from "@/types/sports";

export const RACE_VIEWS = ["overview", "sessions", "classification"] as const;
export type RaceView = (typeof RACE_VIEWS)[number];

export const RACE_VIEW_LABEL: Record<RaceView, string> = {
  overview: "Overview",
  sessions: "Sessions",
  classification: "Classification",
};

/** The sessions with an order of their own to show: a finished race's is its classification. */
export function tabledSessions(race: Pick<F1Race, "status">, sessions: F1SessionResult[]): F1SessionResult[] {
  return sessions.filter((s) => !(s.kind === "race" && race.status === "completed"));
}

/** A race's sections: the overview always, the rest once there is something in them. */
export function raceViews(race: Pick<F1Race, "status">, sessions: F1SessionResult[]): RaceView[] {
  return [
    "overview",
    ...(tabledSessions(race, sessions).length > 0 ? (["sessions"] as const) : []),
    ...(race.status === "completed" ? (["classification"] as const) : []),
  ];
}

export function raceViewFrom(value: string | undefined, views: RaceView[]): RaceView {
  return views.find((view) => view === value) ?? "overview";
}

export const TOURNAMENT_VIEWS = ["overview", "bracket"] as const;
export type TournamentView = (typeof TOURNAMENT_VIEWS)[number];

/** A tournament opens on its bracket, unless there is none to show yet. */
export function tournamentViewFrom(value: string | undefined, draw: DrawState): TournamentView {
  const named = TOURNAMENT_VIEWS.find((view) => view === value);
  if (named) return named;
  if (draw.status === "pending" || draw.status === "unavailable") return "overview";
  if (draw.status !== "ready") return "bracket";
  const { resultsHidden, rounds } = draw.draw;
  return resultsHidden || (rounds.length > 0 && isBracketDrawn(rounds)) ? "bracket" : "overview";
}
