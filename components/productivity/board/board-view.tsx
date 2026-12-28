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
import { preloadOn, useReturnFocus } from "../dialog-opener";
import {
  CreateColumnDialog,
  loadBoardForms,
  loadCreateColumnDialog,
  loadTaskDialog,
  TaskDialog,
} from "./lazy-dialogs";
import { Check, Columns3, Maximize2, Minimize2, Plus } from "lucide-react";
import { PageHeader } from "@/components/portal/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MORPH_MS } from "@/components/ui/chart-motion";
import { SWEEP_MS } from "@/components/finance/dashboard-motion";
import { EmptyState } from "@/components/ui/empty-state";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Mono, Text } from "@/components/ui/typography";
import { cn } from "@/lib/utils";
import {
  createBoardColumnAction,
  createBoardTaskAction,
  deleteBoardColumnAction,
  deleteBoardTaskAction,
  moveTaskToTodayAction,
  reorderBoardTaskAction,
  setDoneColumnAction,
  updateBoardColumnAction,
  updateBoardTaskAction,
} from "@/app/actions/board";
import type { BoardColumn as BoardColumnType, BoardTask, CarryOverTask } from "@/types";
import type { CreateBoardColumnData, CreateBoardTaskData } from "@/schemas/board";
import { runAction } from "@/lib/actions/run";
import { toast } from "sonner";
import { ThumbBar } from "@/components/portal/thumb-bar";
import { deferred, useWarm } from "@/components/ui/deferred";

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

