"use client";

import { useCallback, useState } from "react";

import { useWarm } from "@/components/ui/deferred";

/**
 * When a `deferred()` dialog is in the page: from the moment its code is here
 * (fetched once idle, or on the first sign of use through `warm`), or from its
 * first open, whichever comes first — then always, so its close animation
 * plays. Mounted closed ahead of the click because React holds a lazy
 * component's first appearance back about 300ms.
 */
export function useDeferredMount(
  load: () => Promise<unknown>,
  open: boolean
): { mounted: boolean; warm: () => Promise<void> } {
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);

  const warm = useCallback(
    (): Promise<void> =>
      load().then(
        () => setMounted(true),
        () => undefined
      ),
    [load]
  );
  useWarm(warm);

  return { mounted, warm };
}
