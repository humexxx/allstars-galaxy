// @vitest-environment jsdom
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { COUNT_MS } from "@/components/ui/motion-clock";

import { CountUpCurrency } from "./count-up";
import { CHART_START_EVENT, CHART_START_FALLBACK_MS } from "./dashboard-motion";

describe("CountUpCurrency", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const shown = (container: HTMLElement): string | null | undefined =>
    container.querySelector("[aria-hidden]")?.textContent;
  const pass = (ms: number): void => act(() => void vi.advanceTimersByTime(ms));

  it("holds at zero until the chart starts, then counts to its figure", () => {
    const { container } = render(<CountUpCurrency value={1000} awaitChart />);
    pass(CHART_START_FALLBACK_MS / 2);
    expect(shown(container)).toBe("$0.00");

    act(() => void window.dispatchEvent(new Event(CHART_START_EVENT)));
    pass(COUNT_MS + 50);
    expect(shown(container)).toBe("$1,000.00");
  });

  it("counts anyway when no chart ever starts", () => {
    const { container } = render(<CountUpCurrency value={1000} awaitChart />);
    pass(CHART_START_FALLBACK_MS);
    pass(COUNT_MS + 50);
    expect(shown(container)).toBe("$1,000.00");
  });
});
