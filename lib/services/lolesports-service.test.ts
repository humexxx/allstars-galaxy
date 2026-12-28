import { afterEach, describe, expect, it, vi } from "vitest";

import type { LolData, LolRegion, LolSplit } from "@/types/sports";

import { LOL_DATA } from "@/lib/data/sports/lol";

import { fakeLolesports, type FakeLolesportsOptions } from "./__fixtures__/lolesports";
import { __testing, getLolData, getLolSplit } from "./lolesports-service";

// No queue: the limiter is upstream's, and with the date faked its window never passes.
vi.mock("./upstream", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./upstream")>()),
  rateLimiter: () => async (): Promise<void> => {},
}));

const {
  isCurrentEvent,
  orderSplits,
  pickActiveTournament,
  pickNextTournament,
  seasonSoFar,
  withinTournament,
} = __testing;

describe("deriveFormFromMatches", () => {
  const match = (id: string, date: string, status: "ft" | "live", home: number, away: number) => ({
    id,
    homeTeamId: "t1",
    awayTeamId: "gen",
    homeScore: home,
    awayScore: away,
    bestOf: 5 as const,
    date,
    status,
  });

  it("reads finished series only, latest first: a live one has no result yet", () => {
    const form = __testing.deriveFormFromMatches(
      [
        match("a", "2026-03-01T08:00:00Z", "ft", 3, 1),
        match("b", "2026-03-08T08:00:00Z", "ft", 0, 3),
        match("c", "2026-03-15T08:00:00Z", "live", 2, 0),
      ],
      "t1"
    );
    expect(form).toEqual(["L", "W"]);
  });
});

describe("isCurrentEvent", () => {
  const worlds = { id: "w", slug: "worlds_2026", startDate: "2026-10-15", endDate: "2026-11-15" };
  // The splits on now or last played: 2026's, then LCK's and LPL's 2027 ones.
  const season2026 = ["2026-07-23", "2026-07-25", "2026-07-28", "2026-07-21"];
  const lck2027Live = ["2026-07-23", "2026-07-25", "2027-01-13", "2027-01-13"];

  it("shows an international event while it is on", () => {
    expect(isCurrentEvent(worlds, season2026, "2026-10-18")).toBe(true);
  });

  it("keeps it after the final, however long, until a regional split starts after it", () => {
    expect(isCurrentEvent(worlds, season2026, "2026-11-20")).toBe(true);
    // The old 21-day grace let it go on December 7.
    expect(isCurrentEvent(worlds, season2026, "2026-12-10")).toBe(true);
    expect(isCurrentEvent(worlds, season2026, "2027-01-05")).toBe(true);
  });

  it("lets it go the day the first regional split after it begins", () => {
    expect(isCurrentEvent(worlds, lck2027Live, "2027-01-12")).toBe(true);
    expect(isCurrentEvent(worlds, lck2027Live, "2027-01-13")).toBe(false);
  });

  it("counts only a split that starts after the final", () => {
    // MSI 2026 ended July 12; LPL's split 3 began on the 21st.
    const msi = { id: "m", slug: "msi_2026", startDate: "2026-06-27", endDate: "2026-07-12" };
    expect(isCurrentEvent(msi, ["2026-03-31"], "2026-07-15")).toBe(true);
    expect(isCurrentEvent(msi, season2026, "2026-10-18")).toBe(false);
  });

  it("never shows one that has not started", () => {
    expect(isCurrentEvent(worlds, season2026, "2026-10-14")).toBe(false);
    expect(isCurrentEvent(null, season2026, "2026-10-18")).toBe(false);
  });
});

