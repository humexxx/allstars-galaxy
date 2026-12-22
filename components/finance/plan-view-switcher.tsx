"use client";

import { useRef } from "react";
import { CalendarDays, LineChart, type LucideIcon, Table2 } from "lucide-react";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { PLAN_VIEWS, type PlanView } from "@/lib/finance/plan-view";

const PLAN_VIEW_LABEL: Record<PlanView, string> = {
  chart: "Graph",
  table: "Table",
  calendar: "Calendar",
};
const PLAN_VIEW_ICON: Record<PlanView, LucideIcon> = {
  chart: LineChart,
  table: Table2,
  calendar: CalendarDays,
};

// Segmented control for the view switcher — clear on every device. On touch a
// horizontal swipe offers the carousel-style alternative.
export function ViewSwitcher({
  value,
  onChange,
}: {
  value: PlanView;
  onChange: (next: PlanView) => void;
}): React.ReactElement {
  return (
    <ToggleGroup
      type="single"
      size="sm"
      value={value}
      onValueChange={(v) => v && onChange(v as PlanView)}
      aria-label="Plan view"
    >
      {PLAN_VIEWS.map((v) => {
        const Icon = PLAN_VIEW_ICON[v];
        return (
          <ToggleGroupItem key={v} value={v} aria-label={PLAN_VIEW_LABEL[v]} className="max-sm:px-2.5">
            <Icon />
            {/* Icon-only on phones: this shares a row with the Portfolio
                switch and four horizon presets, and the labels pushed that
                cluster onto three lines. The icons are distinct and the
                aria-label carries the name. */}
            <span className="hidden sm:inline">{PLAN_VIEW_LABEL[v]}</span>
          </ToggleGroupItem>
        );
      })}
    </ToggleGroup>
  );
}

// True when `target` sits inside a horizontally-scrollable element (up to
// `boundary`). Used so a swipe that begins on the projection table — which
// scrolls sideways on mobile — pans the table instead of changing the view.
function isInHorizontalScroller(
  target: HTMLElement | null,
  boundary: HTMLElement
): boolean {
  let node: HTMLElement | null = target;
  while (node && node !== boundary) {
    const overflowX = getComputedStyle(node).overflowX;
    if (
      (overflowX === "auto" || overflowX === "scroll") &&
      node.scrollWidth > node.clientWidth + 1
    ) {
      return true;
    }
    node = node.parentElement;
  }
  return false;
}

// Touch swipe → previous/next view. Requires a deliberate horizontal gesture
// (≥60px, clearly more horizontal than vertical) and ignores swipes that begin
// inside a sideways-scrolling region. No wrap-around at the ends.
export function useSwitcherSwipe(
  view: PlanView,
  goView: (next: PlanView) => void
): { onTouchStart: (e: React.TouchEvent) => void; onTouchEnd: (e: React.TouchEvent) => void } {
  const startX = useRef<number | null>(null);
  const startY = useRef<number | null>(null);
  const ignore = useRef(false);

  const onTouchStart = (e: React.TouchEvent): void => {
    const t = e.touches[0];
    startX.current = t.clientX;
    startY.current = t.clientY;
    const target = e.target as HTMLElement;
    // A finger dragged across the chart is reading its values, not changing view.
    ignore.current =
      isInHorizontalScroller(target, e.currentTarget as HTMLElement) || target.closest('[data-slot="chart"]') !== null;
  };

  const onTouchEnd = (e: React.TouchEvent): void => {
    const sx = startX.current;
    const sy = startY.current;
    startX.current = null;
    startY.current = null;
    if (sx === null || sy === null || ignore.current) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - sx;
    const dy = t.clientY - sy;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    const idx = PLAN_VIEWS.indexOf(view);
    const nextIdx = dx < 0 ? idx + 1 : idx - 1;
    if (nextIdx < 0 || nextIdx >= PLAN_VIEWS.length) return;
    goView(PLAN_VIEWS[nextIdx]);
  };

  return { onTouchStart, onTouchEnd };
}
