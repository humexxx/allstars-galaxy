"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSidebar } from "@/components/ui/sidebar";
import {
  type Announcements,
  closestCorners,
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  horizontalListSortingStrategy,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import { BoardColumn } from "./board-column";
import { BoardTaskCard } from "./board-task-card";
import { BoardDayNav } from "./board-day-nav";
import { DayProgress } from "./day-progress";
import { useBoard } from "./use-board";
import {
  CreateColumnDialog,
  loadBoardForms,
  loadCreateColumnDialog,
  loadTaskDialog,
  TaskDialog,
} from "./lazy-dialogs";
import { Columns3, Maximize2, Minimize2, Plus } from "lucide-react";
import { PageHeader } from "@/components/portal/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { BoardColumn as BoardColumnType, BoardTask, CarryOverTask } from "@/types";
import { ThumbBar } from "@/components/portal/thumb-bar";
import { deferred, preloadOn, useReturnFocus, useWarm } from "@/components/ui/deferred";

// Asked only on the first look at a day with leftovers; it opens itself.
const CarryOverDialog = deferred(() =>
  import("./carry-over-dialog").then((mod) => mod.CarryOverDialog)
);

type BoardViewProps = {
  initialColumns: BoardColumnType[];
  /** The tasks on `day`'s board. */
  initialTasks: BoardTask[];
  /** Open tasks from earlier days, offered to today. Empty on any other day. */
  carryOver: CarryOverTask[];
  /** The day this board is, `YYYY-MM-DD`. */
  day: string;
  /** The reader's IANA zone (`tz` cookie): due dates are days in it. */
  timeZone?: string;
  /** Today in that zone, `YYYY-MM-DD` — from the server so both renders agree. */
  today: string;
};

export function BoardView({
  initialColumns,
  initialTasks,
  carryOver,
  day,
  timeZone,
  today,
}: BoardViewProps): React.ReactElement {
  const {
    columns,
    tasks,
    taskIndex,
    isSyncing,
    moveTask,
    toggleDone,
    createTask,
    updateTask,
    deleteTask,
    moveToToday,
    createColumn,
    renameColumn,
    setDoneColumn,
    deleteColumn,
  } = useBoard(initialColumns, initialTasks);
  const [activeTask, setActiveTask] = useState<BoardTask | null>(null);
  // One create form for the header and every column. Null until it is first
  // asked for; kept after that, so closing it still animates.
  const [taskForm, setTaskForm] = useState<{ open: boolean; columnId?: string } | null>(null);
  const taskFocus = useReturnFocus();
  const [columnForm, setColumnForm] = useState<{ open: boolean } | null>(null);
  const columnFocus = useReturnFocus();
  useWarm(loadBoardForms);
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const { setOpen: setSidebarOpen, open: isSidebarOpen } = useSidebar();
  // Put the sidebar back the way the user had it. Set while expanded only.
  const restoreSidebar = useRef<(() => void) | null>(null);

  // In the toggle, not an effect on `isExpanded`: the effect also ran on mount
  // (rewriting the sidebar cookie) and never on the way out.
  const toggleExpanded = (): void => {
    if (isExpanded) {
      restoreSidebar.current?.();
      restoreSidebar.current = null;
    } else {
      const wasOpen = isSidebarOpen;
      restoreSidebar.current = () => setSidebarOpen(wasOpen);
      setSidebarOpen(false);
    }
    setIsExpanded(!isExpanded);
  };

  // Leaving the page while expanded must not strand the sidebar collapsed.
  useEffect(() => () => restoreSidebar.current?.(), []);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 8 },
    }),
    // Space picks a card up, the arrows move it, Space drops it.
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const doneCount = useMemo(() => {
    const doneIds = new Set(columns.filter((c) => c.isDone).map((c) => c.id));
    return tasks.filter((t) => doneIds.has(t.columnId)).length;
  }, [columns, tasks]);

  const handleDragStart = (event: DragStartEvent): void => {
    const task = taskIndex.byId.get(event.active.id as string);
    if (task) setActiveTask(task);
  };

  const handleDragEnd = (event: DragEndEvent): void => {
    setActiveTask(null);

    const { active, over } = event;
    if (!over) return;

    const taskId = active.id as string;
    const task = taskIndex.byId.get(taskId);
    if (!task) return;

    // A drop lands either on a column's empty space or on another task. Only
    // the first was handled, so reordering inside a column was impossible and
    // every move across columns went to position 0 regardless of where it was
    // released — the service has always taken an index, nothing ever sent one.
    const overId = over.id as string;
    const overTask = taskIndex.byId.get(overId);
    const destinationColumnId = overTask ? overTask.columnId : overId;
    if (!columns.some((c) => c.id === destinationColumnId)) return;

    const sourceColumnId = task.columnId;
    const sameColumn = sourceColumnId === destinationColumnId;
    // The index is taken against the destination column AS IT STANDS, with the
    // dragged card still in it — that is the convention `reorderTask` uses.
    // Measuring against the list with the card removed made every downward
    // move land one slot short, and made the shortest one (onto the next card)
    // compare equal to where it already was and get dropped by the guard.
    const column = taskIndex.byColumnId[destinationColumnId] ?? [];
    const at = overTask ? column.findIndex((t) => t.id === overTask.id) : -1;
    // Released on the column itself rather than on a card: the end of the list.
    const end = sameColumn ? Math.max(0, column.length - 1) : column.length;
    const newOrder = at === -1 ? end : at;

    moveTask(task, destinationColumnId, newOrder);
  };

  const handleMoveToColumn = (taskId: string, columnId: string): void => {
    const task = tasks.find((t) => t.id === taskId);
    if (task) moveTask(task, columnId, (taskIndex.byColumnId[columnId] ?? []).length);
  };

  const openTaskForm = (opener: HTMLElement, columnId?: string): void => {
    taskFocus.rememberOpener(opener);
    setTaskForm({ open: true, columnId });
  };

  // What a screen reader hears while a card is moved. dnd-kit's defaults read
  // the raw ids: "Draggable item b42386db-… was dropped over droppable area
  // 88888888-…".
  const nameOf = (id: string | number | undefined): string => {
    if (id === undefined) return "nowhere";
    const task = taskIndex.byId.get(String(id));
    if (task) return `“${task.title}”`;
    const column = columns.find((c) => c.id === id);
    return column ? `the ${column.name} column` : "the board";
  };
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${nameOf(active.id)}.`,
    onDragOver: ({ active, over }) =>
      over ? `${nameOf(active.id)} is over ${nameOf(over.id)}.` : `${nameOf(active.id)} is no longer over a column.`,
    onDragEnd: ({ active, over }) =>
      over ? `Dropped ${nameOf(active.id)} on ${nameOf(over.id)}.` : `Dropped ${nameOf(active.id)}.`,
    onDragCancel: ({ active }) => `Moving ${nameOf(active.id)} was cancelled.`,
  };

  const nextColumnOrder = columns.length > 0 ? Math.max(...columns.map((c) => c.order)) + 1 : 0;
  const isDraggingTask = activeTask !== null;
  const isPast = day < today;
  const addColumnButton = (className?: string): React.ReactElement => (
    <Button
      variant="outline"
      className={className}
      aria-haspopup="dialog"
      aria-expanded={columnForm?.open === true}
      {...preloadOn(loadCreateColumnDialog)}
      onClick={(e) => {
        columnFocus.rememberOpener(e.currentTarget);
        setColumnForm({ open: true });
      }}
    >
      <Plus />
      Add column
    </Button>
  );

  return (
    <div
      // The escape trick: a full-width box pulled back by half the difference
      // centers wider than its parent's max-width allows; with the sidebar
      // closed, the board fills the screen. Sized in `cqw` of the board
      // layout's `@container/board` (the scroll pane's content box), not `vw`:
      // 100vw also counts a classic scrollbar, so the board stuck out of the
      // pane by half of one and scrolled sideways. Without that container,
      // `cqw` falls back to the viewport, the old behaviour. From `lg` only.
      className={cn(
        "flex min-h-0 flex-1 flex-col gap-6",
        isExpanded && "w-[100cqw] -ml-[calc(50cqw-50%)]"
      )}
    >
      <PageHeader
        className={cn(isExpanded && "px-4 sm:px-8 lg:px-12")}
        title="Task board"
        badge={
          isSyncing ? (
            <Badge variant="secondary" role="status">
              <Spinner aria-hidden="true" />
              Syncing
            </Badge>
          ) : null
        }
        actions={
          <>
            <Tooltip>
              <TooltipTrigger asChild>
                {/* Expanding collapses the sidebar, which only exists from
                    `lg` (below it the sidebar is a sheet): on a phone or a
                    tablet the button did nothing visible. */}
                <Button
                  variant="ghost"
                  size="icon"
                  className="hidden lg:inline-flex"
                  onClick={toggleExpanded}
                  aria-label={isExpanded ? "Collapse board" : "Expand board"}
                >
                  {isExpanded ? <Minimize2 /> : <Maximize2 />}
                </Button>
              </TooltipTrigger>
              <TooltipContent>{isExpanded ? "Collapse board" : "Expand board"}</TooltipContent>
            </Tooltip>
            {columns.length > 0 ? (
              <>
                <ThumbBar>
                  <Button
                    aria-haspopup="dialog"
                    aria-expanded={taskForm?.open === true && taskForm.columnId === undefined}
                    {...preloadOn(loadTaskDialog)}
                    onClick={(e) => openTaskForm(e.currentTarget)}
                  >
                    <Plus />
                    Add task
                  </Button>
                </ThumbBar>
                {addColumnButton("hidden md:inline-flex")}
              </>
            ) : null}
          </>
        }
      />

      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-x-6 gap-y-3",
          isExpanded && "px-4 sm:px-8 lg:px-12"
        )}
      >
        <BoardDayNav day={day} today={today} />
        {tasks.length > 0 ? <DayProgress done={doneCount} total={tasks.length} /> : null}
      </div>

      {day === today && carryOver.length > 0 ? (
        // Keyed on what is offered: the list can arrive after the first
        // render (the refresh that brings the reader's zone), and a dialog
        // mounted with nothing to ask would stay closed.
        <CarryOverDialog
          key={carryOver.map((t) => t.id).join()}
          tasks={carryOver}
          todayTitles={initialTasks.map((t) => t.title)}
        />
      ) : null}

      {columns.length === 0 ? (
        <EmptyState
          variant="card"
          icon={Columns3}
          title="No columns yet"
          description="Create your first column to start."
          action={addColumnButton()}
        />
      ) : (
        <DndContext
          // Without a fixed id dnd-kit numbers `aria-describedby` from a
          // module counter, and the server and the client land on different
          // numbers — a hydration mismatch on every load of this page.
          id="task-board"
          // Default rect-intersection resolves a drop to whichever droppable
          // overlaps most — and a column's rect contains every card in it, so
          // the column always won and a drop never named a card. Closest-corner
          // picks the nearest thing instead, which is how a card becomes a
          // drop target at all.
          collisionDetection={closestCorners}
          sensors={sensors}
          accessibility={{
            announcements,
            screenReaderInstructions: {
              draggable:
                "To move this task, press Space. Use the arrow keys to move it within or between columns, Space again to drop it, or Escape to cancel.",
            },
          }}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
        >
          <div
            className={cn(
              // `relative` is load-bearing: it makes the rail the containing
              // block for its absolutely-positioned descendants. Without it the
              // per-column `sr-only` labels resolve against SidebarInset (the
              // nearest positioned ancestor), escape this scroller's clip and
              // stretch the document to the rail's full scroll width — the whole
              // page scrolls sideways on phones. `min-w-0` does not fix it.
              "relative flex min-h-0 flex-1 gap-3 overflow-x-auto pb-2 max-sm:snap-x max-sm:snap-mandatory max-sm:scroll-px-4",
              // On a phone the rail runs to both edges of the screen.
              isExpanded ? "px-4 sm:px-8 lg:px-12" : "-mx-1 px-1 max-sm:-mx-4 max-sm:px-4"
            )}
          >
            <SortableContext items={columns.map((c) => c.id)} strategy={horizontalListSortingStrategy}>
              {columns.map((column) => (
                <BoardColumn
                  key={column.id}
                  column={column}
                  columns={columns}
                  tasks={taskIndex.byColumnId[column.id] ?? []}
                  onAddTask={(columnId, opener) => openTaskForm(opener, columnId)}
                  isAddingTask={taskForm?.open === true && taskForm.columnId === column.id}
                  onRenameColumn={renameColumn}
                  onDeleteColumn={deleteColumn}
                  onDeleteTask={deleteTask}
                  onUpdateTask={updateTask}
                  onToggleDone={toggleDone}
                  onSetDoneColumn={setDoneColumn}
                  onMoveToToday={isPast ? moveToToday : undefined}
                  onMoveToColumn={handleMoveToColumn}
                  isDimmed={isDraggingTask && activeTask?.columnId !== column.id}
                  day={day}
                  timeZone={timeZone}
                  today={today}
                />
              ))}
            </SortableContext>
            {/* Its own snap point: without one the rail springs back to the
                last column and leaves the button cut. */}
            {addColumnButton("self-start max-sm:snap-end md:hidden")}
          </div>

          <DragOverlay>
            {activeTask ? (
              <BoardTaskCard
                task={activeTask}
                isOverlay
                isDone={columns.find((c) => c.id === activeTask.columnId)?.isDone}
                timeZone={timeZone}
                today={today}
              />
            ) : null}
          </DragOverlay>
        </DndContext>
      )}

      {taskForm ? (
        <TaskDialog
          columns={columns}
          day={day}
          defaultColumnId={taskForm.columnId}
          open={taskForm.open}
          onOpenChange={(open) => setTaskForm((form) => ({ ...form, open }))}
          onCloseAutoFocus={taskFocus.onCloseAutoFocus}
          onSubmit={createTask}
        />
      ) : null}
      {columnForm ? (
        <CreateColumnDialog
          open={columnForm.open}
          onOpenChange={(open) => setColumnForm({ open })}
          onCloseAutoFocus={columnFocus.onCloseAutoFocus}
          onCreate={createColumn}
          nextOrder={nextColumnOrder}
        />
      ) : null}
    </div>
  );
}
