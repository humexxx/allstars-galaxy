"use client";

import { useEffect, useRef, type ReactElement, type RefObject } from "react";

/** How much of a scene must show before its loops are worth running. */
const VISIBLE_SHARE = 0.35;

function usePauseOffscreen(): RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => el.toggleAttribute("data-offscreen", entry.intersectionRatio < VISIBLE_SHARE),
      { threshold: VISIBLE_SHARE }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return ref;
}

/**
 * A page's own mascot, at the foot of the page. The portal shell looks for
 * this marker to make such a page a little taller than the window, so the
 * scene only peeks in under the fold; a scene drawn anywhere else (a preview
 * in Settings) does not carry it. Until a good share of it shows, it is
 * marked so its loops pause: the sliver that peeks would otherwise keep every
 * loop running on a page nobody scrolled.
 */
export function PageMascot({ children }: { children: ReactElement }): ReactElement {
  const ref = usePauseOffscreen();
  return (
    <div ref={ref} data-page-mascot data-mascot-stage className="mt-auto">
      {children}
    </div>
  );
}

/** A scene shown somewhere other than the foot of a page, paused while out of sight. */
export function MascotStage({ children }: { children: ReactElement }): ReactElement {
  const ref = usePauseOffscreen();
  return (
    <div ref={ref} data-mascot-stage>
      {children}
    </div>
  );
}
