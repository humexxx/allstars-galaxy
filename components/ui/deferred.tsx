"use client";

import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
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
 *
 * Not `next/dynamic`: React holds a suspended component's first appearance
 * back about 300ms, even when its code is already here.
 */
export function deferred<P extends object>(
  load: () => Promise<ComponentType<P>>
): ComponentType<P> {
  let ready: ComponentType<P> | null = null;

  return function Deferred(props: P): React.ReactElement | null {
    const [Loaded, setLoaded] = useState<ComponentType<P> | null>(() => ready);

    useEffect(() => {
      if (Loaded) return;
      let live = true;
      void load().then(
        (component) => {
          ready = component;
          if (live) setLoaded(() => component);
        },
        () => {
          if (live) setLoaded(() => LoadFailed as ComponentType<P>);
        }
      );
      return () => {
        live = false;
      };
    }, [Loaded]);

    return Loaded ? <Loaded {...props} /> : null;
  };
}

/** Fetches deferred code once the page is idle, so its first use does not wait. */
export function useWarm(load: () => Promise<unknown>, enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    const timer = window.setTimeout(() => void load().catch(() => undefined), 2000);
    return () => window.clearTimeout(timer);
  }, [load, enabled]);
}

/**
 * When a `deferred()` dialog is in the page: from the moment its code is here
 * (fetched once idle, or on the first sign of use through `warm`), or from its
 * first open, whichever comes first — then always, so its close animation
 * plays.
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

type PreloadHandlers = {
  onPointerEnter: () => void;
  onPointerDown: () => void;
  onFocus: () => void;
};

/** Handlers for the button that opens a deferred dialog: its code is on the way before the click. */
export function preloadOn(load: () => Promise<unknown>): PreloadHandlers {
  const preload = (): void => void load().catch(() => undefined);
  return { onPointerEnter: preload, onPointerDown: preload, onFocus: preload };
}

type ReturnFocus = {
  /** Called with the element that is opening the dialog. */
  rememberOpener: (element: HTMLElement | null) => void;
  onCloseAutoFocus: (event: Event) => void;
};

/**
 * Focus back to what opened a dialog that has no `DialogTrigger`. Radix
 * cancels the browser's own return and focuses its trigger, and without one
 * a keyboard user was left at the top of the page.
 */
export function useReturnFocus(): ReturnFocus {
  const opener = useRef<HTMLElement | null>(null);
  return {
    rememberOpener: (element) => {
      opener.current = element;
    },
    onCloseAutoFocus: (event) => {
      event.preventDefault();
      opener.current?.focus();
    },
  };
}
