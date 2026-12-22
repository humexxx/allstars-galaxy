"use client";

import { useEffect } from "react";
import { useTheme } from "next-themes";

import { THEME_COLORS } from "./theme-colors";

/**
 * Keeps `<meta name="theme-color">` on the in-app theme. The viewport's tags
 * follow the OS colour scheme, which is right only until the user picks the
 * other theme from the toggle: a dark page under a white status bar. Every tag
 * gets the chosen colour, whichever media query it was written for.
 */
export function ThemeColor(): null {
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    if (resolvedTheme !== "light" && resolvedTheme !== "dark") return;
    const color = THEME_COLORS[resolvedTheme];
    const tags = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
    if (tags.length === 0) {
      const tag = document.createElement("meta");
      tag.name = "theme-color";
      tag.content = color;
      document.head.appendChild(tag);
      return;
    }
    tags.forEach((tag) => {
      tag.content = color;
    });
  }, [resolvedTheme]);

  return null;
}
