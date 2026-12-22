// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/sports", () => ({
  setSportTeamFilterAction: vi.fn(async () => ({ success: true })),
  getTeamDetailsAction: vi.fn(),
}));

import { getTeamDetailsAction } from "@/app/actions/sports";
import type { Match, Team, TeamDetails, TeamSheetSource } from "@/types/sports";

import { TeamPick } from "./team-pick";
import { TeamPicksProvider, useTeamPicks } from "./team-picks";
import { TeamSheetProvider } from "./team-sheet";

const lakers: Team = { id: "LAL", name: "Los Angeles Lakers", shortName: "Lakers", code: "LAL" };
const celtics: Team = { id: "BOS", name: "Boston Celtics", shortName: "Celtics", code: "BOS" };
const nuggets: Team = { id: "DEN", name: "Denver Nuggets", shortName: "Nuggets", code: "DEN" };

const game = (id: string, over: Partial<Match>): Match => ({
  id,
  homeTeamId: "LAL",
  awayTeamId: "BOS",
  homeScore: null,
  awayScore: null,
  kickoff: "2026-12-25T01:00:00.000Z",
  status: "scheduled",
  ...over,
});

const listed: Match[] = [game("list-1", {})];

const details: TeamDetails = {
  team: lakers,
  teams: [celtics, nuggets],
  groups: [
    {
      label: "Players",
      players: [
        { id: "1", name: "LeBron James", jersey: "23", position: "F", age: 41, country: "USA", photo: null },
        { id: "2", name: "Luka Doncic", jersey: "77", position: "G", age: 27, country: "Slovenia", photo: null },
      ],
    },
  ],
  matches: [
    game("401", { awayTeamId: "DEN", homeScore: 114, awayScore: 106, status: "ft", kickoff: "2026-12-20T02:00:00.000Z", stageLabel: "NBA" }),
    game("402", { stageLabel: "NBA · NBA Cup" }),
  ],
};

function Picks(): React.ReactElement {
  const { picks } = useTeamPicks();
  return <output aria-label="Picks">{picks.join(",")}</output>;
}

const NBA: TeamSheetSource = { sport: "nba" };

function renderSheet(source: TeamSheetSource = NBA, team: Team = lakers): ReturnType<typeof render> {
  return render(
    <TeamPicksProvider matches={listed}>
      <TeamSheetProvider source={source} label="NBA">
        <TeamPick team={team}>{team.shortName}</TeamPick>
        <Picks />
      </TeamSheetProvider>
    </TeamPicksProvider>
  );
}

async function openSheet(name = "Lakers"): Promise<HTMLElement> {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
  return screen.getByRole("dialog");
}

afterEach(() => {
  vi.mocked(getTeamDetailsAction).mockReset();
});

