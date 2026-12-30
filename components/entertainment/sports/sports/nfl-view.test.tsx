// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/sports", () => ({ setSportTeamFilterAction: vi.fn() }));

import { NFL_DATA } from "@/lib/data/sports/nfl";
import type { NflData } from "@/types/sports";

import { NflView } from "./nfl-view";

describe("NflView", () => {
  it("is headed by the league, and opens on Overview with no bracket tab", () => {
    render(<NflView data={{ ...NFL_DATA, playoffs: [] }} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("NFL");
    expect(screen.getByRole("tab", { selected: true })).toHaveTextContent("Overview");
    expect(screen.queryByRole("tab", { name: "Playoffs" })).toBeNull();
  });

  it("puts the standings beside the games, in the shared split", () => {
    const { container } = render(<NflView data={{ ...NFL_DATA, playoffs: [] }} />);
    const standings = screen.getByText("Standings").closest("section")!;
    const games = container.querySelector("[data-day]")!.closest("section")!;

    expect(standings.parentElement).toBe(games.parentElement);
    expect(standings.parentElement).toHaveClass("@4xl:grid-cols-[2fr_1fr]");
    expect(standings).toHaveClass("@2xl:sticky");
    expect(within(standings).getByRole("group", { name: "Conference" })).toBeInTheDocument();
    expect(within(standings).getByRole("table", { name: "AFC standings" })).toBeInTheDocument();
  });

  it("names the table by the conference shown, each row by its team, and spells out W, L and T", () => {
    render(<NflView data={{ ...NFL_DATA, playoffs: [] }} />);
    const afc = screen.getByRole("table", { name: "AFC standings" });
    expect(within(afc).getAllByRole("rowheader")[0]).toHaveTextContent("Bills");
    for (const [name, letter] of [["Wins", "W"], ["Losses", "L"], ["Ties", "T"]]) {
      expect(within(afc).getByRole("columnheader", { name })).toHaveTextContent(letter);
    }

    fireEvent.click(screen.getByRole("radio", { name: "NFC" }));
    expect(screen.getByRole("table", { name: "NFC standings" })).toBeInTheDocument();
  });

  it("prints each team's wins, losses and ties in that order", () => {
    const [first, ...rest] = NFL_DATA.standings;
    const tied = { ...first, position: 1, wins: 9, losses: 6, ties: 2 };
    render(<NflView data={{ ...NFL_DATA, standings: [tied, ...rest.map((s) => ({ ...s, position: s.position + 1 }))], playoffs: [] }} />);
    const row = within(screen.getByRole("table", { name: `${first.conference.toUpperCase()} standings` })).getAllByRole("row")[1];
    expect(within(row).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["1", "9", "6", "2"]);
  });

  it("has no Playoffs tab while the bracket has nobody in it, and opens on it once it has", () => {
    const [home, away] = NFL_DATA.teams;
    const round = (homeTeamId: string | null, awayTeamId: string | null): NflData["playoffs"] => [
      { id: "final", label: "Super Bowl", matches: [{ id: "sb", homeTeamId, awayTeamId }] },
    ];
    const { unmount } = render(<NflView data={{ ...NFL_DATA, playoffs: round(null, null) }} />);
    expect(screen.queryByRole("tab", { name: "Playoffs" })).toBeNull();
    unmount();

    render(<NflView data={{ ...NFL_DATA, playoffs: round(home.id, away.id) }} />);
    expect(screen.getByRole("tab", { selected: true })).toHaveTextContent("Playoffs");
    expect(screen.getByText("Super Bowl")).toBeInTheDocument();
  });
});

