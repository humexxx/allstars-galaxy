// @vitest-environment jsdom
import { act, renderHook, type RenderHookResult } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  createBoardColumnAction: vi.fn(),
  createBoardTaskAction: vi.fn(),
  deleteBoardColumnAction: vi.fn(),
  deleteBoardTaskAction: vi.fn(),
  moveTaskToTodayAction: vi.fn(),
  reorderBoardTaskAction: vi.fn(),
  setDoneColumnAction: vi.fn(),
  updateBoardColumnAction: vi.fn(),
  updateBoardTaskAction: vi.fn(),
}));
vi.mock("@/app/actions/board", () => actions);
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import type { BoardColumn, BoardTask } from "@/types";

import { useBoard } from "./use-board";

const NOW = new Date("2026-12-28T12:00:00Z");

const column = (id: string, order: number, isDone = false): BoardColumn => ({
  id,
  userId: "u",
  name: id,
  order,
  isDone,
  createdAt: NOW,
  updatedAt: NOW,
});
const task = (id: string, columnId: string, order: number): BoardTask => ({
  id,
  userId: "u",
  columnId,
  roadPathId: null,
  title: id,
  description: null,
  priority: null,
  order,
  boardDate: "2026-12-28",
  dueDate: null,
  completedAt: null,
  carryOverDeclinedAt: null,
  createdAt: NOW,
  updatedAt: NOW,
});

const COLUMNS = [column("todo", 0), column("done", 1, true)];
const TASKS = [task("a", "todo", 0), task("b", "todo", 1), task("c", "todo", 2), task("d", "done", 0)];

type Board = ReturnType<typeof useBoard>;
type Props = { columns: BoardColumn[]; tasks: BoardTask[] };

function renderBoard(): RenderHookResult<Board, Props> {
  return renderHook(({ columns, tasks }: Props) => useBoard(columns, tasks), {
    initialProps: { columns: COLUMNS, tasks: TASKS },
  });
}

/** An action's answer, given when the test says so. */
function answerLater(action: ReturnType<typeof vi.fn>): (result: unknown) => Promise<void> {
  let resolve: (result: unknown) => void = () => undefined;
  action.mockImplementationOnce(() => new Promise((done) => (resolve = done)));
  return (result) => act(async () => resolve(result));
}

/** "a0 b1": a column's tasks in the order shown, with the order each holds. */
const shown = (board: Board, columnId: string): string =>
  (board.taskIndex.byColumnId[columnId] ?? []).map((t) => `${t.id}${t.order}`).join(" ");
const byId = (board: Board, id: string): BoardTask => {
  const found = board.taskIndex.byId.get(id);
  if (!found) throw new Error(`no task ${id}`);
  return found;
};

beforeEach(() => {
  for (const action of Object.values(actions)) action.mockReset().mockResolvedValue({ success: true });
});

describe("useBoard", () => {
  it("moves a task down its own column at once, and asks the server for the same index", async () => {
    const { result } = renderBoard();

    await act(async () => result.current.moveTask(byId(result.current, "a"), "todo", 2));

    expect(shown(result.current, "todo")).toBe("b0 c1 a2");
    expect(actions.reorderBoardTaskAction).toHaveBeenCalledWith({ taskId: "a", destinationColumnId: "todo", order: 2 });
  });

  it("moves a task across columns and renumbers both", async () => {
    const { result } = renderBoard();

    await act(async () => result.current.moveTask(byId(result.current, "b"), "done", 0));

    expect(shown(result.current, "todo")).toBe("a0 c1");
    expect(shown(result.current, "done")).toBe("b0 d1");
  });

  it("sends nothing for a drop where the task already is", async () => {
    const { result } = renderBoard();

    await act(async () => result.current.moveTask(byId(result.current, "b"), "todo", 1));

    expect(actions.reorderBoardTaskAction).not.toHaveBeenCalled();
    expect(result.current.isSyncing).toBe(false);
  });

  it("puts both columns back when the move is refused", async () => {
    const answer = answerLater(actions.reorderBoardTaskAction);
    const { result } = renderBoard();

    await act(async () => result.current.moveTask(byId(result.current, "b"), "done", 0));
    expect(shown(result.current, "done")).toBe("b0 d1");
    expect(result.current.isSyncing).toBe(true);

    await answer({ success: false, error: "no" });
    expect(shown(result.current, "todo")).toBe("a0 b1 c2");
    expect(shown(result.current, "done")).toBe("d0");
    expect(result.current.isSyncing).toBe(false);
  });

  it("sends the second move only once the first is answered, counting it from the drop", async () => {
    const first = answerLater(actions.reorderBoardTaskAction);
    const second = answerLater(actions.reorderBoardTaskAction);
    const { result } = renderBoard();

    await act(async () => result.current.moveTask(byId(result.current, "a"), "todo", 2));
    await act(async () => result.current.moveTask(byId(result.current, "b"), "done", 1));
    expect(actions.reorderBoardTaskAction).toHaveBeenCalledTimes(1);

    await first({ success: true });
    expect(actions.reorderBoardTaskAction).toHaveBeenCalledTimes(2);
    expect(result.current.isSyncing).toBe(true);

    await second({ success: true });
    expect(result.current.isSyncing).toBe(false);
  });

  it("holds fresh server props back while a mutation is pending, then adopts them", async () => {
    const answer = answerLater(actions.reorderBoardTaskAction);
    const { result, rerender } = renderBoard();
    await act(async () => result.current.moveTask(byId(result.current, "a"), "todo", 2));

    const fresh = [task("fresh", "todo", 0)];
    rerender({ columns: COLUMNS, tasks: fresh });
    expect(shown(result.current, "todo")).toBe("b0 c1 a2");

    await answer({ success: true });
    expect(result.current.tasks).toBe(fresh);
  });

  it("does not let a rollback overwrite the props that arrived meanwhile", async () => {
    const answer = answerLater(actions.deleteBoardTaskAction);
    const { result, rerender } = renderBoard();
    act(() => void result.current.deleteTask("a"));
    expect(shown(result.current, "todo")).toBe("b1 c2");

    const fresh = [task("fresh", "todo", 0)];
    rerender({ columns: COLUMNS, tasks: fresh });
    await answer({ success: false, error: "no" });

    expect(result.current.tasks).toBe(fresh);
  });

  it("takes a new task back off the board when it is refused, and says so to the form", async () => {
    actions.createBoardTaskAction.mockResolvedValue({ success: false, error: "no" });
    const { result } = renderBoard();

    await act(async () => {
      await expect(
        result.current.createTask({ title: "x", columnId: "todo", boardDate: "2026-12-28" })
      ).rejects.toThrow();
    });

    expect(shown(result.current, "todo")).toBe("a0 b1 c2");
    expect(result.current.isSyncing).toBe(false);
  });

  it("ticks a task to Done's end and back to the end of the first open column", async () => {
    const { result } = renderBoard();

    await act(async () => result.current.toggleDone("a"));
    expect(shown(result.current, "done")).toBe("d0 a1");
    await act(async () => result.current.toggleDone("a"));
    expect(shown(result.current, "todo")).toBe("b0 c1 a2");
  });
});
