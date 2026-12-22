"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";

/**
 * A page's main action, where a phone's thumb rests: in place from `md` up,
 * and on a phone floating over the dock's corner. There it is
 * portalled to the body because a container-query ancestor (the page header)
 * would otherwise become the containing block of anything `fixed`.
 *
 * Beside the assistant's button where a page has one, never over it.
 */
export function ThumbBar({
  children,
  className,
  phoneOnly = false,
}: {
  children: ReactNode;
  className?: string;
  /** Only the phone's copy: the caller keeps its own control in place from `md` up. */
  phoneOnly?: boolean;
}): React.ReactElement {
  const onPhone = useIsMobile();
  // The bar leaves the page's subtree, so a page made `inert` (the trip under
  // an assistant proposal) would leave its main action live. The marker stays
  // in place and says whether the page around it is locked.
  const place = useRef<HTMLSpanElement>(null);
  const [locked, setLocked] = useState(false);
  useLayoutEffect(() => {
    const read = (): void => setLocked(Boolean(place.current?.closest("[inert]")));
    read();
    const observer = new MutationObserver(read);
    observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["inert"] });
    return () => observer.disconnect();
  }, [onPhone]);

  // One copy, never two: in place on the server and from `md` up, and moved
  // to the thumb once the browser says it is a phone. Hidden in place on a
  // phone so the first paint does not show it at the top and then move it.
  if (!onPhone) {
    return phoneOnly ? (
      <></>
    ) : (
      <div data-thumb-place className="contents max-md:hidden">{children}</div>
    );
  }

  return (
    <>
      <span ref={place} hidden />
      {createPortal(
        <div
          inert={locked}
          data-thumb-bar
          className={cn(
            "pointer-events-none fixed right-4 bottom-safe-4 left-4 z-30 flex items-center justify-end gap-2 md:hidden print:hidden",
            "in-[body:has([data-slot=assistant-button]:not(.hidden))]:right-20",
            // Above the travel assistant's review bar, which takes the same edge.
            "max-md:in-[body:has([data-pending-review])]:bottom-safe-32",
            // By element, not `data-slot=button`: a dialog's trigger overwrites it.
            "*:pointer-events-auto [&>a]:h-14 [&>a]:rounded-xl [&>a]:px-5 [&>a]:shadow-lg [&>button]:h-14 [&>button]:rounded-xl [&>button]:px-5 [&>button]:shadow-lg",
            // The tonal blue, not the solid: it floats over the page all day.
            // By element here too: a page's tab list can sit in this bar.
            "[&>:is(a,button)[data-variant=default]]:bg-primary-container [&>:is(a,button)[data-variant=default]]:text-primary-container-foreground",
            // Floating over the page, an outline button's dark wash is see-through.
            "[&>[data-variant=outline]]:bg-background dark:[&>[data-variant=outline]]:bg-background",
            className,
          )}
        >
          {children}
        </div>,
        document.body,
      )}
    </>
  );
}
