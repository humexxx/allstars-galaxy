// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/trading-journal", () => ({
  deleteBalanceAdjustmentAction: vi.fn(),
  deleteCashMovementAction: vi.fn(),
  deleteTradeAction: vi.fn(async () => ({ success: true })),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { deleteTradeAction } from "@/app/actions/trading-journal";
import type { JournalTrade } from "@/types/trading";

import { JournalTradesTable } from "./journal-trades";

const trade: JournalTrade = {
  id: "t-1",
  symbol: "NVDA",
  side: "long",
  quantity: 10,
  multiplier: 1,
  entryPrice: 100,
  exitPrice: 110,
  openedAt: "2026-11-02T15:00:00.000Z",
  closedAt: "2026-11-03T15:00:00.000Z",
  openedDay: "2026-11-02",
  closedDay: "2026-11-03",
  fees: 0,
  setup: null,
  notes: null,
  status: "closed",
  pnl: 100,
  returnPct: 0.01,
  holdDays: 1,
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("JournalTradesTable — delete", () => {
  it("asks, naming the trade, and deletes only on the confirmation", async () => {
    render(<JournalTradesTable trades={[trade]} filter="all" onEdit={vi.fn()} onClose={vi.fn()} />);

    fireEvent.keyDown(screen.getByRole("button", { name: /NVDA/ }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: /delete/i }));

    expect(await screen.findByRole("alertdialog", { name: "Delete the NVDA trade?" })).toBeTruthy();
    expect(deleteTradeAction).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(deleteTradeAction).toHaveBeenCalledWith("t-1"));
  });
});
