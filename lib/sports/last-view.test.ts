import { describe, expect, it } from "vitest";

import { encodeLastSportView, parseLastSportView } from "@/lib/sports/last-view";

describe("last sport view", () => {
  it("round-trips the account, the sport and the league", () => {
    const view = { viewer: "user-1", sport: "football", league: "la-liga" };
    expect(parseLastSportView(encodeLastSportView(view))).toEqual(view);
    expect(parseLastSportView(encodeLastSportView({ viewer: "user-1", sport: "nba", league: null }))).toEqual({
      viewer: "user-1",
      sport: "nba",
      league: null,
    });
  });

  it("ignores what it did not write", () => {
    expect(parseLastSportView(undefined)).toBeNull();
    expect(parseLastSportView("nba")).toBeNull();
    expect(parseLastSportView("|nba|")).toBeNull();
    expect(parseLastSportView("u|%E0%A4%A|x")).toBeNull();
  });
});
