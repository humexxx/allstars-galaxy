// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";


const getGameHighlightsAction = vi.fn();
vi.mock("@/app/actions/sports", () => ({
  getGameHighlightsAction: (...args: unknown[]) => getGameHighlightsAction(...args),
}));

import { GameHighlightsButton, HighlightsSport, momentDelay, momentPositions } from "./game-highlights";

const game = { eventId: "401910068", kickoff: "2026-12-02T00:00:00Z", title: "Pacers vs Cavaliers" };
const none = { recap: null, moments: [] };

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

  it("draws a play's still at the row's size, and the original if that fails", async () => {
    const still = "https://espnmedia-cdn.akamaized.net/espn/media/common/a/a.jpg";
    getGameHighlightsAction.mockResolvedValue({
      success: true,
      data: { recap: null, moments: [{ id: "b", headline: "Alley-oop slam", videoUrl: "https://cdn.example/b.mp4", thumbnailUrl: still }] },
    });
    button("nba");
    fireEvent.click(screen.getByRole("button", { name: "Watch highlights: Pacers vs Cavaliers" }));

    const video = await screen.findByLabelText("Alley-oop slam");
    expect(video).toHaveAttribute("poster", still);
    const thumb = document.querySelector("li img")!;
    expect(thumb).toHaveAttribute("src", expect.stringContaining("/combiner/i?img="));
    expect(thumb).toHaveAttribute("src", expect.stringContaining("&w=168&h=95&"));
    fireEvent.error(thumb);
    expect(thumb).toHaveAttribute("src", still);
  });

  it("asks only once opened, plays the whole game first, and a play from the line when one is picked", async () => {
    getGameHighlightsAction.mockResolvedValue({
      success: true,
      data: {
        recap: { id: "a", headline: "Game Highlights", seconds: 74, videoUrl: "https://cdn.example/a.mp4" },
        moments: [
          { id: "b", headline: "Alley-oop slam", seconds: 14, videoUrl: "https://cdn.example/b.mp4" },
          { id: "c", headline: "And-1 falls", seconds: 17, videoUrl: "https://cdn.example/c.mp4" },
        ],
      },
    });
    button("nba");
    expect(getGameHighlightsAction).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Watch highlights: Pacers vs Cavaliers" }));
    expect(getGameHighlightsAction).toHaveBeenCalledWith({
      sport: "nba",
      eventId: "401910068",
      kickoff: "2026-12-02T00:00:00Z",
    });
    expect(await screen.findByLabelText("Game Highlights")).toBeInTheDocument();
    expect(screen.getByText("The whole game")).toBeInTheDocument();
    const whole = screen.getByRole("button", { name: /Whole game/ });
    expect(whole).toHaveAttribute("aria-pressed", "true");
    expect(whole).toHaveTextContent("1:14");

    // The line's second mark.
    fireEvent.click(screen.getByRole("button", { name: "Play 2: And-1 falls" }));
    expect(screen.getByLabelText("And-1 falls")).toBeInTheDocument();
    expect(screen.getByText("One play")).toBeInTheDocument();

    // And back to the whole game.
    fireEvent.click(screen.getByRole("button", { name: /Whole game/ }));
    expect(screen.getByLabelText("Game Highlights")).toBeInTheDocument();
  });

  it("is just the recap for a game with no single plays", async () => {
    getGameHighlightsAction.mockResolvedValue({
      success: true,
      data: { recap: { id: "a", headline: "Game Highlights", videoUrl: "https://cdn.example/a.mp4" }, moments: [] },
    });
    button("nba");
    fireEvent.click(screen.getByRole("button", { name: /Watch highlights/ }));
    expect(await screen.findByLabelText("Game Highlights")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Key moments" })).not.toBeInTheDocument();
  });

  it("says so when ESPN took them down, and when they could not be read", async () => {
    getGameHighlightsAction.mockResolvedValueOnce({ success: true, data: none });
    const first = button("nba");
    fireEvent.click(screen.getByRole("button", { name: /Watch highlights/ }));
    expect(await screen.findByText(/has taken this game.s highlights down/)).toBeInTheDocument();
    first.unmount();

    getGameHighlightsAction.mockResolvedValueOnce({ success: false, error: "Action failed" });
    button("nba");
    fireEvent.click(screen.getByRole("button", { name: /Watch highlights/ }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("could not be loaded"));

    getGameHighlightsAction.mockResolvedValueOnce({ success: true, data: none });
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText(/has taken this game.s highlights down/)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("sends football's league with the game, from a card that names it itself", async () => {
    getGameHighlightsAction.mockResolvedValue({ success: true, data: none });
    render(<GameHighlightsButton game={game} source={{ sport: "football", league: "la-liga" }} />);
    fireEvent.click(screen.getByRole("button", { name: /Watch highlights/ }));
    await waitFor(() =>
      expect(getGameHighlightsAction).toHaveBeenCalledWith(expect.objectContaining({ sport: "football", league: "la-liga" }))
    );
  });
});

describe("momentPositions", () => {
  const play = (id: string, headline: string, publishedAt?: string) => ({ id, headline, publishedAt });

  it("places football's goals by the minute their headline names", () => {
    const at = momentPositions([play("1", "Rubén García scores in the 18'"), play("2", "Osambela slots in the 63'")], null);
    expect(at).toEqual([20, 70]);
  });

  it("spaces the plays as the game spaced them, in order, ending before the recap came out", () => {
    const recap = play("r", "Game Highlights", "2026-12-02T02:40:00Z");
    const at = momentPositions(
      [
        play("1", "Opening goal", "2026-12-02T00:10:00Z"),
        play("2", "Second goal", "2026-12-02T00:40:00Z"),
        play("3", "Late save", "2026-12-02T02:10:00Z"),
      ],
      recap
    );
    expect(at[0]).toBe(8);
    expect(at[1] - at[0]).toBeLessThan(at[2] - at[1]);
    expect(at[2]).toBeLessThan(94);
  });

  it("keeps marks from touching, and all of them on the line", () => {
    const at = momentPositions(
      Array.from({ length: 12 }, (_, i) => play(String(i), "Goal", `2026-12-02T02:00:${String(i).padStart(2, "0")}Z`)),
      play("r", "Game Highlights", "2026-12-02T02:40:00Z")
    );
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThan(5);
    expect(at[0]).toBeGreaterThanOrEqual(0);
    expect(at.at(-1)).toBeLessThanOrEqual(96);
  });
});

describe("momentDelay", () => {
  it("lands the plays after the line has grown, one after another", () => {
    expect([0, 1, 2].map(momentDelay)).toEqual([200, 260, 320]);
  });
});
