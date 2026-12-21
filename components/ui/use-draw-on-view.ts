"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Whether a drawing is still below the fold, waiting to arrive. It reads as
 * not waiting until the observer says otherwise (the server render, a test
 * without IntersectionObserver, a drawing already on screen), and once the
 * drawing has been seen it never waits again: a chart plays its arrival once.
 *
 * The element is watched wherever the ref lands, and again if it moves: a
 * chart drawn only once its data arrives mounts its container after the hook,
 * and an observer fixed to the first render would never see it.
 */
export function useDrawOnView<T extends Element = HTMLDivElement>(
  threshold = 0.35
): { ref: React.RefObject<T | null>; waiting: boolean } {
  const ref = useRef<T>(null);
  const [waiting, setWaiting] = useState(false);
  const watched = useRef<Element | null>(null);
  const observer = useRef<IntersectionObserver | null>(null);
  const seen = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (el === watched.current || seen.current) return;
    observer.current?.disconnect();
    watched.current = el;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const next = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return setWaiting(true);
        seen.current = true;
        setWaiting(false);
        next.disconnect();
      },
      { threshold }
    );
    next.observe(el);
    observer.current = next;
  });

  useEffect(() => () => observer.current?.disconnect(), []);

  return { ref, waiting };
}
