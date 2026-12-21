"use client";

import { useEffect, useRef, useState } from "react";

import { Mono } from "@/components/ui/typography";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/utils/format";
import { periodHealthBand, type PeriodHealthBand } from "@/lib/finance/period-health";

import { COUNT_MS, countEasing, sweepEasing } from "@/components/finance/dashboard-motion";
import { MORPH_MS } from "@/components/ui/chart-motion";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

type FinancialHealthDonutProps = {
  /** Fixed monthly obligations: living expenses + scheduled debt payments. */
  obligations: number;
  /** Gross monthly income. */
  income: number;
  /** Outer ring diameter in px. Defaults to 110 (the desktop gauge). Pass a
   *  smaller value for the compact mobile badge. */
  size?: number;
  /** When false, hide the "$X of $Y" caption — used in the compact variant
   *  where the same figures already live in the KPI cards. */
  showFooter?: boolean;
};

type Status = { label: PeriodHealthBand["label"] | "No income"; color: string | null };

function statusFor(ratio: number, hasIncome: boolean): Status {
  return hasIncome ? periodHealthBand(ratio) : { label: "No income", color: null };
}

export function FinancialHealthDonut({
  obligations,
  income,
  size = 110,
  showFooter = true,
}: FinancialHealthDonutProps): React.JSX.Element {
  const hasIncome = Number.isFinite(income) && income > 0;
  const targetRatio = hasIncome ? Math.max(0, obligations) / income : 0;
  const status = statusFor(targetRatio, hasIncome);

  // Animated ratio for the ring fill + percentage label: the first count on
  // the clock and curve every figure of the dashboard counts up on, every
  // change after it in the charts' short beat — scrubbing the chart previews
  // each period here, and a full count per hovered period left the ring
  // chasing the pointer. With reduced motion the ring is simply drawn at its
  // value.
  const reducedMotion = usePrefersReducedMotion();
  const [animatedRatio, setDisplayedRatio] = useState(0);
  const counted = useRef(false);
  useEffect(() => {
    if (reducedMotion) return;
    let cancelled = false;
    let startRatio: number | null = null;
    const startTime = performance.now();
    const first = !counted.current;
    // A count that has started is the arrival: a retarget mid-way (scrubbing) takes the short move.
    counted.current = true;
    const duration = first ? COUNT_MS : MORPH_MS;
    const ease = first ? countEasing : sweepEasing;

    const tick = (now: number): void => {
      if (cancelled) return;
      const t = Math.min(1, (now - startTime) / duration);
      setDisplayedRatio((curr) => {
        if (startRatio === null) startRatio = curr;
        return startRatio + (targetRatio - startRatio) * ease(t);
      });
      if (t < 1) requestAnimationFrame(tick);
    };
    const raf = requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [targetRatio, reducedMotion]);
  const displayedRatio = reducedMotion ? targetRatio : animatedRatio;

  const displayedPercent = hasIncome
    ? `${Math.round(displayedRatio * 100)}%`
    : "—";
  // The name is built from the target, not the count-up: a screen reader
  // would otherwise announce whatever frame it happened to read.
  const targetPercent = hasIncome ? `${Math.round(targetRatio * 100)}%` : "no income";

  // Geometry: a full circle. We use SVG stroke-dasharray to fill the ring
  // proportionally to the displayed ratio. r and stroke scale off `size` so
  // the compact badge keeps the same proportions as the full gauge.
  const cx = size / 2;
  const cy = size / 2;
  const stroke = Math.max(6, Math.round(size * 0.109));
  const r = size * 0.4;
  const circumference = 2 * Math.PI * r;
  // Steps down for 4+ digits: a plan spending 30× its income read "3063%"
  // straight across the ring.
  // Sized from the target, not the count-up, so it doesn't jump mid-animation.
  const digits = hasIncome ? String(Math.round(targetRatio * 100)).length : 1;
  const percentClass =
    size >= 100
      ? digits >= 5
        ? "text-base"
        : digits === 4
          ? "text-lg"
          : "text-2xl"
      : digits >= 4
        ? "text-sm"
        : "text-lg";
  // The first lap is the ring itself. Past 100% (spending more than comes
  // in) it fades back and a second lap draws over it, so 300% reads as more
  // than 100% in the shape and not only in the colour; it stops at two laps.
  const filled = Math.min(1, Math.max(0, displayedRatio));
  const dashOffset = circumference * (1 - filled);
  const overflow = Math.min(1, Math.max(0, displayedRatio - 1));
  const firstLapOpacity = 1 - 0.55 * Math.min(1, overflow / 0.08);
  // A round cap on an empty (or nearly empty) arc is a stray dot at 12
  // o'clock: the first frame of the count, or a plan with no obligations.
  const cap = (share: number): "round" | "butt" => (share < 0.02 ? "butt" : "round");

  return (
    <div className="flex flex-col items-center gap-1">
      <div className="relative" style={{ width: size, height: size }}>
        <svg
          viewBox={`0 0 ${size} ${size}`}
          width={size}
          height={size}
          role="img"
          aria-label={`${status.label}, ${targetPercent} obligations to income`}
          // Rotate so the ring fills clockwise starting from 12 o'clock.
          style={{ transform: "rotate(-90deg)" }}
        >
          {/* Track */}
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke="currentColor"
            strokeOpacity={0.1}
            strokeWidth={stroke}
          />
          {/* Filled portion */}
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke={status.color ?? "currentColor"}
            strokeOpacity={firstLapOpacity}
            strokeWidth={stroke}
            strokeLinecap={cap(filled)}
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
          />
          {overflow > 0 && (
            <circle
              cx={cx}
              cy={cy}
              r={r}
              fill="none"
              stroke={status.color ?? "currentColor"}
              strokeWidth={stroke}
              strokeLinecap={cap(overflow)}
              strokeDasharray={circumference}
              strokeDashoffset={circumference * (1 - overflow)}
            />
          )}
        </svg>
        <div
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-0 flex flex-col items-center justify-center",
            !status.color && "text-muted-foreground"
          )}
          style={status.color ? { color: status.color } : undefined}
        >
          <span className={cn("font-mono font-bold leading-none tabular-nums", percentClass)}>
            {displayedPercent}
          </span>
          <span className="text-2xs font-medium">{status.label}</span>
        </div>
      </div>
      {showFooter && hasIncome && (
        <div className="text-2xs text-muted-foreground">
          <Mono>{formatCurrency(obligations)}</Mono> of{" "}
          <Mono>{formatCurrency(income)}</Mono>
        </div>
      )}
    </div>
  );
}