describe("seasonSoFar", () => {
  const t = (id: string, startDate: string, endDate: string) => ({ id, slug: id, startDate, endDate });
  const list = [
    t("s3", "2026-07-28", "2026-09-13"),
    t("s1", "2026-01-14", "2026-03-01"),
    t("old", "2025-07-20", "2025-09-10"),
    t("s2", "2026-04-01", "2026-06-20"),
    t("next", "2027-01-13", "2027-03-01"),
  ];

  it("is the current split's year so far, first first", () => {
    expect(seasonSoFar(list, list[0], "2026-10-23").map((x) => x.id)).toEqual(["s1", "s2", "s3"]);
  });

  it("is nothing without a current split", () => {
    expect(seasonSoFar(list, null, "2026-10-23")).toEqual([]);
  });
});

describe("pickNextTournament", () => {
  const lec = [
    { id: "3", slug: "lec_split_3_2026", startDate: "2026-07-23", endDate: "2026-09-20" },
    { id: "5", slug: "lec_split_2_2027", startDate: "2027-03-27", endDate: "2027-06-07" },
    { id: "4", slug: "lec_split_1_2027", startDate: "2027-01-16", endDate: "2027-03-01" },
  ];

  it("is the soonest tournament that has not started", () => {
    expect(pickNextTournament(lec, "2027-01-05")?.slug).toBe("lec_split_1_2027");
  });

  it("is nothing once the last one listed has started", () => {
    expect(pickNextTournament(lec, "2027-04-01")).toBeNull();
  });
});

describe("orderSplits", () => {
  const split = (region: LolRegion, international?: boolean) =>
    ({ region, international, name: region, season: "2026", teams: [], standings: [], matches: [] }) as LolSplit;
  const tournament = (startDate: string, endDate: string) => ({ id: startDate, slug: "t", startDate, endDate });
  const regions = (splits: LolSplit[]) => splits.map((s) => s.region);

  it("leads with the international event, then the rest by how recently they ended", () => {
    const ordered = orderSplits(
      [
        { split: split("worlds", true), tournament: tournament("2026-10-15", "2026-11-15") },
        { split: split("lec"), tournament: tournament("2026-07-23", "2026-09-20") },
        { split: split("lcs"), tournament: tournament("2026-07-25", "2026-10-05") },
        { split: split("lck"), tournament: tournament("2026-07-28", "2026-09-13") },
        { split: split("lpl"), tournament: tournament("2026-07-21", "2026-09-19") },
      ],
      "2026-11-20"
    );
    expect(regions(ordered)).toEqual(["worlds", "lcs", "lec", "lpl", "lck"]);
  });

  it("puts an international event that is over among the rest, by when it ended", () => {
    const ordered = orderSplits(
      [
        { split: split("worlds", true), tournament: tournament("2026-10-15", "2026-11-15") },
        { split: split("msi", true), tournament: tournament("2026-06-27", "2026-07-12"), over: true },
        { split: split("lec"), tournament: tournament("2026-07-23", "2026-09-20") },
        { split: split("lck"), tournament: tournament("2026-07-28", "2026-09-13") },
      ],
      "2026-10-23"
    );
    expect(regions(ordered)).toEqual(["worlds", "lec", "lck", "msi"]);
  });

  it("puts the splits being played today ahead of the finished ones", () => {
    const ordered = orderSplits(
      [
        { split: split("lec"), tournament: tournament("2026-07-23", "2026-09-20") },
        { split: split("lcs"), tournament: tournament("2026-07-25", "2026-10-05") },
        { split: split("lck"), tournament: tournament("2027-01-13", "2027-03-01") },
        { split: split("lpl"), tournament: tournament("2027-01-13", "2027-03-08") },
      ],
      "2027-01-14"
    );
    expect(regions(ordered)).toEqual(["lck", "lpl", "lcs", "lec"]);
  });
});

describe("pickActiveTournament", () => {
  it("falls back to the split that ended most recently", () => {
    const picked = pickActiveTournament(
      [
        { id: "2", slug: "lec_split_2_2026", startDate: "2026-03-27", endDate: "2026-06-07" },
        { id: "3", slug: "lec_split_3_2026", startDate: "2026-07-23", endDate: "2026-09-20" },
      ],
      "2026-10-18"
    );
    expect(picked?.id).toBe("3");
  });
});