function buildOptimisticTask(data: CreateBoardTaskData, tempId: string, order: number): BoardTask {
  return {
    id: tempId,
    userId: "",
    columnId: data.columnId,
    roadPathId: null,
    title: data.title,
    description: data.description ?? null,
    priority: data.priority ?? null,
    order,
    boardDate: data.boardDate,
    dueDate: data.dueDate ?? null,
    completedAt: null,
    carryOverDeclinedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

function buildOptimisticColumn(data: CreateBoardColumnData, tempId: string): BoardColumnType {
  return {
    id: tempId,
    userId: "",
    name: data.name,
    order: data.order,
    isDone: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

export function BoardView({
  initialColumns,
  initialTasks,
  carryOver,
  day,
  timeZone,
  today,
}: BoardViewProps): React.ReactElement {
  const [columns, setColumns] = useState<BoardColumnType[]>(initialColumns);
  const [tasks, setTasks] = useState<BoardTask[]>(initialTasks);
  const [activeTask, setActiveTask] = useState<BoardTask | null>(null);
  // One create form for the header and every column. Null until it is first
  // asked for; kept after that, so closing it still animates.
  const [taskForm, setTaskForm] = useState<{ open: boolean; columnId?: string } | null>(null);
  const taskFocus = useReturnFocus();
  const [columnForm, setColumnForm] = useState<{ open: boolean } | null>(null);
  const columnFocus = useReturnFocus();
  useWarm(loadBoardForms);
  const [pendingMutations, setPendingMutations] = useState<number>(0);
  const isSyncing = pendingMutations > 0;

  // The actions revalidate this page, so fresh server props arrive after every
  // mutation (and after edits made elsewhere, e.g. a road path's task). Adopt
  // them once nothing is in flight; mid-flight they would stomp the
  // optimistic state still waiting on its own response.
  const [serverData, setServerData] = useState({ initialColumns, initialTasks });
  if (
    pendingMutations === 0 &&
    (serverData.initialColumns !== initialColumns || serverData.initialTasks !== initialTasks)
  ) {
    setServerData({ initialColumns, initialTasks });
    setColumns(initialColumns);
    setTasks(initialTasks);
  }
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
  // Serialize reorder mutations: rapid drags get queued and applied in order
  // so the server never sees them out of sequence.
  const reorderQueue = useRef<Promise<void>>(Promise.resolve());

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 8 },
    }),
    // Space picks a card up, the arrows move it, Space drops it.
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const taskIndex = useMemo(() => {
    const byId = new Map<string, BoardTask>();
    const byColumnId: Record<string, BoardTask[]> = {};
    for (const task of tasks) {
      byId.set(task.id, task);
      if (!byColumnId[task.columnId]) {
        byColumnId[task.columnId] = [];
      }
      byColumnId[task.columnId].push(task);
    }
    // The server hands these back ordered; an optimistic move does not, and a
    // column that renders in insertion order shows the drop landing in the
    // wrong place until the next load.
    for (const list of Object.values(byColumnId)) {
      list.sort((a, b) => a.order - b.order);
    }
    return { byId, byColumnId };
  }, [tasks]);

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

  /**
   * Put a task at `newOrder` of a column — the index against that column as
   * it stands, the task still in it — at once on screen, then on the server.
   */
  const moveTask = (task: BoardTask, destinationColumnId: string, newOrder: number): void => {
    const taskId = task.id;
    const sourceColumnId = task.columnId;
    const sameColumn = sourceColumnId === destinationColumnId;
    const column = taskIndex.byColumnId[destinationColumnId] ?? [];

    if (sameColumn && task.order === newOrder) return;

    // Undo only this move. Restoring a whole-array snapshot taken here also
    // undid anything else that changed while the request was in flight.
    const sourceOrders = new Map(
      (taskIndex.byColumnId[sourceColumnId] ?? []).map((t) => [t.id, t.order])
    );
    const destinationOrders = new Map(column.map((t) => [t.id, t.order]));
    const rollback = (): void =>
      setTasks((prev) =>
        prev.map((t) => {
          if (t.id === taskId) return { ...t, columnId: sourceColumnId, order: task.order };
          const order = sourceOrders.get(t.id) ?? destinationOrders.get(t.id);
          return order === undefined ? t : { ...t, order };
        })
      );

    // Optimistic UI update — server call is enqueued below. BOTH columns are
    // renumbered: the service closes the gap the card leaves behind, and a
    // client that only renumbered the destination drifted out of step with it
    // until the next load.
    setTasks((prev) => {
      const moved = { ...task, columnId: destinationColumnId };
      const target = sameColumn ? column.filter((t) => t.id !== taskId) : [...column];
      target.splice(newOrder, 0, moved);
      const orders = new Map(target.map((t, i) => [t.id, i]));
      if (!sameColumn) {
        (taskIndex.byColumnId[sourceColumnId] ?? [])
          .filter((t) => t.id !== taskId)
          .forEach((t, i) => orders.set(t.id, i));
      }
      return prev.map((t) => {
        const order = orders.get(t.id);
        if (order === undefined) return t;
        return t.id === taskId ? { ...moved, order } : { ...t, order };
      });
    });

    setPendingMutations((n) => n + 1);
    reorderQueue.current = reorderQueue.current
      .catch(() => undefined)
      .then(async () => {
        const result = await runAction(
          reorderBoardTaskAction({ taskId, destinationColumnId, order: newOrder }),
          { failure: "Failed to move task" }
        );
        if (!result.ok) rollback();
        // A habit just checked in: its streak.
        else if (result.message) toast.success(result.message);
        setPendingMutations((n) => n - 1);
      });
  };

  /** The card's check: into Done's end, or back to the end of the first open column. */
  const handleToggleDone = (taskId: string): void => {
    const task = taskIndex.byId.get(taskId);
    if (!task) return;
    const wasDone = columns.find((c) => c.id === task.columnId)?.isDone === true;
    const destination = columns.find((c) => c.isDone !== wasDone);
    if (!destination) {
      toast.error(wasDone ? "No open column to move it back to" : "Choose a Done column first");
      return;
    }
    moveTask(task, destination.id, (taskIndex.byColumnId[destination.id] ?? []).length);
  };

  const openTaskForm = (opener: HTMLElement, columnId?: string): void => {
    taskFocus.rememberOpener(opener);
    setTaskForm({ open: true, columnId });
  };

  const handleCreateTask = async (data: CreateBoardTaskData): Promise<void> => {
    const tempId = `temp-${crypto.randomUUID()}`;
    const columnTasks = taskIndex.byColumnId[data.columnId] ?? [];
    const nextOrder = columnTasks.length > 0 ? Math.max(...columnTasks.map((t) => t.order)) + 1 : 0;
    const optimistic = buildOptimisticTask(data, tempId, nextOrder);

    setTasks((prev) => [...prev, optimistic]);

    try {
      setPendingMutations((n) => n + 1);
      const { data: created } = await runAction(createBoardTaskAction(data), {
        failure: "Failed to create task",
        throwOnFailure: true,
      });
      if (created) setTasks((prev) => prev.map((t) => (t.id === tempId ? created : t)));
    } catch (error) {
      setTasks((prev) => prev.filter((t) => t.id !== tempId));
      throw error;
    } finally {
      setPendingMutations((n) => n - 1);
    }
  };

  const handleCreateColumn = async (data: CreateBoardColumnData): Promise<void> => {
    const tempId = `temp-${crypto.randomUUID()}`;
    const optimistic = buildOptimisticColumn(data, tempId);

    setColumns((prev) => [...prev, optimistic]);

    try {
      setPendingMutations((n) => n + 1);
      const { data: created } = await runAction(createBoardColumnAction(data), {
        failure: "Failed to create column",
        throwOnFailure: true,
      });
      if (created) setColumns((prev) => prev.map((c) => (c.id === tempId ? created : c)));
    } catch (error) {
      setColumns((prev) => prev.filter((c) => c.id !== tempId));
      throw error;
    } finally {
      setPendingMutations((n) => n - 1);
    }
  };

  /** Resolves to the habit's check-in line when the edit finished one. */
  const handleUpdateTask = async (
    taskId: string,
    data: CreateBoardTaskData
  ): Promise<string | undefined> => {
    const current = taskIndex.byId.get(taskId);
    if (!current) return undefined;
    const moving = current.columnId !== data.columnId;
    const restore = (): void =>
      setTasks((prev) => prev.map((t) => (t.id === taskId ? current : t)));
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? {
              ...t,
              columnId: data.columnId,
              // A new column is a move to the end of it; the service does the
              // same and closes the gap left behind.
              order: moving ? (taskIndex.byColumnId[data.columnId] ?? []).length : t.order,
              title: data.title,
              description: data.description ?? null,
              priority: data.priority ?? null,
              dueDate: data.dueDate ?? null,
            }
          : t
      )
    );

    try {
      setPendingMutations((n) => n + 1);
      const result = await runAction(
        updateBoardTaskAction({
          id: taskId,
          columnId: data.columnId,
          title: data.title,
          description: data.description,
          priority: data.priority,
          dueDate: data.dueDate,
        }),
        { failure: "Failed to update task", throwOnFailure: true }
      );
      return result.message;
    } catch (error) {
      restore();
      throw error;
    } finally {
      setPendingMutations((n) => n - 1);
    }
  };

  const handleSetDoneColumn = async (columnId: string): Promise<void> => {
    const previous = columns;
    setColumns((prev) => prev.map((c) => ({ ...c, isDone: c.id === columnId })));
    setPendingMutations((n) => n + 1);
    const { ok } = await runAction(setDoneColumnAction(columnId), {
      failure: "Failed to change the Done column",
    });
    if (!ok) setColumns(previous);
    setPendingMutations((n) => n - 1);
  };

  const handleMoveToToday = async (taskId: string): Promise<void> => {
    const moved = taskIndex.byId.get(taskId);
    if (!moved) return;
    // It leaves this day's board; today's picks it up.
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
    setPendingMutations((n) => n + 1);
    const { ok } = await runAction(moveTaskToTodayAction(taskId), {
      success: "Moved to today",
      failure: "Failed to move the task",
    });
    if (!ok) setTasks((prev) => [...prev, moved]);
    setPendingMutations((n) => n - 1);
  };

  const handleRenameColumn = async (columnId: string, name: string): Promise<void> => {
    const previousName = columns.find((c) => c.id === columnId)?.name;
    if (previousName === undefined) return;
    setColumns((prev) => prev.map((c) => (c.id === columnId ? { ...c, name } : c)));

    try {
      setPendingMutations((n) => n + 1);
      await runAction(updateBoardColumnAction({ id: columnId, name }), {
        failure: "Failed to rename column",
        throwOnFailure: true,
      });
    } catch (error) {
      setColumns((prev) =>
        prev.map((c) => (c.id === columnId ? { ...c, name: previousName } : c))
      );
      throw error;
    } finally {
      setPendingMutations((n) => n - 1);
    }
  };

  const handleDeleteTask = async (taskId: string): Promise<void> => {
    const removed = taskIndex.byId.get(taskId);
    if (!removed) return;
    setTasks((prev) => prev.filter((t) => t.id !== taskId));

    setPendingMutations((n) => n + 1);
    const { ok } = await runAction(deleteBoardTaskAction(taskId), {
      failure: "Failed to delete task",
    });
    // Put back only the card that failed to go.
    if (!ok) setTasks((prev) => [...prev, removed]);
    setPendingMutations((n) => n - 1);
  };

  const handleDeleteColumn = async (columnId: string): Promise<void> => {
    const removedColumn = columns.find((c) => c.id === columnId);
    if (!removedColumn) return;
    if (removedColumn.isDone) {
      toast.error("Choose another Done column before deleting this one");
      return;
    }
    const removedTasks = taskIndex.byColumnId[columnId] ?? [];
    setColumns((prev) => prev.filter((c) => c.id !== columnId));
    // board_tasks.column_id cascades, so the tasks are gone too. Leaving them
    // in state kept them counted and rendered by nothing.
    setTasks((prev) => prev.filter((t) => t.columnId !== columnId));

    setPendingMutations((n) => n + 1);
    const { ok } = await runAction(deleteBoardColumnAction(columnId), {
      failure: "Failed to delete column",
    });
    if (!ok) {
      setColumns((prev) => [...prev, removedColumn].sort((a, b) => a.order - b.order));
      setTasks((prev) => [...prev, ...removedTasks]);
    }
    setPendingMutations((n) => n - 1);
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
  const addColumnButton = (
    <Button
      variant="outline"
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
                {addColumnButton}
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
          action={addColumnButton}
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
              "relative -mx-1 flex min-h-0 flex-1 gap-3 overflow-x-auto px-1 pb-2 max-sm:snap-x max-sm:snap-mandatory max-sm:scroll-px-1",
              isExpanded && "mx-0 px-4 sm:px-8 lg:px-12"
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
                  onRenameColumn={handleRenameColumn}
                  onDeleteColumn={handleDeleteColumn}
                  onDeleteTask={handleDeleteTask}
                  onUpdateTask={handleUpdateTask}
                  onToggleDone={handleToggleDone}
                  onSetDoneColumn={handleSetDoneColumn}
                  onMoveToToday={isPast ? handleMoveToToday : undefined}
                  onMoveToColumn={handleMoveToColumn}
                  isDimmed={isDraggingTask && activeTask?.columnId !== column.id}
                  day={day}
                  timeZone={timeZone}
                  today={today}
                />
              ))}
            </SortableContext>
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
          onSubmit={handleCreateTask}
        />
      ) : null}
      {columnForm ? (
        <CreateColumnDialog
          open={columnForm.open}
          onOpenChange={(open) => setColumnForm({ open })}
          onCloseAutoFocus={columnFocus.onCloseAutoFocus}
          onCreate={handleCreateColumn}
          nextOrder={nextColumnOrder}
        />
      ) : null}
    </div>
  );
}

