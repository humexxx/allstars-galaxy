// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SPORTS } from "@/lib/data/sports/registry";

import { SportPicker } from "./sport-picker";

describe("SportPicker", () => {
  it("marks the sport on screen in the tonal blue, and only that one", () => {
    render(<SportPicker active="nba" sports={SPORTS} favorites={new Set()} onPick={vi.fn()} />);
    const current = screen.getByRole("link", { name: "NBA" });
    expect(current).toHaveAttribute("aria-current", "page");
    expect(current).toHaveClass("bg-primary-container", "text-primary-container-foreground");

    const other = screen.getByRole("link", { name: "Padel" });
    expect(other).not.toHaveAttribute("aria-current");
    expect(other).not.toHaveClass("bg-primary-container");
    expect(other).toHaveClass("text-muted-foreground");
  });
});
