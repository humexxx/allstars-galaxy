"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";

import { MORPH_MS, SWEEP_MS } from "@/components/ui/motion-clock";
import { Progress } from "@/components/ui/progress";
import { Mono, Text } from "@/components/ui/typography";
import { cn } from "@/lib/utils";

/**
 * How much of the day's board is finished, beside the day it is. At the last
 * task the fill turns to success as it moves and a tick pops once it lands:
 * on load, as the fill arrives; after a tick, after the shorter move.
 */
export function DayProgress({ done, total }: { done: number; total: number }): React.ReactElement {
  const [arrived, setArrived] = useState(false);
  useEffect(() => {
    const settle = window.setTimeout(() => setArrived(true), SWEEP_MS);
    return () => window.clearTimeout(settle);
  }, []);
  const all = done === total;
  return (
    <div className="flex items-center gap-3">
      <Progress
        value={(done / total) * 100}
        aria-label={`${done} of ${total} tasks done`}
        className="w-28 sm:w-40"
        indicatorClassName={cn(
          "transition-[transform,background-color] motion-reduce:transition-none",
          all && "bg-success"
        )}
      />
      <Text
        as="span"
        variant="small"
        className={cn("inline-flex shrink-0 items-center gap-1", all && "font-medium text-success")}
      >
        {all ? (
          <>
            <DoneTick arrived={arrived} className="size-3.5" aria-hidden="true" />
            All done
          </>
        ) : (
          <>
            <Mono>{done}</Mono> of <Mono>{total}</Mono> done
          </>
        )}
      </Text>
    </div>
  );
}

/**
 * The tick that pops when the last task is done. Its delay is fixed when it
 * appears: on a day that loads already done it waits for the arrival
 * (SWEEP_MS), after a live tick only for the move (MORPH_MS). Read live, the
 * delay would shrink mid-wait at SWEEP_MS and end the pop before it played.
 */
function DoneTick({ arrived, className, ...props }: { arrived: boolean } & React.ComponentProps<typeof Check>): React.ReactElement {
  const [at] = useState(() => (arrived ? MORPH_MS : SWEEP_MS));
  return (
    <Check
      {...props}
      className={cn("chart-pop", className)}
      strokeWidth={3}
      style={{ "--chart-at": `${at}ms` } as React.CSSProperties}
    />
  );
}
