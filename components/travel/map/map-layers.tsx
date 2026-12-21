import { memo } from "react";

import type { AreaState } from "@/lib/travel/map";
import type { MapShape } from "@/lib/travel/map-geometry";
import { cn } from "@/lib/utils";

import { areaCount, fillTransition, STATE_FILL, STATE_LABEL } from "./map-style";

export type AreaKind = "country" | "region";

/** What the map knows of a shape: its state, and how many trips touch it. */
export type AreaInfo = {
  state: NonNullable<AreaState>;
  trips: number;
  visits?: number;
  /** A proposal waiting to be applied would put this area on the map, or take it off. */
  pending?: "add" | "remove";
};

const PENDING_FILL = { add: "fill-success assistant-area-proposed", remove: "fill-destructive assistant-area-proposed" } as const;

const areaLabel = (name: string, area: AreaInfo): string =>
  area.pending === "add" && area.trips === 0 && !area.visits
    ? `${name}: proposed`
    : `${name}: ${STATE_LABEL[area.state].toLowerCase()}, ${areaCount(area.trips, area.visits)}${area.pending ? `, ${area.pending === "add" ? "more proposed" : "removal proposed"}` : ""}`;

type LayerHandlers = {
  /** The pointer rests on, or moves over, a shape. */
  onRest: (kind: AreaKind, id: string, event: React.PointerEvent) => void;
  /** A shape took the keyboard's focus, or lost it (null). */
  onFocusShape: (kind: AreaKind, shape: MapShape | null) => void;
  onOpen: (country: string) => void;
};

/**
 * Every country of the world. Memoised, and handed nothing that moves with the
 * pointer: a tooltip following the mouse must not redraw 240 paths a frame.
 */
export const CountryLayer = memo(function CountryLayer({
  shapes,
  areas,
  focus,
  split,
  onRest,
  onFocusShape,
  onOpen,
}: LayerHandlers & {
  shapes: MapShape[];
  areas: Readonly<Record<string, AreaInfo>>;
  /** The country opened, if one is. */
  focus: string | null;
  /** The opened country's regions are drawn: it gives way to them. */
  split: boolean;
}): React.ReactElement {
  return (
    <>
      {shapes.map((shape) => {
        const area = areas[shape.id];
        return (
          <path
            key={shape.id}
            d={shape.d}
            vectorEffect="non-scaling-stroke"
            data-country={shape.id}
            data-state={area?.pending === "add" && area.trips === 0 && !area.visits ? undefined : area?.state}
            data-pending={area?.pending}
            {...(area && {
              tabIndex: 0,
              role: "button",
              "aria-label": areaLabel(shape.name, area),
              onFocus: () => onFocusShape("country", shape),
              onBlur: () => onFocusShape("country", null),
              onKeyDown: (event: React.KeyboardEvent) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                onOpen(shape.id);
              },
            })}
            className={cn(
              "cursor-pointer stroke-card outline-none transition-[fill,opacity] ease-emphasized focus-visible:stroke-ring motion-reduce:transition-none",
              area?.pending ? PENDING_FILL[area.pending] : area ? STATE_FILL[area.state] : "fill-muted-foreground/25",
              // Its regions are drawn over it; the rest of the world steps back.
              shape.id === focus && split
                ? "opacity-0"
                : focus && shape.id !== focus
                  ? "opacity-30 hover:opacity-50"
                  : "hover:opacity-80"
            )}
            style={fillTransition(area?.state, shape.centre[0])}
            onPointerMove={(event) => onRest("country", shape.id, event)}
            onClick={() => onOpen(shape.id)}
          />
        );
      })}
    </>
  );
});

/** The regions land once the zoom into their country has mostly settled. */
const REGIONS_AT = { "--chart-at": "200ms" } as React.CSSProperties;

/** The opened country's states or provinces, faded in over it. */
export const RegionLayer = memo(function RegionLayer({
  shapes,
  areas,
  onRest,
  onFocusShape,
}: Pick<LayerHandlers, "onRest" | "onFocusShape"> & {
  shapes: MapShape[];
  areas: Readonly<Record<string, AreaInfo>>;
}): React.ReactElement {
  return (
    <g className="chart-fade" style={REGIONS_AT}>
      {shapes.map((shape) => {
        const area = areas[shape.id];
        return (
          <path
            key={shape.id}
            d={shape.d}
            vectorEffect="non-scaling-stroke"
            data-region={shape.id}
            data-state={area?.pending === "add" && area.trips === 0 && !area.visits ? undefined : area?.state}
            data-pending={area?.pending}
            {...(area && {
              tabIndex: 0,
              role: "img",
              "aria-label": areaLabel(shape.name, area),
              onFocus: () => onFocusShape("region", shape),
              onBlur: () => onFocusShape("region", null),
            })}
            className={cn(
              "stroke-card outline-none hover:opacity-80 focus-visible:stroke-ring",
              area?.pending ? PENDING_FILL[area.pending] : area ? STATE_FILL[area.state] : "fill-muted-foreground/35"
            )}
            onPointerMove={(event) => onRest("region", shape.id, event)}
          />
        );
      })}
    </g>
  );
});
