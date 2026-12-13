import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/services/board-service", () => ({
  initializeDefaultColumns: vi.fn(),
  getNextTaskOrder: vi.fn(),
  createBoardTask: vi.fn(),
  deleteBoardTask: vi.fn(),
}));
vi.mock("@/lib/services/module-access-service", () => ({ isModuleEnabled: vi.fn() }));

import * as boardService from "@/lib/services/board-service";
import { isModuleEnabled } from "@/lib/services/module-access-service";

import { putAppointmentOnBoard } from "./appointment-board-service";

const USER = "00000000-0000-4000-8000-000000000001";
const APPOINTMENT = {
  title: "Corte y barba at Men's Barber Shop, 3:30 PM",
  description: "With Carlos. Booked from Integrations.",
  day: "2026-12-14",
  at: new Date("2026-12-14T21:30:00Z"),
};
const column = (id: string, isDone: boolean) =>
  ({ id, isDone }) as Awaited<ReturnType<typeof boardService.initializeDefaultColumns>>[number];

afterEach(() => {
  vi.clearAllMocks();
});

describe("putAppointmentOnBoard", () => {
  it("writes the task on the appointment's day, last in the first column that is not Done", async () => {
    vi.mocked(isModuleEnabled).mockResolvedValueOnce(true);
    vi.mocked(boardService.initializeDefaultColumns).mockResolvedValueOnce([column("done", true), column("todo", false)]);
    vi.mocked(boardService.getNextTaskOrder).mockResolvedValueOnce(3);
    vi.mocked(boardService.createBoardTask).mockResolvedValueOnce({ id: "task-1" } as Awaited<
      ReturnType<typeof boardService.createBoardTask>
    >);

    expect(await putAppointmentOnBoard(USER, APPOINTMENT)).toBe("task-1");
    expect(boardService.getNextTaskOrder).toHaveBeenCalledWith("todo", USER, "2026-12-14");
    expect(boardService.createBoardTask).toHaveBeenCalledWith(USER, {
      columnId: "todo",
      boardDate: "2026-12-14",
      title: APPOINTMENT.title,
      description: APPOINTMENT.description,
      dueDate: APPOINTMENT.at,
      order: 3,
    });
  });

  it("writes nothing for an account without the board", async () => {
    vi.mocked(isModuleEnabled).mockResolvedValueOnce(false);
    expect(await putAppointmentOnBoard(USER, APPOINTMENT)).toBeNull();
    expect(boardService.initializeDefaultColumns).not.toHaveBeenCalled();
    expect(boardService.createBoardTask).not.toHaveBeenCalled();
  });
});
