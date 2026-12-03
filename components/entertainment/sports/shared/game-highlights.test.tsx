// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";


const getGameHighlightsAction = vi.fn();
vi.mock("@/app/actions/sports", () => ({
  getGameHighlightsAction: (...args: unknown[]) => getGameHighlightsAction(...args),
}));

import { GameHighlightsButton, HighlightsSport } from "./game-highlights";

const game = {
  id: "77",
  kickoff: "2026-12-02T00:00:00Z",
  home: "Indiana Pacers",
  away: "Cleveland Cavaliers",
  title: "Pacers vs Cavaliers",
};

const button = (sport: "nba" | null) =>
  render(
    <HighlightsSport.Provider value={sport && { sport }}>
      <GameHighlightsButton game={game} />
    </HighlightsSport.Provider>
  );

describe("GameHighlightsButton", () => {
  beforeEach(() => getGameHighlightsAction.mockReset());

  it("is nothing in a sport without clips", () => {
    button(null);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("asks for the clips only once opened, plays the first and switches to another", async () => {
    getGameHighlightsAction.mockResolvedValue({
      success: true,
      data: [
        { id: "a", headline: "Game Highlights", seconds: 74, videoUrl: "https://cdn.example/a.mp4" },
        { id: "b", headline: "Alley-oop slam", seconds: 14, videoUrl: "https://cdn.example/b.mp4" },
      ],
    });
    button("nba");
    expect(getGameHighlightsAction).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Watch highlights: Pacers vs Cavaliers" }));
    expect(getGameHighlightsAction).toHaveBeenCalledWith({
      sport: "nba",
      gameId: "77",
      kickoff: "2026-12-02T00:00:00Z",
      home: "Indiana Pacers",
      away: "Cleveland Cavaliers",
    });
    expect(await screen.findByLabelText("Game Highlights")).toBeInTheDocument();
    expect(screen.getByText("1:14")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Alley-oop slam/ }));
    expect(screen.getByLabelText("Alley-oop slam")).toBeInTheDocument();
  });

  it("says so when ESPN has none yet, and when they could not be read", async () => {
    getGameHighlightsAction.mockResolvedValueOnce({ success: true, data: [] });
    const first = button("nba");
    fireEvent.click(screen.getByRole("button", { name: /Watch highlights/ }));
    expect(await screen.findByText(/has not published highlights/)).toBeInTheDocument();
    first.unmount();

    getGameHighlightsAction.mockResolvedValueOnce({ success: false, error: "Action failed" });
    button("nba");
    fireEvent.click(screen.getByRole("button", { name: /Watch highlights/ }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("could not be loaded"));
  });

  it("sends football's league with the game, from a card that names it itself", async () => {
    getGameHighlightsAction.mockResolvedValue({ success: true, data: [] });
    render(<GameHighlightsButton game={game} source={{ sport: "football", league: "la-liga" }} />);
    fireEvent.click(screen.getByRole("button", { name: /Watch highlights/ }));
    await waitFor(() =>
      expect(getGameHighlightsAction).toHaveBeenCalledWith(expect.objectContaining({ sport: "football", league: "la-liga" }))
    );
  });
});
