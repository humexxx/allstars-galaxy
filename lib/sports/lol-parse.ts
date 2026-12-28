import type { MatchStatus, Team } from "@/types/sports";
import { lolImage } from "./lol-images";

/**
 * Lolesports draws its logos for a dark background, so every logo sits on
 * one. T1's red logo on T1's red disc vanished, as did Fnatic's orange.
 */
const LOGO_DISC = "#222";

/** Discs for the teams drawn as initials, when the API sends no logo. */
const FALLBACK_COLOR_BY_CODE: Record<string, string> = {
  G2: "#FF1654",
  FNC: "#FF5800",
  T1: "#E2012D",
  GEN: "#AA8A00",
  TES: "#C8102E",
  JDG: "#1C1F2D",
};

type LolesportsTeamRef = {
  name: string;
  code: string;
  image?: string;
  result?: { outcome: "win" | "loss" | "tie" | null; gameWins: number };
  record?: { wins: number; losses: number };
};

export type LolesportsEvent = {
  startTime: string;
  state: "unstarted" | "inProgress" | "completed";
  type: "match" | "show";
  blockName?: string;
  league?: { slug?: string; name?: string };
  match?: {
    id: string;
    teams: LolesportsTeamRef[];
    strategy?: { type: "bestOf"; count: 1 | 3 | 5 };
  };
};

type LolesportsStandingTeam = {
  name: string;
  code: string;
  image?: string;
  record?: { wins: number; losses: number };
  result?: { outcome?: "win" | "loss" | "tie" | null; gameWins?: number } | null;
};

type LolesportsRanking = {
  ordinal: number;
  teams: LolesportsStandingTeam[];
};

export type LolesportsStandingsMatch = {
  id?: string;
  state?: LolesportsEvent["state"];
  teams: LolesportsStandingTeam[];
};

type LolesportsSection = {
  name?: string;
  rankings: LolesportsRanking[];
  matches?: LolesportsStandingsMatch[];
};

export type LolesportsStage = {
  name?: string;
  slug?: string;
  sections: LolesportsSection[];
};

export function teamIdFromCode(code: string): string {
  return code.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function toTeam(ref: { name: string; code: string; image?: string }): Team {
  return {
    id: teamIdFromCode(ref.code),
    name: ref.name,
    shortName: ref.name,
    code: ref.code,
    logoUrl: lolImage(ref.image),
    primaryColor: ref.image
      ? LOGO_DISC
      : (FALLBACK_COLOR_BY_CODE[ref.code.toUpperCase()] ?? LOGO_DISC),
  };
}

export function toMatchStatus(state: LolesportsEvent["state"]): MatchStatus {
  if (state === "inProgress") return "live";
  if (state === "completed") return "ft";
  return "scheduled";
}