describe("withinTournament", () => {
  const split = { id: "3", slug: "lec_split_3_2026", startDate: "2026-07-23", endDate: "2026-09-20" };

  it("drops another tournament's matches off the same schedule page", () => {
    expect(withinTournament("2026-04-20T17:15:00Z", split)).toBe(false);
    expect(withinTournament("2026-09-20T15:00:00Z", split)).toBe(true);
  });

  it("allows a day either side for time zones", () => {
    expect(withinTournament("2026-09-21T02:00:00Z", split)).toBe(true);
  });
});

describe("getLolData across the end of a season", () => {
  async function lolDataOn(now: string, options?: FakeLolesportsOptions): Promise<LolData> {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(now));
    vi.stubGlobal("fetch", vi.fn(fakeLolesports(now, options)));
    return getLolData();
  }

  afterEach(() => {
    vi.useRealTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new Error("fetch is disabled in unit tests")))
    );
  });

  const regions = (data: LolData) => data.splits.map((s) => s.region);
  const split = (data: LolData, region: LolRegion) => data.splits.find((s) => s.region === region)!;
  const champions = (data: LolData) =>
    Object.fromEntries(data.splits.map((s) => [s.region, s.champion?.teamId ?? null]));

  it("leads with Worlds during its Swiss stage, the splits behind it by end date", async () => {
    const data = await lolDataOn("2026-10-23T23:00:00Z");

    expect(regions(data)).toEqual(["worlds", "lcs", "lec", "lpl", "lck"]);
    const worlds = split(data, "worlds");
    expect(worlds).toMatchObject({ name: "Worlds 2026", international: true });
    expect(worlds.champion).toBeUndefined();
    expect(worlds.swiss?.rounds[0][0].matches.filter((m) => m.status === "ft")).toHaveLength(4);
    expect(data.upcoming).toEqual([]);
  });

  it("keeps a finished Worlds first, with its champion and each region's", async () => {
    const data = await lolDataOn("2026-11-20T12:00:00Z");

    expect(regions(data)[0]).toBe("worlds");
    // LPL's last round is its Regional Qualifier, which IG won.
    expect(champions(data)).toEqual({ worlds: "t1", lcs: "tlaw", lec: "g2", lpl: "al", lck: "gen" });
    expect(split(data, "worlds").champion?.final).toMatchObject({
      homeTeamId: "t1",
      awayTeamId: "gen",
      homeScore: 3,
      awayScore: 2,
      date: "2026-11-14T19:00:00Z",
      bestOf: 5,
    });
  });

  it("names a row's group only where the split is played in more than one", async () => {
    const data = await lolDataOn("2026-11-20T12:00:00Z");

    expect(split(data, "lck").standings.map((r) => [r.position, r.teamId, r.group])).toEqual([
      [1, "gen", "Legend Group"],
      [2, "hle", "Legend Group"],
      [1, "dk", "Rise Group"],
    ]);
    // One section, "Regular Season": a name for the table, not a group.
    expect(split(data, "lec").standings.every((r) => !("group" in r))).toBe(true);
  });

  it("still leads with Worlds in December, when the old three weeks were up", async () => {
    const data = await lolDataOn("2026-12-10T12:00:00Z");

    expect(regions(data)[0]).toBe("worlds");
    expect(data.upcoming).toEqual([]);
  });

  it("lists next season's splits once they are scheduled, and keeps the last ones' matches", async () => {
    const data = await lolDataOn("2027-01-05T12:00:00Z");

    expect(regions(data)[0]).toBe("worlds");
    expect(data.upcoming).toEqual([
      { region: "lck", name: "LCK Split 1", startDate: "2027-01-13" },
      { region: "lpl", name: "LPL Split 1", startDate: "2027-01-13" },
      { region: "lec", name: "LEC Split 1", startDate: "2027-01-16" },
      { region: "lcs", name: "LCS Split 1", startDate: "2027-01-24" },
    ]);
    // LEC's newest schedule page is all 2027; its split 3 matches are a page back.
    const lec = split(data, "lec");
    expect(lec.name).toBe("LEC Split 3");
    expect(lec.standings.length).toBeGreaterThan(0);
    expect(lec.matches.map((m) => m.stageLabel)).toEqual(["Finals", "Playoffs"]);
    const scheduleCalls = vi
      .mocked(fetch)
      .mock.calls.map(([url]) => String(url))
      .filter((url) => url.includes("getSchedule?leagueId=lec"));
    expect(scheduleCalls).toHaveLength(2);
    expect(scheduleCalls[1]).toContain("pageToken=older-1");
  });

  // Each of these used to answer without the part that failed, and that
  // answer was cached for the window as if it were the data. Thrown, the
  // cache keeps its last good answer; with none, the feed's fallback shows.
  it("fails the read when an older schedule page fails, rather than keep a split without its matches", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const data = await lolDataOn("2027-01-05T12:00:00Z", { olderPagesFail: true });

    expect(data).toBe(LOL_DATA);
    vi.mocked(console.warn).mockRestore();
  });

  it("fails the read when a league's standings fail, rather than keep its split without a table", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-20T12:00:00Z"));
    const fake = fakeLolesports("2026-11-20T12:00:00Z");
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string) =>
        input.includes("/getStandings") && input.includes("tournamentId=lec")
          ? Promise.resolve(new Response("{}", { status: 500 }))
          : fake(input)
      )
    );

    expect(await getLolData()).toBe(LOL_DATA);
    vi.mocked(console.warn).mockRestore();
  });

  it("never answers a split moved to with its table missing: a failed standings read fails it", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-20T12:00:00Z"));
    const fake = fakeLolesports("2026-11-20T12:00:00Z");
    let standingsFail = false;
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string) =>
        standingsFail && input.includes("/getStandings")
          ? Promise.resolve(new Response("{}", { status: 503 }))
          : fake(input)
      )
    );

    const split = await getLolSplit("lec", "lec_split_3_2026");
    expect(split?.standings.length).toBeGreaterThan(0);

    standingsFail = true;
    // The feed's null, never a split with an empty table to keep for a day.
    expect(await getLolSplit("lec", "lec_split_3_2026")).toBeNull();
    vi.mocked(console.warn).mockRestore();
  });

  it("throws for a split Lolesports does not list, so 'not found' is never kept for the day", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-20T12:00:00Z"));
    vi.stubGlobal("fetch", vi.fn(fakeLolesports("2026-11-20T12:00:00Z")));

    await expect(__testing.fetchLeagueSplit("lec", "lec_split_9_2026")).rejects.toThrow("no split");
    // The caller still gets the null its "could not be loaded" state reads.
    expect(await getLolSplit("lec", "lec_split_9_2026")).toBeNull();
    vi.mocked(console.warn).mockRestore();
  });

  it("fails a league's read when its tournaments cannot be listed, rather than drop the region", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-20T12:00:00Z"));
    const fake = fakeLolesports("2026-11-20T12:00:00Z");
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string) =>
        input.includes("/getTournamentsForLeague?leagueId=lck")
          ? Promise.resolve(new Response("{}", { status: 500 }))
          : fake(input)
      )
    );

    expect(await getLolData()).toBe(LOL_DATA);
    vi.mocked(console.warn).mockRestore();
  });

  it("lets Worlds go once LCK's new season is under way, and leads with the live splits", async () => {
    const data = await lolDataOn("2027-01-14T12:00:00Z");

    expect(regions(data)).toEqual(["lck", "lpl", "lcs", "lec"]);
    const lck = split(data, "lck");
    expect(lck).toMatchObject({ name: "LCK Split 1", season: "2027" });
    expect(lck.matches.map((m) => [m.id, m.status])).toEqual([
      ["lck27-3", "scheduled"],
      ["lck27-2", "ft"],
      ["lck27-1", "ft"],
    ]);
    expect(data.upcoming?.map((u) => u.region)).toEqual(["lec", "lcs"]);
  });
});
