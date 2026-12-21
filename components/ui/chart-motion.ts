"use client";

import { useEffect, useState } from "react";

import { STAGGER_MS, SWEEP_MS, sweepEasing } from "@/components/finance/dashboard-motion";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

/** A change of range or filter: the shape moves to its new place, it is not drawn again. */
export const MORPH_MS = 420;

// recharts types `animationEasing` as the named curves only, but its animator
// takes any t → progress function. Floored at 0: a reveal's clip takes the
// value as a width, and an SVG <rect> refuses a negative one.
type Easing = "ease-out";
const easing = ((t: number): number => Math.max(0, sweepEasing(t))) as unknown as Easing;

export type ChartDraw = {
  isAnimationActive: boolean;
  animationBegin?: number;
  animationDuration?: number;
  animationEasing?: Easing;
};

/**
 * How a recharts series arrives, the same on every chart of the app: it
 * sweeps in on the dashboard's clock and curve, each series a beat after the
 * one before it, and from then on a change of data moves the shape in a
 * shorter beat. Nothing moves under reduced motion — recharts animates there
 * unless told not to.
 *
 * `seen` is false while the chart is still below the fold (`useDrawOnView`,
 * handed to `ChartContainer` as `waiting`): its clock starts when it shows,
 * so a chart further down the page arrives when it is read, not unseen.
 */
export function useChartDraw(series: number = 1, seen: boolean = true): (order?: number) => ChartDraw {
  const reducedMotion = usePrefersReducedMotion();
  const [intro, setIntro] = useState(true);
  useEffect(() => {
    if (!seen) return;
    const done = window.setTimeout(() => setIntro(false), SWEEP_MS + series * STAGGER_MS);
    return () => window.clearTimeout(done);
  }, [series, seen]);
  return (order = 0) =>
    reducedMotion
      ? { isAnimationActive: false }
      : intro
        ? { isAnimationActive: true, animationBegin: order * STAGGER_MS, animationDuration: SWEEP_MS, animationEasing: easing }
        : { isAnimationActive: true, animationBegin: 0, animationDuration: MORPH_MS, animationEasing: easing };
}
