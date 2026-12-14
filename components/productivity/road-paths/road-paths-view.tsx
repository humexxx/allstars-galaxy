"use client";

import { useRef, useState } from "react";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import { toast } from "sonner";

import { reorderRoadPathsAction } from "@/app/actions/road-path";
import { cn } from "@/lib/utils";
import type { RoadPathWithCheckIns } from "@/types";

import { RoadPathCard } from "./road-path-card";

type RoadPathsViewProps = {
  roadPaths: RoadPathWithCheckIns[];
  /** Today in the reader's zone (`YYYY-MM-DD`). */
  today: string;
  /** The reader's IANA zone. */
  timeZone?: string;
};

/**
 * The grid of road paths, in the order the user dragged them into. A card
 * moves by its grip only: with the whole card as the handle, a finger that
 * meant to scroll the page dragged a card instead. The keyboard moves it from
 * the focused grip with space and the arrows. The new order shows at once and
 * is saved behind it.
 */
export function RoadPathsView({ roadPaths, today, timeZone }: RoadPathsViewProps) {
  // The order the server sent, until a drag says otherwise. A new list from
  // the server (after the save, a new path, a delete) replaces it.
  const serverKey = roadPaths.map((p) => p.id).join();
  const [local, setLocal] = useState<{ key: string; ids: string[] } | null>(null);
  const ids = local?.key === serverKey ? local.ids : roadPaths.map((p) => p.id);
  const byId = new Map(roadPaths.map((p) => [p.id, p]));
  // A drag ends on the card's link; the click that follows must not open it.
  const justDragged = useRef(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const saveOrder = (next: string[]): void => {
    setLocal({ key: serverKey, ids: next });
    void reorderRoadPathsAction({ ids: next }).then((result) => {
      if (!result.success) {
        toast.error("Could not save the new order");
        setLocal(null);
      }
    });
  };

  const onDragEnd = ({ active, over }: DragEndEvent): void => {
    justDragged.current = true;
    setTimeout(() => (justDragged.current = false), 0);
    if (!over || active.id === over.id) return;
    saveOrder(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))));
  };

  /** The card's menu moves it one place: the way to reorder without dragging. */
  const step = (index: number, by: -1 | 1): (() => void) | undefined =>
    index + by < 0 || index + by >= ids.length ? undefined : () => saveOrder(arrayMove(ids, index, index + by));

  return (
    // Columns by the room the grid has: from `lg` the sidebar takes 192px,
    // and viewport breakpoints made two narrow cards with their titles three
    // words to a line. The backdrop grid is the shell's, as on every page.
    <div className="@container relative flex-1">
      <DndContext id="road-paths" sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={ids} strategy={rectSortingStrategy}>
          <div
            className="relative grid grid-cols-1 gap-4 @xl:grid-cols-2 @4xl:grid-cols-3"
            onClickCapture={(e) => {
              if (!justDragged.current) return;
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            {ids.map((id, index) => {
              const path = byId.get(id);
              return path ? (
                <SortableCard key={id} id={id} title={path.title}>
                  {(handle) => (
                    <RoadPathCard
                      roadPath={path}
                      today={today}
                      timeZone={timeZone}
                      dragHandle={handle}
                      move={{ up: step(index, -1), down: step(index, 1) }}
                    />
                  )}
                </SortableCard>
              ) : null;
            })}
          </div>
        </SortableContext>
      </DndContext>
    </div>
  );
}

function SortableCard({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: (handle: React.ReactNode) => React.ReactNode;
}): React.ReactElement {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn("rounded-xl", isDragging && "relative z-10 opacity-90 shadow-lg")}
    >
      {children(
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label={`Move ${title}`}
          className="grid size-8 max-sm:size-9 shrink-0 cursor-grab touch-none place-items-center rounded-md text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 active:cursor-grabbing"
        >
          <GripVertical className="size-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
