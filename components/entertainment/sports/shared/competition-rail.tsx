"use client";

import { Fragment, useEffect, useRef } from "react";
import { Check } from "lucide-react";

import { cn } from "@/lib/utils";

import { revealInRow } from "./scroll";
import { useScrollEdges } from "@/hooks/use-scroll-edges";

export type RailGroup<T extends string> = {
  /** Said before the group's chips when there is more than one group ("International"). */
  label?: string;
  items: ReadonlyArray<{ id: T; name: string }>;
};

/**
 * A sport's competitions as a row of chips under its name: every league or
 * event one tap away and all of them in sight. They used to live only in a
 * menu behind the title's chevron, which nobody finds without being told.
 * The row slides sideways where it outruns the page, opening on the one on
 * screen.
 */
export function CompetitionRail<T extends string>({
  label,
  groups,
  value,
  onPick,
}: {
  /** What the chips are, for a screen reader: "Competitions", "Leagues and events". */
  label: string;
  groups: ReadonlyArray<RailGroup<T>>;
  value: T;
  onPick: (id: T) => void;
}): React.ReactElement | null {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = row.current;
    if (el) revealInRow(el, el.querySelector('[aria-current="true"]'));
  }, [value]);
  useScrollEdges(row);

  const shown = groups.filter((group) => group.items.length > 0);
  if (shown.reduce((count, group) => count + group.items.length, 0) < 2) return null;

  return (
    <nav aria-label={label} data-competition-rail className="min-w-0 pb-3">
      {/* Padded inside its scroller and pulled back out, so a focus ring is not clipped. */}
      <div ref={row} className="no-scrollbar -m-1 flex items-center gap-1.5 overflow-x-auto p-1 data-overflow-end:mask-r-from-90% data-overflow-start:mask-l-from-90%">
        {shown.map((group, index) => (
          <Fragment key={group.label ?? index}>
            {index > 0 && <span aria-hidden className="mx-1 h-4 w-px shrink-0 bg-border" />}
            {group.items.map((item) => {
              const current = item.id === value;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={current ? "true" : undefined}
                  title={group.label ? `${group.label}: ${item.name}` : undefined}
                  onClick={() => !current && onPick(item.id)}
                  className={cn(
                    "inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-3 text-sm whitespace-nowrap ring-1 transition-colors state-layer ring-inset focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden pointer-coarse:h-9",
                    current
                      ? "bg-primary-container font-medium text-primary-container-foreground ring-transparent"
                      : "text-muted-foreground ring-outline/60"
                  )}
                >
                  {current && <Check aria-hidden className="-ml-1 size-4" />}
                  {item.name}
                </button>
              );
            })}
          </Fragment>
        ))}
      </div>
    </nav>
  );
}
