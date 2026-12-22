import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  refresh: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/services/impersonation", () => ({
  requireEffectiveContext: vi.fn(),
  logImpersonatedMutation: vi.fn(),
}));

vi.mock("@/lib/services/espn-highlights-service", () => ({
  getGameHighlights: vi.fn(),
}));

vi.mock("@/lib/services/espn-team-service", () => ({
  getTeamDetails: vi.fn(),
}));

vi.mock("@/lib/services/sports-service", () => ({
  setSportFavorite: vi.fn(),
  setSportCompetition: vi.fn(),
  setSportTeamFilter: vi.fn(),
}));

import { refresh, revalidatePath } from "next/cache";
import {
  logImpersonatedMutation,
  requireEffectiveContext,
} from "@/lib/services/impersonation";
import { getGameHighlights } from "@/lib/services/espn-highlights-service";
import { getTeamDetails } from "@/lib/services/espn-team-service";
import {
  setSportCompetition,
  setSportFavorite,
  setSportTeamFilter,
} from "@/lib/services/sports-service";

import {
  getGameHighlightsAction,
  getTeamDetailsAction,
  setSportCompetitionAction,
  setSportFavoriteAction,
  setSportTeamFilterAction,
} from "./sports";

const USER_ID = "00000000-0000-0000-0000-000000000001";

