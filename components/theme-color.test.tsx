// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const theme = vi.hoisted(() => ({ resolvedTheme: undefined as string | undefined }));
vi.mock("next-themes", () => ({ useTheme: () => theme }));

import { ThemeColor } from "./theme-color";
import { THEME_COLORS } from "./theme-colors";

function metaTag(media: string, content: string): HTMLMetaElement {
  const tag = document.createElement("meta");
  tag.name = "theme-color";
  tag.media = media;
  tag.content = content;
  document.head.appendChild(tag);
  return tag;
}

afterEach(() => {
  document.head.innerHTML = "";
  theme.resolvedTheme = undefined;
});

describe("ThemeColor", () => {
  it("paints every theme-color tag with the theme picked in the app, not the OS's", () => {
    const light = metaTag("(prefers-color-scheme: light)", THEME_COLORS.light);
    const dark = metaTag("(prefers-color-scheme: dark)", THEME_COLORS.dark);
    theme.resolvedTheme = "dark";
    const { rerender } = render(<ThemeColor />);
    expect(light.content).toBe(THEME_COLORS.dark);
    expect(dark.content).toBe(THEME_COLORS.dark);

    theme.resolvedTheme = "light";
    rerender(<ThemeColor />);
    expect(light.content).toBe(THEME_COLORS.light);
    expect(dark.content).toBe(THEME_COLORS.light);
  });

  it("leaves the tags alone until the theme is known", () => {
    const light = metaTag("(prefers-color-scheme: light)", THEME_COLORS.light);
    render(<ThemeColor />);
    expect(light.content).toBe(THEME_COLORS.light);
  });

  it("writes a tag when there is none", () => {
    theme.resolvedTheme = "dark";
    render(<ThemeColor />);
    expect(document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.content).toBe(THEME_COLORS.dark);
  });
});
