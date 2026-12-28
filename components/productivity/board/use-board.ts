"use client";

import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";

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
import { runAction } from "@/lib/actions/run";
import type { CreateBoardColumnData, CreateBoardTaskData } from "@/schemas/board";
import type { BoardColumn, BoardTask } from "@/types";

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

function buildOptimisticColumn(data: CreateBoardColumnData, tempId: string): BoardColumn {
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

type BoardState = {
  columns: BoardColumn[];
  tasks: BoardTask[];
  taskIndex: { byId: Map<string, BoardTask>; byColumnId: Record<string, BoardTask[]> };
  /** A mutation is waiting on the server. */
  isSyncing: boolean;
  moveTask: (task: BoardTask, destinationColumnId: string, newOrder: number) => void;
  toggleDone: (taskId: string) => void;
  createTask: (data: CreateBoardTaskData) => Promise<void>;
  updateTask: (taskId: string, data: CreateBoardTaskData) => Promise<string | undefined>;
  deleteTask: (taskId: string) => Promise<void>;
  moveToToday: (taskId: string) => Promise<void>;
  createColumn: (data: CreateBoardColumnData) => Promise<void>;
  renameColumn: (columnId: string, name: string) => Promise<void>;
  setDoneColumn: (columnId: string) => Promise<void>;
  deleteColumn: (columnId: string) => Promise<void>;
};

/**
 * The board's state: what the server sent, changed at once on screen by each
 * mutation and rolled back when the server refuses it. Every mutation rolls
 * back before it lowers the pending count: fresh server props are adopted at
 * zero, and a rollback after that would overwrite them.
 */
export function useBoard(initialColumns: BoardColumn[], initialTasks: BoardTask[]): BoardState {
  const [columns, setColumns] = useState<BoardColumn[]>(initialColumns);
  const [tasks, setTasks] = useState<BoardTask[]>(initialTasks);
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

  // Serialize reorder mutations: rapid drags get queued and applied in order
  // so the server never sees them out of sequence.
  const reorderQueue = useRef<Promise<void>>(Promise.resolve());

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
  const toggleDone = (taskId: string): void => {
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

  const createTask = async (data: CreateBoardTaskData): Promise<void> => {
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

  const createColumn = async (data: CreateBoardColumnData): Promise<void> => {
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
  const updateTask = async (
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

  const setDoneColumn = async (columnId: string): Promise<void> => {
    const previous = columns;
    setColumns((prev) => prev.map((c) => ({ ...c, isDone: c.id === columnId })));
    setPendingMutations((n) => n + 1);
    const { ok } = await runAction(setDoneColumnAction(columnId), {
      failure: "Failed to change the Done column",
    });
    if (!ok) setColumns(previous);
    setPendingMutations((n) => n - 1);
  };

  const moveToToday = async (taskId: string): Promise<void> => {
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

  const renameColumn = async (columnId: string, name: string): Promise<void> => {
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

  const deleteTask = async (taskId: string): Promise<void> => {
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

  const deleteColumn = async (columnId: string): Promise<void> => {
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

  return {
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
  };
}
