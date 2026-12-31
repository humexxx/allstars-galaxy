// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const createBoardTaskAction = vi.fn();
vi.mock("@/app/actions/board", () => ({
  createBoardColumnAction: vi.fn(),
  createBoardTaskAction: (data: unknown) => createBoardTaskAction(data),
  deleteBoardColumnAction: vi.fn(),
  deleteBoardTaskAction: vi.fn(),
  moveTaskToTodayAction: vi.fn(),
  reorderBoardTaskAction: vi.fn(),
  setDoneColumnAction: vi.fn(),
  updateBoardColumnAction: vi.fn(),
  updateBoardTaskAction: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/ui/sidebar", () => ({ useSidebar: () => ({ open: true, setOpen: vi.fn() }) }));
vi.mock("./board-day-nav", () => ({ BoardDayNav: () => null }));

import { TooltipProvider } from "@/components/ui/tooltip";
import type { BoardColumn, BoardTask } from "@/types";

import { BoardView } from "./board-view";

// Compiled once here: the first import can outlast a findBy on a busy machine.
beforeAll(async () => {
  await import("./task-dialog");
  await import("./create-column-dialog");
}, 30_000);

const TODO = "6a1f4a52-0a9e-4c33-9a43-0f1d6a1b2c01";
const WORKING = "6a1f4a52-0a9e-4c33-9a43-0f1d6a1b2c02";
const NOW = new Date("2026-12-28T12:00:00Z");
const DAY = "2026-12-28";

const column = (id: string, name: string, order: number): BoardColumn => ({
  id,
  userId: "u",
  name,
  order,
  isDone: false,
  createdAt: NOW,
  updatedAt: NOW,
});
const TASK: BoardTask = {
  id: "6a1f4a52-0a9e-4c33-9a43-0f1d6a1b2c03",
  userId: "u",
  columnId: TODO,
  roadPathId: null,
  title: "Book the dentist",
  description: null,
  priority: null,
  order: 0,
  boardDate: DAY,
  dueDate: null,
  completedAt: null,
  carryOverDeclinedAt: null,
  createdAt: NOW,
  updatedAt: NOW,
};

const COLUMNS = [column(TODO, "Todo", 0), column(WORKING, "Working", 1)];
const TASKS = [TASK];
const NONE: never[] = [];

function renderBoard(columns = COLUMNS, tasks = TASKS): void {
  render(
    <TooltipProvider>
      <BoardView initialColumns={columns} initialTasks={tasks} carryOver={NONE} day={DAY} today={DAY} />
    </TooltipProvider>
  );
}

beforeEach(() => createBoardTaskAction.mockReset());

describe("BoardView forms", () => {
  it("creates in the column whose button opened the form, then gives that button the focus", async () => {
    createBoardTaskAction.mockResolvedValue({ success: true, data: { ...TASK, id: "new", columnId: WORKING } });
    renderBoard();
    const add = screen.getByRole("button", { name: "Add task to Working" });

    fireEvent.click(add);
    const dialog = await screen.findByRole("dialog", { name: "Create new task" });
    await waitFor(() => expect(within(dialog).getByLabelText("Title")).toHaveFocus());
    fireEvent.change(within(dialog).getByLabelText("Title"), { target: { value: "Call the bank" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create task" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(createBoardTaskAction).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Call the bank", columnId: WORKING, boardDate: DAY })
    );
    await waitFor(() => expect(add).toHaveFocus());
  });

  it("starts empty on the first column when it is reopened from the header", async () => {
    renderBoard();
    fireEvent.click(screen.getByRole("button", { name: "Add task to Working" }));
    let dialog = await screen.findByRole("dialog", { name: "Create new task" });
    expect(within(dialog).getByLabelText("Column")).toHaveTextContent("Working");
    fireEvent.change(within(dialog).getByLabelText("Title"), { target: { value: "Half typed" } });
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    const header = screen.getByRole("button", { name: "Add task" });
    fireEvent.click(header);
    dialog = await screen.findByRole("dialog", { name: "Create new task" });
    expect(within(dialog).getByLabelText("Title")).toHaveValue("");
    expect(within(dialog).getByLabelText("Column")).toHaveTextContent("Todo");
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(header).toHaveFocus());
  });

  it("keeps Add column out of a phone's header and offers it after the last column", async () => {
    renderBoard();
    const [header, rail, ...rest] = screen.getAllByRole("button", { name: "Add column" });
    expect(rest).toHaveLength(0);
    expect(header).toHaveClass("hidden", "md:inline-flex");
    expect(rail).toHaveClass("md:hidden");
    expect(rail.previousElementSibling).toHaveTextContent("Working");

    fireEvent.click(rail);
    const dialog = await screen.findByRole("dialog", { name: "Create new column" });
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(rail).toHaveFocus());
  });

  it("offers the column form on a board with no columns", async () => {
    renderBoard(NONE, NONE);
    fireEvent.click(screen.getByRole("button", { name: "Add column" }));
    expect(await screen.findByRole("dialog", { name: "Create new column" })).toBeInTheDocument();
  });

  it("edits a card from its menu and gives the menu's button the focus back", async () => {
    renderBoard();
    const menu = screen.getByRole("button", { name: "Options for Book the dentist" });
    fireEvent.keyDown(menu, { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Edit task" }));

    const dialog = await screen.findByRole("dialog", { name: "Edit task" });
    expect(within(dialog).getByLabelText("Title")).toHaveValue("Book the dentist");
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(menu).toHaveFocus());
  });
});
