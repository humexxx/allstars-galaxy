"use client";

import { useEffect, useRef, type ReactElement } from "react";

/**
 * A page's own mascot, at the foot of the page. The portal shell looks for
 * this marker to make such a page a little taller than the window, so the
 * scene only peeks in under the fold; a scene drawn anywhere else (a preview
 * in Settings) does not carry it. Scrolled out of sight, it is marked so its
 * loops pause.
 */
export function PageMascot({ children }: { children: ReactElement }): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => el.toggleAttribute("data-offscreen", !entry.isIntersecting));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} data-page-mascot className="mt-auto">
      {children}
    </div>
  );
}
