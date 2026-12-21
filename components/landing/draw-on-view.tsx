"use client";

import { useDrawOnView } from "@/components/ui/use-draw-on-view";

/**
 * Holds a drawing's arrival until it is on screen. The chart utilities
 * (`chart-sweep`, `chart-grow`, …) play on load by themselves; a drawing
 * below the fold would have finished unseen, so here it waits and plays once
 * a third of it shows. Without the observer nothing waits and it is simply drawn.
 */
export function DrawOnView({ children, className }: { children: React.ReactNode; className?: string }): React.ReactElement {
  const { ref, waiting } = useDrawOnView();
  return (
    <div ref={ref} data-draw={waiting ? "wait" : undefined} className={className}>
      {children}
    </div>
  );
}
