// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/dynamic", () => ({ default: () => () => null }));

import { CompareView, type ComparePlanEntry } from "./compare-view";

const entry = (id: string, name: string, ending: ComparePlanEntry["ending"]): ComparePlanEntry =>
  ({
    plan: { id, name, color: "var(--chart-1)" },
    timeline: {},
    summary: { hadDebt: false, debtFreeDate: null, endDate: null },
    ending,
  }) as unknown as ComparePlanEntry;

describe("CompareView: where each plan ends", () => {
  it("shows each plan's own figures, and a portfolio only where there is one", () => {
    render(
      <CompareView
        today={new Date(Date.UTC(2026, 11, 28))}
        plans={[
          entry("a", "Base", { savings: 100, investments: 20, portfolio: 30, debt: 40, netWorth: 110 }),
          entry("b", "Move", { savings: 5, investments: 0, portfolio: 0, debt: 50, netWorth: -45 }),
        ]}
      />
    );
    const tile = (name: string): HTMLElement =>
      screen.getByRole("heading", { name }).parentElement?.parentElement as HTMLElement;
    const figures = (name: string): (string | null)[] =>
      within(tile(name)).getAllByRole("definition").map((d) => d.textContent);

    expect(figures("Base")).toEqual(["$100.00", "$20.00", "$30.00", "$40.00", "$110.00"]);
    expect(within(tile("Move")).queryByText("Portfolio")).toBeNull();
    expect(figures("Move")).toEqual(["$5.00", "$0.00", "$50.00", "-$45.00"]);
  });
});
