// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CompetitionRail } from "./competition-rail";

const groups = [
  { label: "International", items: [{ id: "worlds", name: "Worlds" }] },
  { label: "Leagues", items: [{ id: "lec", name: "LEC" }, { id: "lck", name: "LCK" }] },
];

describe("CompetitionRail", () => {
  it("marks the competition on screen and picks another on a tap", () => {
    const onPick = vi.fn();
    render(<CompetitionRail label="Leagues and events" groups={groups} value="lec" onPick={onPick} />);
    expect(screen.getByRole("button", { name: "LEC" })).toHaveAttribute("aria-current", "true");
    fireEvent.click(screen.getByRole("button", { name: "LCK" }));
    expect(onPick).toHaveBeenCalledWith("lck");
  });

  it("does nothing on a tap on the one on screen", () => {
    const onPick = vi.fn();
    render(<CompetitionRail label="Leagues and events" groups={groups} value="lec" onPick={onPick} />);
    fireEvent.click(screen.getByRole("button", { name: "LEC" }));
    expect(onPick).not.toHaveBeenCalled();
  });

  it("is not drawn for a single competition", () => {
    const { container } = render(
      <CompetitionRail label="Competitions" groups={[{ items: [{ id: "a", name: "A" }] }]} value="a" onPick={vi.fn()} />
    );
    expect(container).toBeEmptyDOMElement();
  });
});