beforeEach(() => {
  vi.mocked(requireEffectiveContext).mockResolvedValue({
    realUser: { id: USER_ID } as never,
    realRole: "user",
    impersonatedUser: null,
    effectiveUserId: USER_ID,
    isImpersonating: false,
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("setSportFavoriteAction", () => {
  it("upserts the favourite when isFavorite=true", async () => {
    const result = await setSportFavoriteAction({
      sportId: "football",
      isFavorite: true,
    });

    expect(result).toEqual({ success: true });
    expect(setSportFavorite).toHaveBeenCalledWith(USER_ID, "football", true);
    expect(logImpersonatedMutation).toHaveBeenCalledWith({
      action: "sportFavorite.add",
      entityTable: "user_sports_preferences",
      metadata: { sportId: "football" },
    });
  });

  it("deletes the favourite when isFavorite=false", async () => {
    const result = await setSportFavoriteAction({
      sportId: "nba",
      isFavorite: false,
    });

    expect(result).toEqual({ success: true });
    expect(setSportFavorite).toHaveBeenCalledWith(USER_ID, "nba", false);
    expect(logImpersonatedMutation).toHaveBeenCalledWith({
      action: "sportFavorite.remove",
      entityTable: "user_sports_preferences",
      metadata: { sportId: "nba" },
    });
  });

  it("re-renders the page and expires no path: a path's expiry is every provider feed's", async () => {
    await setSportFavoriteAction({ sportId: "f1", isFavorite: true });

    expect(refresh).toHaveBeenCalledOnce();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("rejects unknown sportIds via the zod schema", async () => {
    const result = await setSportFavoriteAction({
      sportId: "cricket" as never,
      isFavorite: true,
    });

    expect(result).toEqual({ success: false, error: "Invalid input" });
    expect(setSportFavorite).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("rejects malformed payloads (missing isFavorite)", async () => {
    const result = await setSportFavoriteAction({
      sportId: "football",
    } as never);

    expect(result).toEqual({ success: false, error: "Invalid input" });
    expect(setSportFavorite).not.toHaveBeenCalled();
  });

  it("surfaces unauthenticated requests as a thrown error swallowed by safe()", async () => {
    vi.mocked(requireEffectiveContext).mockRejectedValueOnce(
      new Error("Unauthorized")
    );

    const result = await setSportFavoriteAction({
      sportId: "football",
      isFavorite: true,
    });

    expect(result).toEqual({ success: false, error: "Action failed" });
    expect(setSportFavorite).not.toHaveBeenCalled();
  });

  it("swallows service-layer failures into the error envelope", async () => {
    vi.mocked(setSportFavorite).mockRejectedValueOnce(new Error("pg boom"));

    const result = await setSportFavoriteAction({
      sportId: "football",
      isFavorite: true,
    });

    expect(result).toEqual({ success: false, error: "Action failed" });
    // revalidate is only called after the service succeeds.
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("uses the impersonated effectiveUserId, not the admin's real id", async () => {
    const IMPERSONATED = "11111111-1111-1111-1111-111111111111";
    vi.mocked(requireEffectiveContext).mockResolvedValueOnce({
      realUser: { id: USER_ID } as never,
      realRole: "admin",
      impersonatedUser: {
        id: IMPERSONATED,
        email: "x@y.com",
        fullName: "X",
      },
      effectiveUserId: IMPERSONATED,
      isImpersonating: true,
    });

    await setSportFavoriteAction({ sportId: "padel", isFavorite: true });

    expect(setSportFavorite).toHaveBeenCalledWith(IMPERSONATED, "padel", true);
  });
});

describe("setSportCompetitionAction", () => {
  const ROW = {
    id: "22222222-2222-2222-2222-222222222222",
    userId: USER_ID,
    sportId: "lol",
    competition: "lck",
    createdAt: new Date(),
  };

  beforeEach(() => {
    vi.mocked(setSportCompetition).mockResolvedValue(ROW);
  });

  it("stores the championship on the caller's favourite and refreshes the dashboard", async () => {
    const result = await setSportCompetitionAction({ sportId: "lol", competition: "lck" });

    expect(result).toEqual({ success: true });
    expect(setSportCompetition).toHaveBeenCalledWith(USER_ID, "lol", "lck");
    expect(logImpersonatedMutation).toHaveBeenCalledWith({
      action: "sportFavorite.competition",
      entityTable: "user_sports_preferences",
      entityId: ROW.id,
      metadata: { sportId: "lol", competition: "lck" },
    });
    // Re-rendered, not revalidated: expiring /portal would expire the cached
    // provider feeds the dashboard reads along with it.
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("stores null to hand the card back its own pick", async () => {
    const result = await setSportCompetitionAction({ sportId: "lol", competition: null });

    expect(result).toEqual({ success: true });
    expect(setSportCompetition).toHaveBeenCalledWith(USER_ID, "lol", null);
  });

  it.each([
    [{ sportId: "football", competition: "lck" }],
    // Men only: tennis and padel have no tour to pick.
    [{ sportId: "tennis", competition: "wta" }],
    [{ sportId: "padel", competition: "women" }],
    [{ sportId: "football", competition: "eredivisie" }],
    [{ sportId: "nba", competition: null }],
    [{ sportId: "cricket", competition: null }],
    [{ sportId: "padel" }],
  ])("refuses %j through the zod schema", async (input) => {
    const result = await setSportCompetitionAction(input as never);

    expect(result).toEqual({ success: false, error: "Unknown championship" });
    expect(setSportCompetition).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("says so when the sport is not a favourite, and refreshes nothing", async () => {
    vi.mocked(setSportCompetition).mockResolvedValueOnce(null);

    const result = await setSportCompetitionAction({ sportId: "lol", competition: "lpl" });

    expect(result).toEqual({ success: false, error: "Add this sport to your favorites first" });
    expect(logImpersonatedMutation).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("turns an unauthenticated request into the generic error, before validating", async () => {
    vi.mocked(requireEffectiveContext).mockRejectedValueOnce(new Error("Unauthorized"));

    const result = await setSportCompetitionAction({ sportId: "lol", competition: "lck" });

    expect(result).toEqual({ success: false, error: "Action failed" });
    expect(setSportCompetition).not.toHaveBeenCalled();
  });

  it("swallows a service failure into the error envelope", async () => {
    vi.mocked(setSportCompetition).mockRejectedValueOnce(new Error("pg boom"));

    const result = await setSportCompetitionAction({ sportId: "lol", competition: "lck" });

    expect(result).toEqual({ success: false, error: "Action failed" });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("sets the impersonated user's card, not the admin's", async () => {
    const IMPERSONATED = "11111111-1111-1111-1111-111111111111";
    vi.mocked(requireEffectiveContext).mockResolvedValueOnce({
      realUser: { id: USER_ID } as never,
      realRole: "admin",
      impersonatedUser: { id: IMPERSONATED, email: "x@y.com", fullName: "X" },
      effectiveUserId: IMPERSONATED,
      isImpersonating: true,
    });

    await setSportCompetitionAction({ sportId: "football", competition: "la-liga" });

    expect(setSportCompetition).toHaveBeenCalledWith(IMPERSONATED, "football", "la-liga");
  });
});

describe("setSportTeamFilterAction", () => {
  it("remembers the caller's teams for that list and re-renders the page", async () => {
    vi.mocked(setSportTeamFilter).mockResolvedValueOnce({
      id: "f",
      teamIds: ["arsenal", "chelsea"],
    } as never);

    const result = await setSportTeamFilterAction({
      sportId: "football",
      competition: "premier-league",
      teamIds: ["arsenal", "chelsea"],
    });

    expect(result).toEqual({ success: true });
    expect(setSportTeamFilter).toHaveBeenCalledWith(
      USER_ID,
      { sportId: "football", competition: "premier-league" },
      ["arsenal", "chelsea"]
    );
    expect(logImpersonatedMutation).toHaveBeenCalledWith({
      action: "sportTeamFilter.set",
      entityTable: "user_sports_team_filters",
      entityId: "f",
      metadata: { sportId: "football", competition: "premier-league", teams: 2 },
    });
    // A re-render, not revalidatePath: that would expire the provider feeds.
    expect(refresh).toHaveBeenCalledOnce();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("clears the list back to every team", async () => {
    vi.mocked(setSportTeamFilter).mockResolvedValueOnce(null);

    const result = await setSportTeamFilterAction({ sportId: "nba", competition: "nba", teamIds: [] });

    expect(result).toEqual({ success: true });
    expect(setSportTeamFilter).toHaveBeenCalledWith(USER_ID, { sportId: "nba", competition: "nba" }, []);
  });

  it("refuses a list that is not the sport's", async () => {
    const result = await setSportTeamFilterAction({
      sportId: "nba",
      competition: "premier-league",
      teamIds: [],
    } as never);

    expect(result).toEqual({ success: false, error: "Invalid team filter" });
    expect(setSportTeamFilter).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("writes the impersonated user's teams, not the admin's", async () => {
    const IMPERSONATED = "11111111-1111-1111-1111-111111111111";
    vi.mocked(requireEffectiveContext).mockResolvedValueOnce({
      realUser: { id: USER_ID } as never,
      realRole: "admin",
      impersonatedUser: { id: IMPERSONATED, email: "x@y.com", fullName: "X" },
      effectiveUserId: IMPERSONATED,
      isImpersonating: true,
    });

    await setSportTeamFilterAction({ sportId: "nfl", competition: "nfl", teamIds: ["kc"] });

    expect(setSportTeamFilter).toHaveBeenCalledWith(IMPERSONATED, { sportId: "nfl", competition: "nfl" }, ["kc"]);
  });
});

describe("getGameHighlightsAction", () => {
  const game = {
    sport: "nba",
    eventId: "401910068",
    kickoff: "2026-12-02T00:00Z",
  } as const;

  it("reads a game's clips for a signed-in reader", async () => {
    const clips = { recap: { id: "a", headline: "Game Highlights" }, moments: [] };
    vi.mocked(getGameHighlights).mockResolvedValue(clips);

    expect(await getGameHighlightsAction(game)).toEqual({ success: true, data: clips });
    expect(getGameHighlights).toHaveBeenCalledWith(game);
  });

  it("reads a La Liga game's, by its league", async () => {
    const none = { recap: null, moments: [] };
    vi.mocked(getGameHighlights).mockResolvedValue(none);
    const liga = { ...game, sport: "football", league: "la-liga" } as const;
    expect(await getGameHighlightsAction(liga)).toEqual({ success: true, data: none });
    expect(getGameHighlights).toHaveBeenCalledWith(liga);
  });

  it("refuses a sport without clips, an id that is not one, and a date that is not one", async () => {
    // Football only on a league ESPN has clips for.
    for (const bad of [
      { sport: "football" },
      { sport: "football", league: "premier-league" },
      { sport: "lol" },
      { eventId: "../summary" },
      { eventId: "bdl-77" },
      { kickoff: "yesterday" },
    ]) {
      const result = await getGameHighlightsAction({ ...game, ...bad } as never);
      expect(result).toEqual({ success: false, error: "Invalid input" });
    }
    expect(getGameHighlights).not.toHaveBeenCalled();
  });
});

describe("getTeamDetailsAction", () => {
  const details = {
    team: { id: "LAL", name: "Los Angeles Lakers", shortName: "Lakers", code: "LAL" },
    groups: [],
    matches: [],
    teams: [],
  };

  it("reads a US team by its league's own id", async () => {
    vi.mocked(getTeamDetails).mockResolvedValue(details);
    expect(await getTeamDetailsAction({ sport: "nba", teamId: "LAL" })).toEqual({ success: true, data: details });
    expect(getTeamDetails).toHaveBeenCalledWith({ sport: "nba", teamId: "LAL" });
  });

  it("reads a football club by its league, with the names it is found by", async () => {
    vi.mocked(getTeamDetails).mockResolvedValue(details);
    const club = {
      sport: "football",
      league: "la-liga",
      teamId: "real-madrid",
      name: "Real Madrid CF",
      shortName: "Real Madrid",
      code: "RMA",
    } as const;
    expect(await getTeamDetailsAction(club)).toEqual({ success: true, data: details });
    expect(getTeamDetails).toHaveBeenCalledWith(club);
  });

  it("refuses a sport without sheets, football without a league, the World Cup and an id that is a path", async () => {
    for (const bad of [
      { sport: "lol", teamId: "t1" },
      { sport: "football", teamId: "real-madrid" },
      { sport: "football", league: "world-cup", teamId: "brazil" },
      { sport: "nba", teamId: "../summary" },
      { sport: "nfl", teamId: "" },
    ]) {
      expect(await getTeamDetailsAction(bad as never)).toEqual({ success: false, error: "Invalid input" });
    }
    expect(getTeamDetails).not.toHaveBeenCalled();
  });

  it("answers a failed read with the generic error", async () => {
    vi.mocked(getTeamDetails).mockRejectedValue(new Error("espn 500"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await getTeamDetailsAction({ sport: "nhl", teamId: "tor" })).toEqual({ success: false, error: "Action failed" });
    spy.mockRestore();
  });
});
