import { cn } from "@/lib/utils";

/**
 * A Google Maps embed of one place, inverted in dark mode so it sits in the
 * page instead of glaring out of it. `query` is what Maps searches for: a
 * Plus Code or "lat,lng". It fills its box; the caller gives it a size.
 */
export function PlaceMap({ query, label, className }: { query: string; label: string; className?: string }): React.ReactElement {
  return (
    <div className={cn("relative overflow-hidden rounded-xl bg-muted ring-1 ring-border", className)}>
      <iframe
        title={`Map of ${label}`}
        src={`https://www.google.com/maps?q=${encodeURIComponent(query)}&z=16&output=embed`}
        className="absolute inset-0 size-full border-0 grayscale-25 dark:brightness-90 dark:contrast-90 dark:hue-rotate-180 dark:invert"
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
      />
    </div>
  );
}
