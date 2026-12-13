/**
 * Whether next/image may resize a trip photo. The optimiser only fetches from
 * the hosts listed under `images.remotePatterns` in next.config.ts, and it
 * answers 400 for any other, so a pasted link from an unlisted host has to be
 * served as it is. Keep the two lists in step.
 */
const SUPABASE_HOST = ((): string | null => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").hostname;
  } catch {
    return null;
  }
})();

export function isOptimizablePhoto(src: string): boolean {
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  const host = url.hostname;
  if (host === "images.unsplash.com") return true;
  if (SUPABASE_HOST) return host === SUPABASE_HOST;
  return host.endsWith(".supabase.co");
}