/**
 * How much of the day's board is finished, beside the day it is. At the last
 * task the fill turns to success as it moves and a tick pops once it lands:
 * on load, as the fill arrives; after a tick, after the shorter move.
 */
function DayProgress({ done, total }: { done: number; total: number }): React.ReactElement {
  const [arrived, setArrived] = useState(false);
  useEffect(() => {
    const settle = window.setTimeout(() => setArrived(true), SWEEP_MS);
    return () => window.clearTimeout(settle);
  }, []);
  const all = done === total;
  return (
    <div className="flex items-center gap-3">
      <Progress
        value={(done / total) * 100}
        aria-label={`${done} of ${total} tasks done`}
        className="w-28 sm:w-40"
        indicatorClassName={cn(
          "transition-[transform,background-color] motion-reduce:transition-none",
          all && "bg-success"
        )}
      />
      <Text
        as="span"
        variant="small"
        className={cn("inline-flex shrink-0 items-center gap-1", all && "font-medium text-success")}
      >
        {all ? (
          <>
            <DoneTick arrived={arrived} className="size-3.5" aria-hidden="true" />
            All done
          </>
        ) : (
          <>
            <Mono>{done}</Mono> of <Mono>{total}</Mono> done
          </>
        )}
      </Text>
    </div>
  );
}

/**
 * The tick that pops when the last task is done. Its delay is fixed when it
 * appears: on a day that loads already done it waits for the arrival
 * (SWEEP_MS), after a live tick only for the move (MORPH_MS). Read live, the
 * delay would shrink mid-wait at SWEEP_MS and end the pop before it played.
 */
function DoneTick({ arrived, className, ...props }: { arrived: boolean } & React.ComponentProps<typeof Check>): React.ReactElement {
  const [at] = useState(() => (arrived ? MORPH_MS : SWEEP_MS));
  return (
    <Check
      {...props}
      className={cn("chart-pop", className)}
      strokeWidth={3}
      style={{ "--chart-at": `${at}ms` } as React.CSSProperties}
    />
  );
}
