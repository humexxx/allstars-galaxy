"use client";

import { useEffect, type RefObject } from "react";

/**
 * Marks a sideways scroller with `data-overflow-start` / `data-overflow-end`
 * while there is more of it past that edge, so the edge can fade
 * (`data-overflow-end:mask-r-from-90%`) instead of cutting a label square, which
 * reads as the end of the row. Written to the element, not to state: scrolling
 * re-renders nothing.
 */
export function useScrollEdges(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const mark = (): void => {
      const max = el.scrollWidth - el.clientWidth;
      el.toggleAttribute("data-overflow-start", el.scrollLeft > 1);
      el.toggleAttribute("data-overflow-end", el.scrollLeft < max - 1);
    };
    mark();
    el.addEventListener("scroll", mark, { passive: true });
    const observer = new ResizeObserver(mark);
    observer.observe(el);
    for (const child of el.children) observer.observe(child);
    return () => {
      el.removeEventListener("scroll", mark);
      observer.disconnect();
    };
  }, [ref]);
}
