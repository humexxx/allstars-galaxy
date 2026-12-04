"use client";

import { useTheme } from "next-themes";
import { Toaster as Sonner, type ToasterProps } from "sonner";

/**
 * Sonner does not read the `.dark` class on its own: without the theme prop
 * it renders light toasts on the dark surface. Following `next-themes` here
 * keeps every toast in the app on the active palette.
 */
export function Toaster(props: ToasterProps) {
  const { resolvedTheme } = useTheme();

  return (
    <Sonner
      theme={(resolvedTheme as ToasterProps["theme"]) ?? "system"}
      className="toaster group"
      // At the top: the assistant's chat and its review bar own the bottom edge,
      // and a toast there covered the Apply it was reporting on. To the right,
      // where a notification is looked for; a phone is one toast wide anyway.
      position="top-right"
      richColors
      closeButton
      // Sonner's own 24px / 16px margins, kept clear of the status bar and,
      // with the phone on its side, of the notch.
      offset={{
        // Under the header, not on it: at Sonner's 24px a toast in this corner
        // sat on the account menu and the theme switch for as long as it showed.
        top: "max(64px, env(safe-area-inset-top))",
        left: "max(24px, env(safe-area-inset-left))",
        right: "max(24px, env(safe-area-inset-right))",
      }}
      mobileOffset={{
        top: "max(16px, env(safe-area-inset-top))",
        left: "max(16px, env(safe-area-inset-left))",
        right: "max(16px, env(safe-area-inset-right))",
      }}
      toastOptions={{
        classNames: {
          toast: "font-sans rounded-2xl! shadow-lg!",
          description: "text-muted-foreground",
        },
      }}
      {...props}
    />
  );
}
