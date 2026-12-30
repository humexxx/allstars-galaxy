import type { ReactNode } from "react";

import { Card, CardAction, CardContent, CardHeader } from "@/components/ui/card";
import { Eyebrow, Mono, Text } from "@/components/ui/typography";
import { cn } from "@/lib/utils";
import { formatCurrency, moneySign } from "@/lib/utils/format";

type StatCardTone = "positive" | "negative" | "neutral";

type StatCardProps = {
  label: ReactNode;
  value: ReactNode;
  sublabel?: ReactNode;
  tone?: StatCardTone;
  /** Shown beside the figure and NEVER masked. A share is not a balance: it
   *  says how things stand without revealing how much money is involved,
   *  which is the whole point of masked mode. */
  percent?: string;
  action?: ReactNode;
  /** Optional bare trend line under the figure — a sparkline, no axes and no
   *  labels. It gives the number a direction without spending a whole chart
   *  on it. Keep it decorative: anything the reader must be able to read
   *  precisely belongs in `sublabel`. */
  chart?: ReactNode;
  /** The figure the rest of the grid is read against: one step larger, where its
   *  column has room for seven figures. One per grid. */
  lead?: boolean;
  className?: string;
};

/**
 * Masks a figure without changing how much room it takes.
 *
 * The old mask was a fixed `****`, which is both narrower than the number it
 * replaced and a different glyph width, so toggling privacy made every card
 * resize and the page jump. Bullets in a tabular-nums span occupy one digit
 * slot each, so a masked value is exactly as wide as the real one.
 */
export function maskValue(value: string): string {
  return "•".repeat(Math.max(3, value.replace(/[^\d]/g, "").length));
}

/** A dollar figure, or its mask when the reader hid the amounts. */
export function maskedCurrency(value: number, hide: boolean): string {
  const formatted = formatCurrency(value);
  return hide ? maskValue(formatted) : formatted;
}

export function statToneClass(tone?: StatCardTone): string {
  if (tone === "positive") return "text-success";
  if (tone === "negative") return "text-destructive";
  return "";
}

/** An amount's tone by its sign. A zero is neutral, never green. */
export function moneyTone(amount: number): "positive" | "negative" | undefined {
  const sign = moneySign(amount);
  return sign > 0 ? "positive" : sign < 0 ? "negative" : undefined;
}

export function StatCard({
  label,
  value,
  sublabel,
  tone,
  percent,
  action,
  chart,
  lead = false,
  className,
}: StatCardProps) {
  return (
    <Card size="sm" className={cn("data-[size=sm]:gap-1", className)}>
      <CardHeader>
        <Eyebrow as="div">{label}</Eyebrow>
        {action && <CardAction>{action}</CardAction>}
      </CardHeader>
      <CardContent className="flex flex-col gap-1">
        {/* One row, never wrapping. Letting the share drop to its own line
            gave cards different heights and knocked every sublabel out of
            alignment across the grid — and which cards wrapped depended on how
            long that card's number happened to be. */}
        <div className="flex items-baseline gap-x-2 whitespace-nowrap">
          <Mono
            className={cn(
              "font-semibold tabular-nums",
              lead ? "text-3xl @md:text-2xl @5xl:text-3xl" : "text-xl sm:text-2xl",
              statToneClass(tone)
            )}
          >
            {value}
          </Mono>
          {percent && (
            <Mono
              className={cn("text-xs tabular-nums opacity-70", statToneClass(tone))}
            >
              {percent}
            </Mono>
          )}
        </div>
        {sublabel && (
          <Text variant="small" as="div">
            {sublabel}
          </Text>
        )}
        {chart && (
          <div aria-hidden="true" className="pt-1">
            {chart}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
