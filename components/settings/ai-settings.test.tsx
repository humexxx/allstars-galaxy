// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/ai-settings", () => ({ updateAiSettingsAction: vi.fn() }));
vi.mock("@/components/settings/milestones-form", () => ({ FinanceSettings: () => null }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

import { updateAiSettingsAction } from "@/app/actions/ai-settings";
import type { UserPreferences } from "@/types/preferences";

import { AiSettingsPane, creditLevel, creditShare } from "./ai-settings";
import { SettingsShell, type AiPaneData } from "./settings-shell";

const AI: AiPaneData = {
  settings: { model: "claude-opus-5-5", effort: "low", featureModels: {}, featureEfforts: {}, apiKeyExpiresOn: "2027-10-19" },
  usage: {
    today: { costUsd: 0.07, requests: 4 },
    months: [
      { month: "2026-10", costUsd: 12.345, requests: 120 },
      { month: "2026-09", costUsd: 3.5, requests: 40 },
    ],
  },
  keyConfigured: true,
  today: "2026-10-19",
};

const PREFS: UserPreferences = { financeMilestones: [] };

beforeEach(() => vi.clearAllMocks());

describe("AiSettingsPane", () => {
  it("shows this month's spend against the monthly credit", () => {
    render(<AiSettingsPane {...AI} />);
    expect(screen.getByText("October 2026")).toBeInTheDocument();
    expect(screen.getByText("$12.35")).toBeInTheDocument();
    expect(screen.getByText("of $100.00 · $87.66 left")).toBeInTheDocument();
    expect(screen.getByText(/Today \$0\.07 · 120 calls this month · renews Nov 1, 2026/)).toBeInTheDocument();
    expect(screen.getByText("September 2026")).toBeInTheDocument();
    expect(screen.getByText("365 days left")).toBeInTheDocument();
  });

  it("clears the expiry date and saves that there is none", async () => {
    vi.mocked(updateAiSettingsAction).mockResolvedValue({
      success: true,
      data: { model: "claude-opus-5-5", effort: "low", featureModels: {}, featureEfforts: {}, apiKeyExpiresOn: null },
    });
    render(<AiSettingsPane {...AI} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /clear/i }));
    });
    expect(updateAiSettingsAction).toHaveBeenCalledWith({ apiKeyExpiresOn: null });
  });

  it("says when the server has no key", () => {
    render(<AiSettingsPane {...AI} keyConfigured={false} />);
    expect(screen.getByText("Missing")).toBeInTheDocument();
  });
});

describe("SettingsShell", () => {
  it("has an AI category for admins only", () => {
    const { unmount } = render(<SettingsShell preferences={PREFS} />);
    expect(screen.queryByRole("tab", { name: "AI" })).toBeNull();
    unmount();
    render(<SettingsShell preferences={PREFS} ai={AI} />);
    expect(screen.getByRole("tab", { name: "AI" })).toBeInTheDocument();
  });

  it("fetches the AI pane when its tab is opened", async () => {
    render(<SettingsShell preferences={PREFS} ai={AI} />);
    const tab = screen.getByRole("tab", { name: "AI" });
    fireEvent.mouseDown(tab, { button: 0 });
    expect(await screen.findByText("October 2026")).toBeInTheDocument();
  });
});

describe("the monthly credit meter", () => {
  it("warns from 80% of the credit and turns once it is spent", () => {
    expect(creditLevel(79.99, 100)).toBe("within");
    expect(creditLevel(80, 100)).toBe("near");
    expect(creditLevel(100, 100)).toBe("near");
    expect(creditLevel(100.01, 100)).toBe("over");
    expect(creditShare(130, 100)).toBe(100);
    expect(creditShare(-1, 100)).toBe(0);
  });

  it("says by how much a month went over, in the destructive colour", () => {
    const over = { ...AI, usage: { ...AI.usage, months: [{ month: "2026-10", costUsd: 112.5, requests: 900 }] } };
    render(<AiSettingsPane {...over} />);
    const line = screen.getByText("of $100.00 · $12.50 over");
    expect(line).toHaveClass("text-destructive");
    const meter = screen.getByRole("progressbar", { name: "Share of the monthly credit spent" });
    expect(meter.querySelector('[data-slot="progress-indicator"]')).toHaveClass("bg-destructive");
  });
});
