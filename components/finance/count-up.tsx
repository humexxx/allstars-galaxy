"use client";

import { useEffect, useState } from "react";

import { CountUp } from "@/components/ui/count-up";
import { sweepEasing } from "@/components/ui/motion-clock";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { formatCurrency } from "@/lib/utils/format";

import { CHART_START_EVENT, CHART_START_FALLBACK_MS } from "./dashboard-motion";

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
  duration,
  awaitChart = false,
}: {
  value: number;
  delay?: number;
  duration?: number;
  awaitChart?: boolean;
}): React.JSX.Element {
  const reducedMotion = usePrefersReducedMotion();
  const [released, setReleased] = useState(!awaitChart);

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

  return (
    <CountUp
      value={value}
      format={formatCurrency}
      delay={delay}
      duration={duration}
      seen={released}
      morphEasing={sweepEasing}
    />
  );
}
