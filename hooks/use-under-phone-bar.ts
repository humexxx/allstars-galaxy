"use client";

import { useEffect, useState, type RefObject } from "react";

/** The app's top bar (`h-14`), pinned on a phone while it carries a way back. */
const BAR_HEIGHT = 56;

/** Whether `ref` has scrolled up out of sight behind the phone's pinned top bar. */
export function useUnderPhoneBar(ref: RefObject<HTMLElement | null>): boolean {
  const [under, setUnder] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => setUnder(!entry.isIntersecting && entry.boundingClientRect.top < BAR_HEIGHT),
      { rootMargin: `-${BAR_HEIGHT}px 0px 0px 0px` }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return under;
}
