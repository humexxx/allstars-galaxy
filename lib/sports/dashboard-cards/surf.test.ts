import { describe, expect, it } from "vitest";

import type { SurfData, SurfEvent } from "@/types/sports";

import { surfCard } from "./surf";

describe("surfCard", () => {
  const stop = (id: string, status: SurfEvent["status"], startDate: string): SurfEvent => ({
    id,
    slug: id,
    name: id,
    location: "Supertubos, Peniche, Portugal",
    startDate,
    endDate: startDate,
    status,
    stop: 1,
  });
  const base = { sportId: "surf", label: "Surfing", emoji: "🏄" } as const;
  const data = (events: SurfEvent[]): SurfData => ({
    season: 2026,
    events,
    rankings: [{ position: 1, athleteId: "3994", name: "Yago Dora", country: "Brazil", points: 48865 }],
  });

  it("leads with the stop on now, else the next, beside the tour's rankings", () => {
    const on = surfCard(base, data([stop("Pipe", "upcoming", "2026-12-08"), stop("Portugal", "live", "2026-10-16")]));
    expect(on.event).toMatchObject({ name: "Portugal", status: "live" });
    expect(on.tables[0]).toMatchObject({ label: "Rankings", rows: [{ position: 1, name: "Yago Dora", value: "48,865" }] });

    const off = surfCard(base, data([stop("Pipe", "upcoming", "2026-12-08"), stop("Philippines", "upcoming", "2026-10-31")]));
    expect(off.event).toMatchObject({ name: "Philippines", status: "upcoming" });
  });

  it("draws the stop's head-to-head heats and puts a face to its winner", () => {
    const surfer = (athleteId: string, name: string, score: number, place: number) => ({ athleteId, name, score, place, imageUrl: `${athleteId}.png` });
    const heat = (id: string, surfers: ReturnType<typeof surfer>[]) => ({ id, number: 1, status: "completed" as const, surfers });
    const won = { ...stop("Philippines", "completed", "2026-11-08"), winner: "Yago Dora", runnerUp: "Ítalo Ferreira" };
    const draw = {
      eventId: "Philippines",
      rounds: [
        // Three in the water: not a tie of two.
        { label: "Round 1", heats: [heat("r1", [surfer("1", "Yago Dora", 14, 1), surfer("2", "Ítalo Ferreira", 12, 2), surfer("3", "Jack Robinson", 9, 3)])] },
        { label: "Semifinals", heats: [heat("s1", [surfer("1", "Yago Dora", 15.5, 1), surfer("3", "Jack Robinson", 11, 2)])] },
        { label: "Final", heats: [heat("f", [surfer("2", "Ítalo Ferreira", 13.17, 2), surfer("1", "Yago Dora", 16.9, 1)])] },
      ],
    };
    const monday = { timeZone: "UTC", now: Date.parse("2026-11-09T12:00:00Z") };
    const card = surfCard(base, { ...data([won]), draw }, monday);
    expect(card.bracket).toMatchObject({ label: "Philippines heats", short: "Heats" });
    expect(card.bracket?.rounds.map((r) => r.label)).toEqual(["Semifinals", "Final"]);
    expect(card.bracket?.rounds[1].ties[0]).toMatchObject({
      home: { code: "Ferreira", score: 13.17, winner: false },
      away: { code: "Dora", score: 16.9, winner: true },
      decided: true,
    });
    expect(card.event?.winnerFace).toMatchObject({ shortName: "Yago Dora", logoUrl: "1.png" });

    // Another stop's draw says nothing of this one.
    const other = surfCard(base, { ...data([won]), draw: { ...draw, eventId: "Pipe" } }, monday);
    expect(other.bracket).toBeUndefined();
    expect(other.event?.winnerFace).toBeUndefined();
  });

  it("names the world champion and calls the rankings final once every stop of the season is surfed", () => {
    const christmas = { timeZone: "UTC", now: Date.parse("2026-12-25T12:00:00Z") };
    const season = [stop("Portugal", "completed", "2026-10-16"), stop("Pipe", "completed", "2026-12-08")];
    const over = surfCard(base, data(season), christmas);
    expect(over.context).toBe("2026 champion · Yago Dora");
    expect(over.tables[0]).toMatchObject({ id: "wsl", label: "2026 final rankings", rows: [{ name: "Yago Dora" }] });

    // Next season's first stop, already listed, does not reopen this one.
    const listed = surfCard(base, data([...season, stop("Snapper", "upcoming", "2027-02-01")]), christmas);
    expect(listed.context).toBe("2026 champion · Yago Dora");
    expect(listed.tables[0].label).toBe("2026 final rankings");
  });

  it("names no champion while a stop of the season is still to come or in the water", () => {
    for (const status of ["upcoming", "live"] as const) {
      const card = surfCard(base, data([stop("Portugal", "completed", "2026-10-16"), stop("Pipe", status, "2026-12-08")]));
      expect(card.context, status).toBe("Championship Tour");
      expect(card.tables[0].label, status).toBe("Rankings");
    }
  });

  it("names no champion from a feed with none of the season's stops, or with no rankings", () => {
    const empty = surfCard(base, data([]));
    expect(empty.context).toBe("Championship Tour");
    expect(empty.tables[0].label).toBe("Rankings");

    // Only last season's stops: all completed, none of them 2026's.
    const stale = surfCard(base, data([stop("Pipe", "completed", "2025-12-08")]));
    expect(stale.context).toBe("Championship Tour");
    expect(stale.tables[0].label).toBe("Rankings");

    const unranked = surfCard(base, { ...data([stop("Pipe", "completed", "2026-12-08")]), rankings: [] });
    expect(unranked.context).toBe("Championship Tour");
  });

  it("keeps the stop won yesterday, with its winner", () => {
    const won = { ...stop("Philippines", "completed", "2026-11-08"), winner: "Yago Dora", runnerUp: "Ítalo Ferreira" };
    const monday = { timeZone: "UTC", now: Date.parse("2026-11-09T12:00:00Z") };
    expect(surfCard(base, data([won, stop("Pipe", "upcoming", "2026-12-08")]), monday).event).toMatchObject({
      name: "Philippines",
      status: "completed",
      winner: "Yago Dora",
    });
  });
});
