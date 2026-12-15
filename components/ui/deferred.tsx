"use client";

import dynamic from "next/dynamic";
import { useEffect, type ComponentType } from "react";
import { toast } from "sonner";

function LoadFailed(): null {
  useEffect(() => {
    toast.error("Couldn't load this form. Reload the page and try again.");
  }, []);
  return null;
}

/**
 * A dialog fetched when it is first rendered. A failed fetch says so and
 * leaves the page standing: thrown from here it would replace the whole page
 * with its error boundary, and stay thrown until a reload.
 */
export function deferred<P extends object>(
  load: () => Promise<ComponentType<P>>
): ComponentType<P> {
  return dynamic<P>(() => load().catch(() => LoadFailed as ComponentType<P>), { ssr: false });
}

/** Fetches deferred code once the page is idle, so its first use does not wait. */
export function useWarm(load: () => Promise<unknown>, enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    const timer = window.setTimeout(() => void load().catch(() => undefined), 2000);
    return () => window.clearTimeout(timer);
  }, [load, enabled]);
}
