"use client";

import { useCountUp, type CountUpOptions } from "@/hooks/use-count-up";
import { cn } from "@/lib/utils";

type CountUpProps = CountUpOptions & {
  value: number;
  format?: (value: number) => string;
  className?: string;
};

const whole = (value: number): string => Math.round(value).toLocaleString("en-US");

/**
 * A number counted on the charts' clock (`useCountUp`). The final figure sits
 * invisibly under the count and holds the width, so the row never reflows
 * while the digits change, and a screen reader hears only the final one.
 */
export function CountUp({ value, format = whole, className, ...options }: CountUpProps): React.ReactElement {
  const shown = useCountUp(value, options);
  const final = format(value);
  if (shown === null) return <>{final}</>;
  return (
    <span className={cn("relative inline-block", className)}>
      <span className="invisible">{final}</span>
      <span className="absolute inset-0" aria-hidden="true">
        {format(shown)}
      </span>
      <span className="sr-only">{final}</span>
    </span>
  );
}
