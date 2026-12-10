import { fromF1Wire } from "@/lib/sports/news";
import { arenaRacePath, arenaTournamentPath } from "@/lib/sports/paths";
import type { SportPayload } from "@/lib/sports/payload";
import type { NewsStory, RacquetData, RacquetSport, SportId } from "@/types/sports";

/** The sports played by one person or one crew at a time: a calendar and rankings, no table. */
export const SOLO_SPORTS = ["f1", "tennis", "padel", "surf"] as const satisfies readonly SportId[];
export type SoloSportId = (typeof SOLO_SPORTS)[number];

/** A race, a tournament, a surf stop. */
export type SoloEvent = {
  id: string;
  name: string;
  /** Where it is held. */
  place: string;
  /** An instant (a race's start) or a calendar day; `end` only for a span of days. */
  start: string;
  end?: string;
  status: "completed" | "live" | "upcoming";
  /** What a finished one came to: "Winner: M. Verstappen". */
  result?: string;
  /** A flag or a tier, ahead of the name. */
  lead?: string;
  /** Its own page, where it has one. */
  href?: string;
};

export type SoloRankRow = {
  key: string;
  position: number;
  name: string;
  detail?: string;
  imageUrl?: string;
  /** A flag, as an emoji. */
  lead?: string;
  value: string;
};

export type SoloRanking = { id: string; label: string; valueLabel: string; rows: SoloRankRow[] };

export type SoloSport = {
  sport: SoloSportId;
  title: string;
  subtitle: string;
  /** What the sport calls its events: "Races", "Tournaments". */
  eventsLabel: string;
  events: SoloEvent[];
  rankings: SoloRanking[];
  news: NewsStory[];
  sample: boolean;
};

const points = (value: number): string => value.toLocaleString("en-US");

function racquet(sport: RacquetSport, data: RacquetData, title: string): Pick<SoloSport, "title" | "subtitle" | "eventsLabel" | "events" | "rankings"> {
  const full = new Map(data.tournaments.map((t) => [t.id, t]));
  const season = data.calendar ?? data.tournaments;
  return {
    title,
    subtitle: `Season ${data.season}`,
    eventsLabel: "Tournaments",
    events: season.map((entry) => {
      const t = full.get(entry.id);
      return {
        id: entry.id,
        name: entry.name,
        place: [t?.location, t?.surface].filter(Boolean).join(" · "),
        start: entry.startDate,
        end: entry.endDate,
        status: entry.status,
        ...(entry.champion ? { result: `Champion: ${entry.champion}` } : {}),
        ...(t?.tier ? { lead: t.tier } : {}),
        href: arenaTournamentPath(sport, entry.id),
      };
    }),
    rankings: [
      {
        id: "rankings",
        label: "Rankings",
        valueLabel: "Points",
        rows: data.rankings.map((r) => ({
          key: `${r.position}-${r.name}`,
          position: r.position,
          name: r.name,
          detail: r.countryCode,
          lead: r.flagEmoji,
          ...(r.photoUrl ? { imageUrl: r.photoUrl } : {}),
          value: points(r.points),
        })),
      },
    ],
  };
}

/** The payload of a sport played by individuals, as a calendar and its rankings; null for a team sport. */
export function soloSport(payload: SportPayload): SoloSport | null {
  const sample = payload.sample === true;
  switch (payload.sport) {
    case "f1": {
      const { data } = payload;
      const names = new Map(data.drivers.map((d) => [d.code, d.name]));
      return {
        sport: "f1",
        title: "Formula 1",
        subtitle: `Season ${data.season}`,
        eventsLabel: "Races",
        events: data.races.map((race) => ({
          id: race.id,
          name: race.name,
          place: [race.circuit, race.location].filter(Boolean).join(" · "),
          start: race.startsAt ?? race.date,
          status: race.status,
          ...(race.winner ? { result: `Winner: ${names.get(race.winner.code) ?? race.winner.code}` } : {}),
          lead: race.flagEmoji,
          href: arenaRacePath(race.round),
        })),
        rankings: [
          {
            id: "drivers",
            label: "Drivers",
            valueLabel: "Points",
            rows: data.drivers.map((d) => ({
              key: d.code,
              position: d.position,
              name: d.name,
              detail: d.team,
              lead: d.flagEmoji,
              ...(d.imageUrl ? { imageUrl: d.imageUrl } : {}),
              value: points(d.points),
            })),
          },
          {
            id: "constructors",
            label: "Teams",
            valueLabel: "Points",
            rows: data.constructors.map((c) => ({
              key: c.name,
              position: c.position,
              name: c.name,
              detail: `${c.wins} ${c.wins === 1 ? "win" : "wins"}`,
              ...(c.logoUrl ? { imageUrl: c.logoUrl } : {}),
              value: points(c.points),
            })),
          },
        ],
        news: fromF1Wire(payload.news),
        sample,
      };
    }
    case "tennis":
      return { sport: "tennis", ...racquet("tennis", payload.data.atp, "ATP Tour"), news: payload.news ?? [], sample };
    case "padel":
      return { sport: "padel", ...racquet("padel", payload.data.men, "Premier Padel"), news: payload.news ?? [], sample };
    case "surf": {
      const { data } = payload;
      return {
        sport: "surf",
        title: "Championship Tour",
        subtitle: `World Surf League · Season ${data.season}`,
        eventsLabel: "Events",
        events: data.events.map((event) => ({
          id: event.id,
          name: event.name,
          place: event.location,
          start: event.startDate,
          end: event.endDate,
          status: event.status,
          ...(event.winner ? { result: `Winner: ${event.winner}` } : {}),
          lead: `Stop ${event.stop}`,
        })),
        rankings: [
          {
            id: "rankings",
            label: "Rankings",
            valueLabel: "Points",
            rows: data.rankings.map((r) => ({
              key: r.athleteId,
              position: r.position,
              name: r.name,
              detail: r.country,
              ...(r.imageUrl ? { imageUrl: r.imageUrl } : {}),
              value: points(r.points),
            })),
          },
        ],
        news: payload.news ?? [],
        sample,
      };
    }
    default:
      return null;
  }
}

export type SoloSection = { id: string; label: string; kind: "events" | "ranking" | "news" };

/** The sections with something in them: the calendar, each ranking, the news. */
export function soloSections(sport: SoloSport): SoloSection[] {
  return [
    ...(sport.events.length > 0 ? [{ id: "events", label: sport.eventsLabel, kind: "events" as const }] : []),
    ...sport.rankings
      .filter((ranking) => ranking.rows.length > 0)
      .map((ranking) => ({ id: ranking.id, label: ranking.label, kind: "ranking" as const })),
    ...(sport.news.length > 0 ? [{ id: "news", label: "News", kind: "news" as const }] : []),
  ];
}
