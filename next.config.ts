import type { NextConfig } from "next";

import { version } from "./package.json";

// Derive the Supabase storage hostname from the public URL so trip-photos and
// any other storage buckets render through `next/image` without needing a
// hard-coded project ref. Falls back to a wildcard *.supabase.co pattern so
// local dev/preview environments still work if the env var is unset at build.
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseHostname = (() => {
  if (!supabaseUrl) return undefined;
  try {
    return new URL(supabaseUrl).hostname;
  } catch {
    return undefined;
  }
})();

const nextConfig: NextConfig = {
  // The floating Next.js mark sat over the phone dock in development.
  devIndicators: false,
  env: {
    NEXT_PUBLIC_APP_VERSION: version,
  },
  images: {
    // A month: uploads and avatars change by URL, never in place, and every
    // re-optimisation spends quota. The default is four hours.
    minimumCacheTTL: 2678400,
    remotePatterns: [
      // Google OAuth profile photos.
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
      { protocol: "https", hostname: "*.googleusercontent.com" },
      // Supabase Storage (trip photos, future buckets). Prefer the exact
      // project hostname when available so we don't open the optimizer up
      // to arbitrary Supabase projects.
      ...(supabaseHostname
        ? ([{ protocol: "https", hostname: supabaseHostname }] as const)
        : ([{ protocol: "https", hostname: "*.supabase.co" }] as const)),
      // Unsplash CDN. Trip covers and photos accept any external URL, and
      // without the host listed here next/image refuses to render it — the
      // image is fine, the optimizer just will not touch an undeclared host.
      { protocol: "https", hostname: "images.unsplash.com" },
    ],
  },
  // The methods catalogue moved into Portfolio's Methods tab. Redirecting here
  // rather than from a page: the portal's streaming loading.tsx committed a
  // 200 before a page-level `permanentRedirect` could run, so bookmarks and
  // crawlers never saw the 308.
  async redirects() {
    return [
      {
        source: "/portal/investment-methods",
        destination: "/portal/finance/portfolio",
        permanent: true,
      },
      // Finance moved under its own area, like Productivity and Entertainment.
      ...["plans", "portfolio", "trading"].flatMap((page) => [
        { source: `/portal/${page}`, destination: `/portal/finance/${page}`, permanent: true },
        { source: `/portal/${page}/:path*`, destination: `/portal/finance/${page}/:path*`, permanent: true },
      ]),
    ];
  },
  experimental: {
    optimizePackageImports: [
      "lucide-react",
      "date-fns",
      "recharts",
      "radix-ui",
      "cmdk",
    ],
  },
};

export default nextConfig;
