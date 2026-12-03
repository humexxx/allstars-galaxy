// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import type { DashboardBracket as Bracket, DashboardBracketSide } from "@/types/sports";

import { DashboardBracket } from "./dashboard-bracket";
import { matchTimeFormat } from "./shared/match-time";

const side = (code: string, score: number | null, winner = false): DashboardBracketSide => ({
  name: code,
  code,
  score,
  winner,
});

const draw = (ties: Bracket["rounds"][number]["ties"]): void => {
  render(
    <TooltipProvider>
      <DashboardBracket
        bracket={{ label: "Cup knockout", short: "Bracket", rounds: [{ label: "Final", ties }] }}
        format={matchTimeFormat("UTC")}
      />
    </TooltipProvider>
  );
};

describe("DashboardBracket", () => {
  it("prints each leg of a home-and-away tie before its aggregate, a dash for the one to play", () => {
    draw([
      {
        id: "f",
        home: side("CAR", 0),
        away: side("ALA", 0),
        decided: false,
        legs: [
          { home: 0, away: 0, playedAt: "2026-12-03T01:00:00Z" },
          { home: null, away: null, playedAt: "2026-12-07T00:00:00Z" },
        ],
      },
    ]);
    const tie = within(screen.getByRole("list", { name: "Final" })).getByRole("listitem");
    // The heading names the columns; each side reads leg, leg, aggregate.
    expect(tie).toHaveTextContent("12Agg");
    expect(tie).toHaveTextContent("leg 1: 0, –leg 2 to play, aggregate 0");
  });

  it("leaves a single game as its one score", () => {
    draw([{ id: "f", home: side("BLG", 3, true), away: side("GEN", 1), decided: true }]);
    const tie = within(screen.getByRole("list", { name: "Final" })).getByRole("listitem");
    expect(tie).not.toHaveTextContent("Agg");
    expect(tie).toHaveTextContent("3");
  });
});
