"use client";

import { useEffect, useRef, useState } from "react";

import { MORPH_MS } from "@/components/ui/chart-motion";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { formatCurrency } from "@/lib/utils/format";

import {
  CHART_START_EVENT,
  CHART_START_FALLBACK_MS,
  COUNT_MS,
  countEasing,
  sweepEasing,
} from "./dashboard-motion";

/**
 * A currency figure that counts up from $0 to `value` on mount, after
 * `delay` ms, on the card's count-up curve — and from the figure it showed to
 * the new one when `value` changes (a new horizon), without the delay and in
 * the charts' short change beat, so it lands with the line that moves beside
 * it. The final figure sits invisibly under it and holds the width, so the
 * row never reflows while the digits grow; under reduced motion it is simply
 * the figure.
 *
 * `awaitChart` holds the first count (at $0) until a projection chart starts
 * drawing (`CHART_START_EVENT`), so the figure and its series share a clock.
 */
export function CountUpCurrency({
  value,
  delay = 0,
  duration = COUNT_MS,
  awaitChart = false,
}: {
  value: number;
  delay?: number;
  duration?: number;
  awaitChart?: boolean;
}): React.JSX.Element {
  const reducedMotion = usePrefersReducedMotion();
  const [shown, setShown] = useState<number | null>(null);
  const [released, setReleased] = useState(!awaitChart);
  /** What is on screen now: where the next count starts from. */
  const current = useRef<number | null>(null);

  useEffect(() => {
    if (released || reducedMotion) return;
    const release = (): void => setReleased(true);
    window.addEventListener(CHART_START_EVENT, release, { once: true });
    const fallback = window.setTimeout(release, CHART_START_FALLBACK_MS);
    return () => {
      window.removeEventListener(CHART_START_EVENT, release);
      window.clearTimeout(fallback);
    };
  }, [released, reducedMotion]);

  useEffect(() => {
    if (reducedMotion) return;
    if (!released) {
      const hold = requestAnimationFrame(() => setShown((s) => s ?? 0));
      return () => cancelAnimationFrame(hold);
    }
    const first = current.current === null;
    const from = current.current ?? 0;
    const wait = first ? delay : 0;
    const length = first ? duration : MORPH_MS;
    const ease = first ? countEasing : sweepEasing;
    let raf = 0;
    let start: number | null = null;
    const tick = (now: number): void => {
      start ??= now + wait;
      const t = Math.min(1, Math.max(0, (now - start) / length));
      const next = from + (value - from) * ease(t);
      current.current = next;
      setShown(next);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, delay, duration, reducedMotion, released]);

  const final = formatCurrency(value);
  if (reducedMotion || shown === null) return <>{final}</>;
  return (
    <span className="relative inline-block">
      <span className="invisible">{final}</span>
      <span className="absolute inset-0" aria-hidden="true">
        {formatCurrency(shown)}
      </span>
      <span className="sr-only">{final}</span>
    </span>
  );
}
