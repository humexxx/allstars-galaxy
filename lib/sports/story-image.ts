const ESPN_CDN = "https://a.espncdn.com";
const ESPN_MEDIA = "https://espnmedia-cdn.akamaized.net";
const SANITY_CDN = "https://cdn.sanity.io";

/** The widest original ESPN publishes; its resizer answers 400 well before next/image's 3840. */
const MAX_WIDTH = 1296;

function parse(src: string): URL | null {
  try {
    return new URL(src);
  } catch {
    return null;
  }
}

/** Whether the picture's own host cuts it to the size drawn, sparing the optimizer's quota. */
export function canResize(src: string): boolean {
  const url = parse(src);
  if (!url) return false;
  if (url.origin === ESPN_CDN) return url.pathname.startsWith("/photo/");
  return url.origin === ESPN_MEDIA || url.origin === SANITY_CDN;
}

/** ESPN enlarges past the original for a heavier file, so the size in the file name is the ceiling. */
function espnWidth(pathname: string, width: number): number {
  const original = /_(\d{2,4})x\d{2,4}(?=[_.])/.exec(pathname);
  return Math.min(width, original ? Number(original[1]) : MAX_WIDTH, MAX_WIDTH);
}

/**
 * A news or clip picture at the width it is drawn, cropped 16:9 like every box
 * it goes in: a `next/image` loader. An original is 100–200 KB and a rail card
 * needs about 15. A URL `canResize` refuses comes back untouched.
 */
export function storyImageLoader({ src, width }: { src: string; width: number }): string {
  const url = parse(src);
  if (!url || !canResize(src)) return src;
  if (url.origin === SANITY_CDN) {
    url.searchParams.set("w", String(width));
    url.searchParams.set("auto", "format");
    return url.href;
  }
  const w = espnWidth(url.pathname, width);
  // The resizer reads its own host by path and the media host only by full URL.
  const img = url.origin === ESPN_CDN ? url.pathname : encodeURIComponent(`${url.origin}${url.pathname}`);
  return `${ESPN_CDN}/combiner/i?img=${img}&w=${w}&h=${Math.round((w * 9) / 16)}&scale=crop`;
}
