import { useRef } from "react";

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
