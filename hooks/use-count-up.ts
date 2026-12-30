"use client";

import { useEffect, useRef, useState } from "react";

import { COUNT_MS, MORPH_MS, countEasing } from "@/components/ui/motion-clock";

import { usePrefersReducedMotion } from "./use-prefers-reduced-motion";

type Easing = (t: number) => number;

/** Where a count from `from` to `to` stands `elapsed` ms into a count of `duration` ms. */
export function countAt(
  from: number,
  to: number,
  elapsed: number,
  duration: number,
  easing: Easing = countEasing
): number {
  const t = duration <= 0 ? 1 : Math.min(1, Math.max(0, elapsed / duration));
  return from + (to - from) * easing(t);
}

export type CountUpOptions = {
  /** Before the first count only: the figure's place on its chart's clock. */
  delay?: number;
  /** The first count, from zero. */
  duration?: number;
  /** Every later count, from the figure shown to the new one. */
  morph?: number;
  /** The later counts' curve: a module-level function, or every render restarts the count. */
  morphEasing?: Easing;
  /** False while the figure's chart is still below the fold: it holds at zero. */
  seen?: boolean;
};

/**
 * A figure counted on the charts' clock: from zero to `value` as its chart
 * arrives, then from what it shows to each new value in the charts' short
 * beat. Null means "show the value itself" — on the server, before the first
 * frame, and always under reduced motion.
 */
export function useCountUp(
  value: number,
  { delay = 0, duration = COUNT_MS, morph = MORPH_MS, morphEasing = countEasing, seen = true }: CountUpOptions = {}
): number | null {
  const reducedMotion = usePrefersReducedMotion();
  const [shown, setShown] = useState<number | null>(null);
  const current = useRef<number | null>(null);

  useEffect(() => {
    if (reducedMotion) return;
    if (!seen) {
      current.current = null;
      const raf = requestAnimationFrame(() => setShown(0));
      return () => cancelAnimationFrame(raf);
    }
    const first = current.current === null;
    const from = current.current ?? 0;
    const wait = first ? delay : 0;
    const length = first ? duration : morph;
    const easing = first ? countEasing : morphEasing;
    let raf = 0;
    let start: number | null = null;
    const tick = (now: number): void => {
      start ??= now + wait;
      const next = countAt(from, value, now - start, length, easing);
      current.current = next;
      setShown(next);
      if (now - start < length) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, delay, duration, morph, morphEasing, seen, reducedMotion]);

  return reducedMotion ? null : shown;
}
