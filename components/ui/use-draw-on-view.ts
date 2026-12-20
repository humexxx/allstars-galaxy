"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Whether a drawing is still below the fold, waiting to arrive. It reads as
 * not waiting until the observer says otherwise (the server render, a test
 * without IntersectionObserver, a drawing already on screen), and once the
 * drawing has been seen it never waits again: a chart plays its arrival once.
 */
export function useDrawOnView<T extends Element = HTMLDivElement>(
  threshold = 0.35
): { ref: React.RefObject<T | null>; waiting: boolean } {
  const ref = useRef<T>(null);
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
      { threshold }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [threshold]);
  return { ref, waiting };
}