describe("TeamSheet", () => {
  it("opens on a tap with the team's games, next first then the results, each led by its competition", async () => {
    vi.mocked(getTeamDetailsAction).mockResolvedValue({ success: true, data: details });
    renderSheet({ sport: "nba" }, { ...lakers, id: "GSW" });
    const sheet = await openSheet();

    expect(getTeamDetailsAction).toHaveBeenCalledWith({ sport: "nba", teamId: "GSW" });
    expect(within(sheet).getByRole("heading", { name: "Los Angeles Lakers" })).toBeInTheDocument();
    const upcoming = within(sheet).getByRole("region", { name: "Upcoming" });
    const results = within(sheet).getByRole("region", { name: "Results" });
    expect(within(upcoming).getByText("NBA · NBA Cup")).toBeInTheDocument();
    expect(within(upcoming).getByText("Celtics")).toBeInTheDocument();
    expect(within(results).getByText("Nuggets")).toBeInTheDocument();
    expect(within(results).getByText("114")).toBeInTheDocument();
    // An opponent in the sheet is read, not tapped.
    expect(within(sheet).queryByRole("button", { name: "Celtics" })).toBeNull();
  });

  it("lists the players with their number, position, age and country", async () => {
    vi.mocked(getTeamDetailsAction).mockResolvedValue({ success: true, data: details });
    renderSheet(NBA, { ...lakers, id: "LAC" });
    const sheet = await openSheet();
    fireEvent.mouseDown(within(sheet).getByRole("tab", { name: "Players" }), { button: 0 });

    const lebron = within(sheet).getByText("LeBron James").closest("li")!;
    expect(lebron).toHaveTextContent("Number 23");
    expect(lebron).toHaveTextContent("F · 41 yrs · USA");
    expect(within(lebron).getByText("LJ")).toBeInTheDocument();
  });

  it("narrows the list to the team from its button and closes, then offers every team back", async () => {
    vi.mocked(getTeamDetailsAction).mockResolvedValue({ success: true, data: details });
    renderSheet();
    await openSheet();
    fireEvent.click(screen.getByRole("button", { name: "Show only this team's games" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("status", { name: "Picks" })).toHaveTextContent("LAL");
    // Its name says it is the only team shown now, for a reader who cannot see the tint.
    expect(screen.getByRole("button", { name: "Lakers, only its games shown" })).toHaveAttribute("data-picked", "true");

    await openSheet("Lakers, only its games shown");
    fireEvent.click(screen.getByRole("button", { name: "Show every team" }));
    expect(screen.getByRole("status", { name: "Picks" })).toHaveTextContent("");
  });

  it("offers no narrowing for a team the list has no game of", async () => {
    vi.mocked(getTeamDetailsAction).mockResolvedValue({ success: true, data: { ...details, team: nuggets } });
    renderSheet(NBA, nuggets);
    await openSheet("Nuggets");
    expect(screen.queryByRole("button", { name: "Show only this team's games" })).toBeNull();
  });

  it("shows a skeleton while it loads, and opens again at once from what it read", async () => {
    let answer: (value: { success: true; data: TeamDetails }) => void = () => {};
    vi.mocked(getTeamDetailsAction).mockReturnValue(new Promise((resolve) => (answer = resolve)));
    renderSheet({ sport: "nfl" }, { ...lakers, id: "kc" });
    await openSheet();
    expect(screen.getByRole("status")).toHaveTextContent("Loading Los Angeles Lakers…");

    await act(async () => answer({ success: true, data: details }));
    expect(screen.getByRole("region", { name: "Results" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    await openSheet();
    expect(getTeamDetailsAction).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("region", { name: "Results" })).toBeInTheDocument();
  });

  it("keeps a sheet opened from what it read on screen after that read goes stale", async () => {
    vi.mocked(getTeamDetailsAction).mockResolvedValue({ success: true, data: details });
    const first = renderSheet({ sport: "nhl" }, { ...lakers, id: "tor" });
    await openSheet();
    first.unmount();

    const { rerender } = renderSheet({ sport: "nhl" }, { ...lakers, id: "tor" });
    await openSheet();
    expect(getTeamDetailsAction).toHaveBeenCalledTimes(1);

    const later = Date.now() + 10 * 60_000;
    vi.spyOn(Date, "now").mockReturnValue(later);
    rerender(
      <TeamPicksProvider matches={[...listed]}>
        <TeamSheetProvider source={{ sport: "nhl" }} label="NHL">
          <TeamPick team={{ ...lakers, id: "tor" }}>{lakers.shortName}</TeamPick>
          <Picks />
        </TeamSheetProvider>
      </TeamPicksProvider>
    );
    expect(screen.getByRole("region", { name: "Results" })).toBeInTheDocument();
    vi.mocked(Date.now).mockRestore();
  });

  it("says when the team could not be read, and tries again", async () => {
    vi.mocked(getTeamDetailsAction).mockResolvedValueOnce({ success: false, error: "Action failed" });
    renderSheet({ sport: "mlb" }, { ...lakers, id: "nyy" });
    await openSheet();
    expect(screen.getByRole("status")).toHaveTextContent("Couldn't load this team");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();

    vi.mocked(getTeamDetailsAction).mockResolvedValueOnce({ success: true, data: details });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    });
    expect(screen.getByRole("region", { name: "Upcoming" })).toBeInTheDocument();
  });

  it("sends a club's names with its league, and says so when ESPN does not list it", async () => {
    const club: Team = { id: "real-madrid", name: "Real Madrid CF", shortName: "Real Madrid", code: "RMA" };
    vi.mocked(getTeamDetailsAction).mockResolvedValue({
      success: true,
      data: { team: club, groups: [], matches: [], teams: [], unresolved: true },
    });
    renderSheet({ sport: "football", league: "la-liga" }, club);
    await openSheet("Real Madrid");

    expect(getTeamDetailsAction).toHaveBeenCalledWith({
      sport: "football",
      league: "la-liga",
      teamId: "real-madrid",
      name: "Real Madrid CF",
      shortName: "Real Madrid",
      code: "RMA",
    });
    expect(screen.getByText("This club isn't listed at ESPN")).toBeInTheDocument();
  });

  it("shows empty states for a team with no games or players", async () => {
    vi.mocked(getTeamDetailsAction).mockResolvedValue({
      success: true,
      data: { ...details, groups: [], matches: [] },
    });
    renderSheet(NBA, { ...lakers, id: "OKC" });
    const sheet = await openSheet();
    expect(within(sheet).getByText("No games listed")).toBeInTheDocument();
    fireEvent.mouseDown(within(sheet).getByRole("tab", { name: "Players" }), { button: 0 });
    expect(within(sheet).getByText("No roster published")).toBeInTheDocument();
  });
});
