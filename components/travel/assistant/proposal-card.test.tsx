// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { TravelProposal } from "@/types/travel-assistant";

import { ProposalCard, type TravelProposalState } from "./proposal-card";

const PROPOSAL: TravelProposal = {
  id: "p1",
  set: { summary: "Tidy Lisbon", changes: [] } as unknown as TravelProposal["set"],
  previews: [],
  lines: [
    { action: "add", subject: "item", tripTitle: "Lisbon", title: "Dinner", category: "food" },
    { action: "add", subject: "item", tripTitle: "Lisbon", title: "Tram 28", category: "transport" },
    { action: "change", subject: "item", tripTitle: "Lisbon", title: "Belém tower", detail: "$45 → $95" },
    { action: "remove", subject: "item", tripTitle: "Lisbon", title: "Hotel in Alfama" },
  ],
};

function card(state: TravelProposalState, canUndo = false): HTMLElement {
  render(
    <ProposalCard
      proposal={PROPOSAL}
      state={state}
      canUndo={canUndo}
      onApply={vi.fn()}
      onCancel={vi.fn()}
      onUndo={vi.fn()}
    />
  );
  return document.querySelector<HTMLElement>('[data-slot="proposal-card"]')!;
}

describe("ProposalCard", () => {
  it("counts what it would do by kind, and offers to apply or discard", () => {
    const el = card("open");
    expect(el).toHaveTextContent("2 new · 1 change · 1 removal");
    expect(screen.getByRole("button", { name: "Apply" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Discard" })).toBeEnabled();
    // The hairline rests while it waits on the user.
    expect(el).toHaveClass("assistant-glow");
    expect(el).not.toHaveClass("assistant-glow-busy");
  });

  it("moves only while the change is being written", () => {
    const el = card("applying");
    expect(el).toHaveClass("assistant-glow-busy");
    expect(screen.getByRole("button", { name: /Apply/ })).toBeDisabled();
  });

  it("becomes a plain receipt once applied", () => {
    const el = card("applied", true);
    expect(el).not.toHaveClass("assistant-glow");
    expect(screen.getByText("Applied")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Undo" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Apply" })).toBeNull();
  });

  it("steps back once discarded", () => {
    const el = card("cancelled");
    expect(el).toHaveClass("opacity-60");
    expect(screen.getByText("Discarded")).toBeInTheDocument();
  });

  it("shows a day put in a new order as one numbered list, not as removals and additions", () => {
    const proposal: TravelProposal = {
      ...PROPOSAL,
      lines: [
        {
          action: "change",
          subject: "order",
          tripTitle: "Charlotte",
          title: "Saturday, Jan 16",
          detail: "New order",
          order: [
            { id: "b", title: "Busch Gardens", category: "activity", moved: true },
            { id: "a", title: "Rental car", category: "transport", moved: true },
            { id: "c", title: "Drive to the port", category: "transport", moved: false },
          ],
        },
      ],
    };
    render(<ProposalCard proposal={proposal} state="open" canUndo={false} onApply={vi.fn()} onCancel={vi.fn()} onUndo={vi.fn()} />);
    const el = document.querySelector<HTMLElement>('[data-slot="proposal-card"]')!;

    expect(el).toHaveTextContent("1 day reordered");
    expect(el).not.toHaveTextContent(/removal|new\b/);
    expect(Array.from(el.querySelectorAll("ol li")).map((li) => li.textContent)).toEqual([
      "1Busch Gardens (moved)",
      "2Rental car (moved)",
      "3Drive to the port",
    ]);
  });

  it("lists a place already visited under the map, with no trip page to link to", () => {
    const proposal: TravelProposal = {
      id: "p3",
      set: { summary: "Kyoto on the map", changes: [] } as unknown as TravelProposal["set"],
      previews: [],
      lines: [
        { action: "add", subject: "visit", tripTitle: "Your map", title: "Kyoto, Japan", detail: "Mar 4 – 9, 2019 · Kyōto Prefecture, Japan", entityId: "v1" },
      ],
    };
    render(<ProposalCard proposal={proposal} state="applied" applied={proposal.lines} canUndo onApply={vi.fn()} onCancel={vi.fn()} onUndo={vi.fn()} />);
    const el = [...document.querySelectorAll<HTMLElement>('[data-slot="proposal-card"]')].at(-1)!;
    expect(el).toHaveTextContent("1 new");
    expect(el).toHaveTextContent("Your map · Mar 4 – 9, 2019 · Kyōto Prefecture, Japan");
    expect(el.querySelector("a")).toBeNull();
  });
});
