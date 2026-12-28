import { describe, expect, it } from "vitest";

import { canResize, storyImageLoader } from "./story-image";

const PHOTO = "https://a.espncdn.com/photo/2026/1228/r1764995_1296x729_16-9.jpg";
const STILL = "https://espnmedia-cdn.akamaized.net/espn/media/common/wsc/2026/1228/a/a.jpg";
const RESIZED = "https://a.espncdn.com/combiner/i?img=/photo/x.jpg&w=96&h=54";

describe("storyImageLoader", () => {
  it("asks ESPN's resizer for a 16:9 picture at the drawn width", () => {
    expect(storyImageLoader({ src: PHOTO, width: 384 })).toBe(
      "https://a.espncdn.com/combiner/i?img=/photo/2026/1228/r1764995_1296x729_16-9.jpg&w=384&h=216&scale=crop"
    );
  });

  it("names a clip's still by its full URL, the only form the resizer takes for that host", () => {
    expect(storyImageLoader({ src: STILL, width: 168 })).toBe(
      `https://a.espncdn.com/combiner/i?img=${encodeURIComponent(STILL)}&w=168&h=95&scale=crop`
    );
  });

  it("never asks for more than the original", () => {
    // next/image always offers 3840, which the resizer refuses.
    expect(storyImageLoader({ src: PHOTO, width: 3840 })).toContain("&w=1296&h=729&");
    expect(storyImageLoader({ src: STILL, width: 3840 })).toContain("&w=1296&h=729&");
    const small = "https://a.espncdn.com/photo/2026/1222/r1763363_600x400_3-2.jpg";
    expect(storyImageLoader({ src: small, width: 1200 })).toContain("&w=600&h=338&");
    const bare = "https://a.espncdn.com/photo/2015/0802/mlb_baseball_b1_600x400.jpg";
    expect(storyImageLoader({ src: bare, width: 1200 })).toContain("&w=600&h=338&");
  });

  it("replaces the width a Sanity URL already carries", () => {
    expect(
      storyImageLoader({ src: "https://cdn.sanity.io/images/p/d/a-1920x1080.png?w=768&auto=format", width: 256 })
    ).toBe("https://cdn.sanity.io/images/p/d/a-1920x1080.png?w=256&auto=format");
  });

  it("leaves every other URL as it came", () => {
    for (const src of ["https://cdn.example/a.jpg", RESIZED, "not a url"]) {
      expect(canResize(src)).toBe(false);
      expect(storyImageLoader({ src, width: 384 })).toBe(src);
    }
  });
});
