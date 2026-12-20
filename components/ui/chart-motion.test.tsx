// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { STAGGER_MS, SWEEP_MS } from "@/components/finance/dashboard-motion";

import { MORPH_MS, useChartDraw } from "./chart-motion";

describe("useChartDraw", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("sweeps each series in a beat after the last, then only moves the shape", () => {
    const { result } = renderHook(() => useChartDraw(2));
    expect(result.current(0)).toMatchObject({ isAnimationActive: true, animationBegin: 0, animationDuration: SWEEP_MS });
    expect(result.current(1)).toMatchObject({ animationBegin: STAGGER_MS, animationDuration: SWEEP_MS });

    act(() => void vi.advanceTimersByTime(SWEEP_MS + 2 * STAGGER_MS));
    expect(result.current(1)).toMatchObject({ isAnimationActive: true, animationBegin: 0, animationDuration: MORPH_MS });
  });

  it("starts its clock only once the chart is seen, so a chart below the fold still sweeps in", () => {
    const { result, rerender } = renderHook(({ seen }) => useChartDraw(1, seen), { initialProps: { seen: false } });
    act(() => void vi.advanceTimersByTime(5_000));
    expect(result.current()).toMatchObject({ animationDuration: SWEEP_MS });

    rerender({ seen: true });
    expect(result.current()).toMatchObject({ animationDuration: SWEEP_MS });
    act(() => void vi.advanceTimersByTime(SWEEP_MS + STAGGER_MS));
    expect(result.current()).toMatchObject({ animationDuration: MORPH_MS });
  });

  it("draws nothing in motion for a reader who asked for less of it", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("reduce"),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    const { result } = renderHook(() => useChartDraw());
    expect(result.current()).toEqual({ isAnimationActive: false });
  });
});
