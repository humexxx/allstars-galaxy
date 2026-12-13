"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Holds a drawing's arrival until it is on screen. The chart utilities
 * (`chart-sweep`, `chart-grow`, …) play on load by themselves; a drawing
 * below the fold would have finished unseen, so here it waits and plays once
 * a third of it shows. Without the observer nothing waits and it is simply drawn.
 */
export function DrawOnView({ children, className }: { children: React.ReactNode; className?: string }): React.ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  const [waiting, setWaiting] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return setWaiting(true);
        setWaiting(false);
        observer.disconnect();
      },
      { threshold: 0.35 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} data-draw={waiting ? "wait" : undefined} className={className}>
      {children}
    </div>
  );
}
