import { describe, expect, it } from "vitest";

import crcPostseason from "./__fixtures__/espn-crc-postseason-2025.json";
import mlsPostseason from "./__fixtures__/espn-mls-postseason-2025.json";
import { knockoutFrom, knockoutGamesFrom } from "./espn-football-knockout";
import { __testing, type FootballEvent } from "./espn-football-service";

const { gameFrom, LEAGUES } = __testing;
const MLS = LEAGUES.mls;
const CRC = LEAGUES["costa-rica"];

// The 2025 play-offs as ESPN sent them, trimmed to the fields read.
const MLS_POSTSEASON: FootballEvent[] = mlsPostseason as FootballEvent[];
const CRC_POSTSEASON: FootballEvent[] = crcPostseason as FootballEvent[];

/** The 2025 regular season's final conference seeds, which ordered that year's Round One. */
const MLS_SEEDS_2025: Record<string, number> = {
  phi: 1, cin: 2, mia: 3, clt: 4, nyc: 5, nsh: 6, clb: 7, chi: 8, orl: 9,
  sd: 1, van: 2, lafc: 3, min: 4, sea: 5, atx: 6, dal: 7, por: 8, rsl: 9,
};

const tie = (m: { homeTeamId: string | null; awayTeamId: string | null }): string => `${m.homeTeamId}-${m.awayTeamId}`;

describe("knockoutFrom", () => {
  const mlsBracket = (): ReturnType<typeof knockoutFrom> => {
    const { games } = knockoutGamesFrom(MLS_POSTSEASON, { from: "2025-10-15", to: "2025-12-20" }, (event) => gameFrom(event, MLS));
    return knockoutFrom(games, MLS, (id) => MLS_SEEDS_2025[id]);
  };

  it("lays out MLS's play-offs, the East's half above the West's", () => {
    const rounds = mlsBracket();
    expect(rounds.map((r) => `${r.label} ${r.matches.length}`)).toEqual([
      "Wild card 2",
      "Round One 8",
      "Conference semi-finals 4",
      "Conference finals 2",
      "MLS Cup 1",
    ]);
    // 1 v 8 above 4 v 5, then 2 v 7 above 3 v 6, in each conference.
    expect(rounds[1].matches.map(tie)).toEqual([
      "phi-chi", "clt-nyc", "cin-clb", "mia-nsh",
      "sd-por", "min-sea", "van-dal", "lafc-atx",
    ]);
    expect(rounds[2].matches.map(tie)).toEqual(["phi-nyc", "cin-mia", "sd-min", "van-lafc"]);
    expect(rounds[3].matches.map(tie)).toEqual(["nyc-mia", "sd-van"]);
    expect(rounds[4].matches[0]).toMatchObject({ homeTeamId: "mia", awayTeamId: "van", homeScore: 3, awayScore: 1, winnerTeamId: "mia" });
  });

  it("scores Round One's best-of-three in wins, a shoot-out counting as one", () => {
    const [, roundOne] = mlsBracket();
    const minSea = roundOne.matches.find((m) => tie(m) === "min-sea")!;
    expect(minSea).toMatchObject({ homeScore: 2, awayScore: 1, winnerTeamId: "min", bestOf: 3 });
    // Philadelphia won in two; the Game 3 ESPN cancelled is not a game.
    expect(roundOne.matches[0]).toMatchObject({ homeScore: 2, awayScore: 0, winnerTeamId: "phi" });
  });

  it("keeps a one-game round's shoot-out from the tie's first side", () => {
    const [, , semis] = mlsBracket();
    expect(semis.matches[3]).toMatchObject({
      homeTeamId: "van",
      awayTeamId: "lafc",
      homeScore: 2,
      awayScore: 2,
      penalties: { home: 4, away: 3 },
      winnerTeamId: "van",
    });
  });

  it("shows every round from the first game on, a slot naming the winner it waits for", () => {
    const early = MLS_POSTSEASON.filter((e) => (e.date ?? "") < "2025-11-20");
    const { games } = knockoutGamesFrom(early, { from: "2025-10-15", to: "2025-12-20" }, (event) => gameFrom(event, MLS));
    const rounds = knockoutFrom(games, MLS, (id) => MLS_SEEDS_2025[id]);
    expect(rounds.map((r) => r.matches.length)).toEqual([2, 8, 4, 2, 1]);
    expect(rounds[2].matches[0]).toMatchObject({ homeTeamId: "phi", awayTeamId: "nyc", winnerTeamId: null });
    expect(rounds[4].matches[0]).toMatchObject({ homeTeamId: null, awayTeamId: null });
  });

  const crcBracket = (events: FootballEvent[] = CRC_POSTSEASON): ReturnType<typeof knockoutFrom> => {
    const { games } = knockoutGamesFrom(events, { from: "2025-11-15", to: "2025-12-31" }, (event) => gameFrom(event, CRC));
    const seeds: Record<string, number> = { ala: 1, sap: 2, car: 3, lib: 4 };
    return knockoutFrom(games, CRC, (id) => seeds[id]);
  };

  it("pairs Costa Rica's legs into ties, on aggregate, 1 v 4 above 2 v 3", () => {
    const [semis, final] = crcBracket();
    expect(semis.matches[0]).toMatchObject({
      homeTeamId: "lib",
      awayTeamId: "ala",
      legs: [
        { homeScore: 1, awayScore: 1 },
        { homeScore: 0, awayScore: 3 },
      ],
      aggregateHome: 1,
      aggregateAway: 4,
      winnerTeamId: "ala",
    });
    expect(semis.matches[1]).toMatchObject({ homeTeamId: "car", awayTeamId: "sap", aggregateHome: 2, aggregateAway: 4, winnerTeamId: "sap" });
    // The final names nobody going through: the aggregate decides it, 5–3.
    expect(final.matches[0]).toMatchObject({
      homeTeamId: "ala",
      awayTeamId: "sap",
      legs: [
        { homeScore: 2, awayScore: 2 },
        { homeScore: 3, awayScore: 1 },
      ],
      aggregateHome: 5,
      aggregateAway: 3,
      winnerTeamId: "ala",
    });
  });

  it("takes ESPN's word on who goes through a tie level on aggregate", () => {
    // Saprissa through on the better regular-season place, not the score.
    const level = CRC_POSTSEASON.map((e) =>
      e.id === "762472"
        ? { ...e, competitors: e.competitors?.map((c) => ({ ...c, score: c.abbreviation === "SAP" ? "1" : "2" })) }
        : e
    );
    const [semis] = crcBracket(level);
    expect(semis.matches[1]).toMatchObject({ aggregateHome: 3, aggregateAway: 3, winnerTeamId: "sap" });
  });

  it("has no aggregate or winner until the second leg is over", () => {
    const [semis, final] = crcBracket(CRC_POSTSEASON.filter((e) => (e.date ?? "") < "2025-12-13"));
    expect(semis.matches[0]).toMatchObject({
      homeTeamId: "lib",
      awayTeamId: "ala",
      legs: [{ homeScore: 1, awayScore: 1 }],
      aggregateHome: null,
      winnerTeamId: null,
    });
    // Saprissa won the first leg at Cartaginés, and are not through for it.
    expect(semis.matches[1]).toMatchObject({ homeTeamId: "car", awayTeamId: "sap", winnerTeamId: null });
    expect(final.matches[0]).toMatchObject({ homeTeamId: null, awayTeamId: null });
  });
});
