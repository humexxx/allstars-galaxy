"use client";

import { CountUp } from "@/components/ui/count-up";
import { Progress } from "@/components/ui/progress";
import { Mono } from "@/components/ui/typography";
import { useDrawOnView } from "@/components/ui/use-draw-on-view";
import { formatTripMoney, moneyRange } from "@/lib/travel/format";
import { cn } from "@/lib/utils";

import { estimateBand, paidMeter } from "./paid-meter";

/**
 * Money counted on the way to its figure: whole units while it moves, so the
 * cents do not flicker in and out, and the exact amount once it lands.
 */
export function tripMoneyCount(value: number, currency: string): (shown: number) => string {
  return (shown) => formatTripMoney(Math.abs(shown - value) < 0.005 ? value : Math.round(shown), currency);
}

/**
 * The figure paid, what it is against, and the meter, arriving together: the
 * bar fills and the figure counts on one clock, held until the block is on
 * screen (in the planner's aside and on a shared trip it sits under the
 * itinerary on a phone). The track runs to the high estimate, with the
 * stretch above the low one tinted.
 */
export function PaidSoFar({
  paid,
  low,
  high,
  currency,
  className,
}: {
  paid: number;
  low: number;
  high: number;
  currency: string;
  className?: string;
}): React.ReactElement {
  const { ref, waiting } = useDrawOnView();
  const meter = paidMeter(paid, low, high);
  return (
    <div ref={ref} data-draw={waiting ? "wait" : undefined} className={cn("flex flex-col gap-1.5", className)}>
      {/* Wraps: in the narrow aside at 1024px the "of $8,747 ~ $9,977"
          beside the paid figure ran off the card's edge and was cut. */}
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
        <Mono className="text-xl font-semibold tabular-nums sm:text-2xl">
          <CountUp value={paid} format={tripMoneyCount(paid, currency)} seen={!waiting} />
        </Mono>
        <Mono className="shrink-0 text-xs text-muted-foreground">of {moneyRange(low, high, currency)}</Mono>
      </div>
      <Progress value={meter.fill} aria-label="Paid so far" style={estimateBand(meter.low)} />
    </div>
  );
}
