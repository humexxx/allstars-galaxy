"use client";

import Link from "next/link";
import {
  CalendarDays,
  CirclePlay,
  Flag,
  ListOrdered,
  Newspaper,
  Shirt,
  Timer,
  Trophy,
  Users,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";

const ICONS = {
  matches: CalendarDays,
  table: ListOrdered,
  bracket: Trophy,
  teams: Users,
  news: Newspaper,
  videos: CirclePlay,
  squad: Shirt,
  events: CalendarDays,
  ranking: ListOrdered,
  overview: Flag,
  sessions: Timer,
} as const satisfies Record<string, LucideIcon>;

export type SectionIcon = keyof typeof ICONS;
export type Section = { id: string; label: string; href: string; icon: SectionIcon };

/**
 * A page's sections. On a wide screen they are a row of links under the
 * title; on a phone they are a bar fixed to the bottom, where a thumb
 * already is, so moving between them is never a sideways scroll. Each is a
 * link: the section lives in the address, and Back walks between them.
 */
export function SectionNav({ sections, current, label }: { sections: Section[]; current: string; label: string }): React.ReactElement {
  return (
    <>
      <nav aria-label={label} className="hidden border-b md:block">
        <ul className="flex gap-1">
          {sections.map((section) => {
            const Icon = ICONS[section.icon];
            const active = section.id === current;
            return (
              <li key={section.id}>
                <Link
                  href={section.href}
                  scroll={false}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "-mb-px flex items-center gap-2 border-b-2 border-transparent px-3 py-2 text-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
                    active && "border-primary font-medium text-foreground"
                  )}
                >
                  <Icon aria-hidden className="size-4" />
                  {section.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <nav
        aria-label={label}
        className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 pb-safe-0 backdrop-blur md:hidden"
      >
        <ul className="flex">
          {sections.map((section) => {
            const Icon = ICONS[section.icon];
            const active = section.id === current;
            return (
              <li key={section.id} className="min-w-0 flex-1">
                <Link
                  href={section.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex flex-col items-center gap-1 px-1 py-2 text-2xs text-muted-foreground outline-none focus-visible:bg-muted",
                    active && "font-medium text-primary"
                  )}
                >
                  <Icon aria-hidden className="size-5" />
                  <span className="max-w-full truncate">{section.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
