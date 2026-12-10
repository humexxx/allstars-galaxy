// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";

import { ConfirmationDueButton } from "./confirmation-due";
import { ConfirmationPrompt } from "./confirmation-prompt";

vi.mock("./confirmation-dialog", () => ({
  ConfirmationDialog: (props: {
    onOpenChange: (open: boolean) => void;
    onSkip?: () => void;
  }) => (
    <div role="dialog">
      <button
        onClick={() => {
          props.onSkip?.();
          props.onOpenChange(false);
        }}
      >
        Skip for now
      </button>
      <button onClick={() => props.onOpenChange(false)}>Close</button>
    </div>
  ),
}));

const prompt = (
  <TooltipProvider>
    <ConfirmationDueButton />
    <ConfirmationPrompt
      planId="plan-1"
      planName="Main"
      monthLabel="Dec 5 – Jan 4"
      projected={{ savings: 0, investments: 0, debts: [] }}
      debts={[]}
    />
  </TooltipProvider>
);

async function mount(): Promise<void> {
  render(prompt);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(2500);
  });
}

describe("the confirmation prompt, once a day", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 8, 9, 0));
    window.localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("opens by itself, and a skip keeps it away for the rest of the day", async () => {
    await mount();
    fireEvent.click(screen.getByText("Skip for now"));
    expect(screen.queryByRole("dialog")).toBeNull();

    cleanup();
    await mount();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("is back the next day after a skip", async () => {
    await mount();
    fireEvent.click(screen.getByText("Skip for now"));
    cleanup();

    vi.setSystemTime(new Date(2026, 11, 9, 9, 0));
    await mount();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("the card's warning opens it again after a skip", async () => {
    await mount();
    fireEvent.click(screen.getByText("Skip for now"));
    fireEvent.click(screen.getByRole("button", { name: /isn't confirmed yet/ }));
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("closing without skipping does not mark the day", async () => {
    await mount();
    fireEvent.click(screen.getByText("Close"));
    expect(screen.queryByRole("dialog")).toBeNull();

    cleanup();
    await mount();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("shows no warning on a page without a prompt", () => {
    render(
      <TooltipProvider>
        <ConfirmationDueButton />
      </TooltipProvider>
    );
    expect(screen.queryByRole("button")).toBeNull();
  });
});
