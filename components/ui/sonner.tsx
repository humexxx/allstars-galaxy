"use client";

import type { CSSProperties } from "react";
import { Toaster as Sonner, type ToasterProps } from "sonner";

import { useIsMobile } from "@/hooks/use-mobile";

/**
 * A snackbar: the other theme's surface, one line and its action, in the
 * bottom corner on a desktop. Its colours are the `--inverse` tokens, which
 * already turn with the theme, so sonner is not told which one is on.
 */
const SURFACE = {
  "--normal-bg": "var(--inverse)",
  "--normal-text": "var(--inverse-foreground)",
  "--normal-border": "transparent",
  "--normal-bg-hover": "var(--inverse)",
  "--normal-border-hover": "transparent",
} as CSSProperties;

export function Toaster(props: ToasterProps): React.ReactElement {
  const onPhone = useIsMobile();

  return (
    <Sonner
      className="toaster group"
      style={SURFACE}
      // On a phone the bottom edge is taken three times over (the navigation
      // bar, the page's floating action, a sheet's own buttons) and a toast
      // there covered the button it was reporting on: it stays at the top.
      position={onPhone ? "top-center" : "bottom-left"}
      closeButton
      offset={{
        bottom: "max(24px, env(safe-area-inset-bottom))",
        left: "max(24px, env(safe-area-inset-left))",
      }}
      mobileOffset={{
        top: "max(16px, env(safe-area-inset-top))",
        left: "max(16px, env(safe-area-inset-left))",
        right: "max(16px, env(safe-area-inset-right))",
      }}
      toastOptions={{
        classNames: {
          toast: "font-sans rounded-lg! shadow-lg!",
          title: "font-normal!",
          description: "text-inverse-foreground/75!",
          actionButton: "rounded-full! bg-transparent! font-medium! text-inverse-primary! focus-visible:outline-2! focus-visible:outline-inverse-primary!",
          closeButton: "border-transparent! bg-inverse! text-inverse-foreground! focus-visible:outline-2! focus-visible:outline-inverse-primary!",
        },
      }}
      {...props}
    />
  );
}
