"use client";

import type { ReactNode } from "react";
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

  // One copy, never two: in place on the server and from `md` up, and moved
  // to the thumb once the browser says it is a phone. Hidden in place on a
  // phone so the first paint does not show it at the top and then move it.
  if (!onPhone) {
    return phoneOnly ? (
      <></>
    ) : (
      <div className="contents max-md:hidden">{children}</div>
    );
  }

  return createPortal(
    <div
      data-thumb-bar
      className={cn(
        "pointer-events-none fixed right-4 bottom-safe-4 left-4 z-30 flex items-center justify-end gap-2 md:hidden print:hidden",
        "in-[body:has([data-slot=assistant-button]:not(.hidden))]:right-22",
        "*:pointer-events-auto [&>[data-slot=button]]:h-12 [&>[data-slot=button]]:px-5 [&>[data-slot=button]]:shadow-lg",
        className,
      )}
    >
      {children}
    </div>,
    document.body,
  );
}
