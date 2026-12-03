// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/sports", () => ({ getGameHighlightsAction: vi.fn() }));

import { ReaderTimeZoneProvider } from "@/components/reader-time-zone";
import type { Match, Team } from "@/types/sports";

import { HighlightsSport } from "./game-highlights";
import { ScoreCard } from "./score-card";

const teams = new Map<string, Team>([
  ["germany", { id: "germany", name: "Germany", shortName: "Germany", code: "GER" }],
  ["paraguay", { id: "paraguay", name: "Paraguay", shortName: "Paraguay", code: "PAR" }],
]);

const shootout: Match = {
  id: "m-1",
  homeTeamId: "germany",
  awayTeamId: "paraguay",
  homeScore: 1,
  awayScore: 1,
  penalties: { home: 3, away: 4 },
  kickoff: "2026-06-29T19:00:00Z",
  status: "pen",
  stageLabel: "Round of 32",
};

describe("ScoreCard", () => {
  it("prints a shoot-out beside the score, not inside it", () => {
    render(<ScoreCard match={shootout} teams={teams} />);
    expect(screen.getByText("PEN 3–4")).toBeInTheDocument();
    expect(screen.getAllByText("1")).toHaveLength(2);
  });

  it("leaves its stage out under a heading that says it for the whole day", () => {
    const { rerender } = render(<ScoreCard match={shootout} teams={teams} />);
    expect(screen.getByText("Round of 32")).toBeInTheDocument();
    rerender(<ScoreCard match={shootout} teams={teams} hideStage />);
    expect(screen.queryByText("Round of 32")).toBeNull();
  });

  it("marks the side that won the shoot-out", () => {
    render(<ScoreCard match={shootout} teams={teams} />);
    expect(screen.getByText("Paraguay")).toHaveClass("font-semibold");
    expect(screen.getByText("Germany")).not.toHaveClass("font-semibold");
  });

  describe("when it is played", () => {
    const fixture: Match = {
      id: "m-3",
      homeTeamId: "germany",
      awayTeamId: "paraguay",
      homeScore: null,
      awayScore: null,
      kickoff: "2026-10-28T23:00:00Z",
      status: "scheduled",
    };
    const show = (m: Match, hideDay?: boolean): void => {
      render(
        <ReaderTimeZoneProvider timeZone="America/Costa_Rica">
          <ScoreCard match={m} teams={teams} hideDay={hideDay} />
        </ReaderTimeZoneProvider>
      );
    };

    it("prints the day over the kick-off time, the time in the names' colour", () => {
      show(fixture);
      expect(screen.getByText("Oct 28")).toBeInTheDocument();
      expect(screen.getByText("5:00 PM")).toHaveClass("text-xs", "text-foreground");
    });

    it("leaves the day out under a heading that names it, and keeps the time", () => {
      show(fixture, true);
      expect(screen.queryByText("Oct 28")).toBeNull();
      expect(screen.getByText("5:00 PM")).toBeInTheDocument();
    });

    it("leaves a result its status alone once the day is the heading's", () => {
      show({ ...fixture, status: "ft", homeScore: 2, awayScore: 1 }, true);
      expect(screen.queryByText("Oct 28")).toBeNull();
      expect(screen.getByText("FT")).toBeInTheDocument();
    });
  });

  describe("where to watch", () => {
    const fixture: Match = {
      id: "m-2",
      homeTeamId: "germany",
      awayTeamId: "paraguay",
      homeScore: null,
      awayScore: null,
      kickoff: "2026-10-28T23:00:00Z",
      status: "scheduled",
      broadcasts: ["NBC", "Peacock"],
    };

    it("names the first channel under the time, and every one for a screen reader", () => {
      render(<ScoreCard match={fixture} teams={teams} />);
      const line = screen.getByTitle("On NBC, Peacock");
      expect(within(line).getByText("NBC")).toHaveAttribute("aria-hidden");
      expect(within(line).getByText("On NBC, Peacock")).toHaveClass("sr-only");
      expect(line.querySelector("svg")).not.toBeNull();
    });

    it("cuts a name too wide for the column to the channel's own short one", () => {
      render(<ScoreCard match={{ ...fixture, broadcasts: ["Prime Video"] }} teams={teams} />);
      expect(within(screen.getByTitle("On Prime Video")).getByText("Prime")).toBeInTheDocument();
    });

    it("keeps it while the game is on, and drops it once it is over", () => {
      const { rerender } = render(<ScoreCard match={{ ...fixture, status: "live", homeScore: 50, awayScore: 48 }} teams={teams} />);
      expect(screen.getByTitle("On NBC, Peacock")).toBeInTheDocument();
      rerender(<ScoreCard match={{ ...fixture, status: "ft", homeScore: 101, awayScore: 99 }} teams={teams} />);
      expect(screen.queryByTitle("On NBC, Peacock")).toBeNull();
    });
  });
});

describe("ScoreCard highlights", () => {
  const game = (status: Match["status"], recap = true): Match => ({
    id: "1",
    ...(recap && status === "ft" ? { highlightsId: "401910068" } : {}),
    homeTeamId: "germany",
    awayTeamId: "paraguay",
    homeScore: status === "scheduled" ? null : 2,
    awayScore: status === "scheduled" ? null : 1,
    kickoff: "2026-06-20T18:00:00Z",
    status,
  });
  const card = (status: Match["status"], sport: "nba" | null, recap = true): void => {
    render(
      <HighlightsSport.Provider value={sport && { sport }}>
        <ScoreCard match={game(status, recap)} teams={teams} />
      </HighlightsSport.Provider>
    );
  };

  it("offers a finished game's highlights only in a sport that has them", () => {
    card("ft", "nba");
    expect(screen.getByRole("button", { name: "Watch highlights: Germany vs Paraguay" })).toBeInTheDocument();
  });

  it("offers none for a game still to play, outside those sports, or with no recap out", () => {
    card("scheduled", "nba");
    card("ft", null);
    card("ft", "nba", false);
    expect(screen.queryByRole("button", { name: /Watch highlights/ })).not.toBeInTheDocument();
  });
});
