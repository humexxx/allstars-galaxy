"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { isNavLeafActive, type NavSection } from "@/components/portal/nav-config";
import { cn } from "@/lib/utils";

/**
 * The pages of the area the reader is in, as a row of plain words at the head
 * of the page — the one they are on in blue, the others muted. The sidebar says
 * where everything is; this says what sits beside what you are looking at,
 * one tap away. Nothing on a page that belongs to no area (the dashboard,
 * settings).
 */
export function AreaTabs({ sections, className }: { sections: NavSection[]; className?: string }): React.ReactElement | null {
  const pathname = usePathname();
  const area = sections.find(
    (section) => section.label && !section.disabled && section.items.some((item) => isNavLeafActive(pathname, item.url))
  );
  if (!area) return null;

  return (
    // `lg:-ml-1`: the first word, not its pill, meets the page's 48px gutter.
    <nav aria-label={area.label} className={cn("flex min-w-0 items-center gap-1 overflow-x-auto lg:-ml-1", className)}>
      {area.items.map((item) => {
        const active = isNavLeafActive(pathname, item.url);
        if (item.disabled) {
          return (
            <span key={item.url} className="shrink-0 px-2.5 py-1.5 text-sm text-muted-foreground/60">
              {item.title}
            </span>
          );
        }
        return (
          <Link
            key={item.url}
            href={item.url}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative shrink-0 rounded-full px-3 py-1.5 text-sm outline-none transition-colors state-layer focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:after:absolute pointer-coarse:after:-inset-y-2 pointer-coarse:after:inset-x-0",
              active ? "font-medium text-primary" : "text-muted-foreground hover:text-foreground"
            )}
          >
            {item.title}
          </Link>
        );
      })}
    </nav>
  );
}
