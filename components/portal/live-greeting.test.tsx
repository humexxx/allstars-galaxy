// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ReaderTimeZoneProvider } from "@/components/reader-time-zone";

import { LiveGreeting } from "./live-greeting";

const greetingAt = (iso: string, initial: string): void => {
  vi.setSystemTime(new Date(iso));
  render(
    <ReaderTimeZoneProvider timeZone="UTC">
      <LiveGreeting initial={initial} name="Jason" />
    </ReaderTimeZoneProvider>
  );
};

describe("LiveGreeting", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("changes when the reader's clock turns into another part of the day", () => {
    greetingAt("2026-12-03T11:59:30Z", "Good morning, Jason");
    act(() => void vi.advanceTimersByTime(10));
    expect(screen.getByText("Good morning, Jason")).toBeInTheDocument();

    act(() => void vi.advanceTimersByTime(32_000));
    expect(screen.getByText("Good afternoon, Jason")).toHaveClass("greeting-in");
    // The line it replaces leaves on its own, out of a screen reader's way.
    expect(screen.getByText("Good morning, Jason")).toHaveAttribute("aria-hidden");

    // An hour that changes nothing leaves it alone.
    act(() => void vi.advanceTimersByTime(3_600_000));
    expect(screen.getByText("Good afternoon, Jason")).toBeInTheDocument();
  });

  it("corrects a greeting that was already stale when the page came back", () => {
    greetingAt("2026-12-03T19:10:00Z", "Good morning, Jason");
    act(() => void vi.advanceTimersByTime(10));
    expect(screen.getByText("Good evening, Jason")).toBeInTheDocument();
  });
});
