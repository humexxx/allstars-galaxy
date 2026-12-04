import { memo } from "react";

import type { AreaState } from "@/lib/travel/map";
import type { MapShape } from "@/lib/travel/map-geometry";
import { cn } from "@/lib/utils";

import { areaCount, STATE_FILL, STATE_LABEL } from "./map-style";

export type AreaKind = "country" | "region";

/** What the map knows of a shape: its state, and how many trips touch it. */
export type AreaInfo = { state: NonNullable<AreaState>; trips: number; visits?: number };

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
            data-state={area?.state}
            {...(area && {
              tabIndex: 0,
              role: "button",
              "aria-label": `${shape.name}: ${STATE_LABEL[area.state].toLowerCase()}, ${areaCount(area.trips, area.visits)}`,
              onFocus: () => onFocusShape("country", shape),
              onBlur: () => onFocusShape("country", null),
              onKeyDown: (event: React.KeyboardEvent) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                onOpen(shape.id);
              },
            })}
            className={cn(
              "cursor-pointer stroke-card outline-none transition-opacity duration-500 focus-visible:stroke-ring motion-reduce:transition-none",
              area ? STATE_FILL[area.state] : "fill-muted-foreground/25",
              // Its regions are drawn over it; the rest of the world steps back.
              shape.id === focus && split
                ? "opacity-0"
                : focus && shape.id !== focus
                  ? "opacity-30 hover:opacity-50"
                  : "hover:opacity-80"
            )}
            onPointerMove={(event) => onRest("country", shape.id, event)}
            onClick={() => onOpen(shape.id)}
          />
        );
      })}
    </>
  );
});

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
    <>
      {shapes.map((shape) => {
        const area = areas[shape.id];
        return (
          <path
            key={shape.id}
            d={shape.d}
            vectorEffect="non-scaling-stroke"
            data-region={shape.id}
            data-state={area?.state}
            {...(area && {
              tabIndex: 0,
              role: "img",
              "aria-label": `${shape.name}: ${STATE_LABEL[area.state].toLowerCase()}, ${areaCount(area.trips, area.visits)}`,
              onFocus: () => onFocusShape("region", shape),
              onBlur: () => onFocusShape("region", null),
            })}
            className={cn(
              "animate-in stroke-card outline-none duration-700 fade-in-0 hover:opacity-80 focus-visible:stroke-ring motion-reduce:animate-none",
              area ? STATE_FILL[area.state] : "fill-muted-foreground/35"
            )}
            onPointerMove={(event) => onRest("region", shape.id, event)}
          />
        );
      })}
    </>
  );
});
