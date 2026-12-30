// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/app/actions/trading-assistant", () => ({ applyTradingChangesAction: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { applyTradingChangesAction } from "@/app/actions/trading-assistant";
import type { TradingAssistantEvent, TradingProposal } from "@/types/trading-assistant";

import { TradingAssistant } from "./trading-assistant";

const proposal = (id: string, summary: string): TradingProposal => ({
  id,
  set: { summary, changes: [] },
  lines: [{ action: "deposit", title: summary, details: [], pnl: null }],
  before: { balance: 1000, openPositions: 0, monthPnl: 0, winRate: null },
  after: { balance: 3000, openPositions: 0, monthPnl: 0, winRate: null },
});
const DEPOSIT = proposal("toolu_1", "Add two thousand");

function stream(...replies: TradingAssistantEvent[][]): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      const lines = (replies.shift() ?? []).map((e) => `${JSON.stringify(e)}\n`).join("");
      return new Response(lines, { status: 200 });
    })
  );
}

async function say(text: string): Promise<void> {
  fireEvent.change(screen.getByLabelText("Message the trading assistant"), { target: { value: text } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
  });
}

async function apply(): Promise<void> {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
  });
}

beforeEach(() => {
  render(<TradingAssistant />);
  fireEvent.click(screen.getByRole("button", { name: "Open the trading assistant" }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("TradingAssistant", () => {
  it("shows the balance before and after, and applies the proposal", async () => {
    stream([{ type: "proposal", proposal: DEPOSIT }]);
    await say("Deposit 2000");
    expect(screen.getByText("$1,000.00")).toBeInTheDocument();
    expect(screen.getByText("$3,000.00")).toBeInTheDocument();

    vi.mocked(applyTradingChangesAction).mockResolvedValueOnce({
      success: true,
      data: DEPOSIT.after,
    });
    await apply();
    expect(applyTradingChangesAction).toHaveBeenCalledWith(DEPOSIT.set);
    expect(screen.getByText("Applied")).toBeInTheDocument();
    expect(router.refresh).toHaveBeenCalled();
  });

  it("gives the card back when the connection drops during Apply", async () => {
    stream([{ type: "proposal", proposal: DEPOSIT }]);
    await say("Deposit 2000");
    vi.mocked(applyTradingChangesAction).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await apply();
    expect(screen.getByRole("alert")).toHaveTextContent("Could not reach the server");
    expect(screen.getByRole("button", { name: "Apply" })).toBeEnabled();
  });

  it("discards a proposal still waiting when a newer one arrives", async () => {
    stream([{ type: "proposal", proposal: DEPOSIT }], [{ type: "proposal", proposal: proposal("toolu_2", "Add three") }]);
    await say("Deposit 2000");
    await say("Better three");
    expect(screen.getByText("Discarded")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Apply" })).toHaveLength(1);
  });
});
