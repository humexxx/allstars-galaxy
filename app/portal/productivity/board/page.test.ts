import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/services/impersonation", () => ({
  requireEffectiveContext: vi.fn(async () => ({ effectiveUserId: "user-1" })),
}));

const readRequestTimeZone = vi.fn<() => Promise<string | null>>();
const getRequestTodayIso = vi.fn<() => Promise<string>>();
vi.mock("@/lib/utils/request-today", () => ({
  readRequestTimeZone: () => readRequestTimeZone(),
  getRequestTodayIso: () => getRequestTodayIso(),
}));

const getBoardTasksForDay = vi.fn<() => Promise<{ id: string }[]>>(async () => []);
const getBoardColumns = vi.fn<() => Promise<{ id: string }[]>>(async () => [{ id: "c-1" }]);
const initializeDefaultColumns = vi.fn(async () => [{ id: "c-new" }]);
const getCarryOverCandidates = vi.fn(async () => [{ id: "t-1" }]);
vi.mock("@/lib/services/board-service", () => ({
  getBoardColumns: () => getBoardColumns(),
  initializeDefaultColumns: () => initializeDefaultColumns(),
  getBoardTasksForDay: (...args: unknown[]) => getBoardTasksForDay(...(args as [])),
  getCarryOverCandidates: (...args: unknown[]) => getCarryOverCandidates(...(args as [])),
}));

const ensureHabitTasksForDay = vi.fn<() => Promise<{ id: string }[]>>(async () => []);
vi.mock("@/lib/services/task-automation-service", () => ({
  ensureHabitTasksForDay: (...args: unknown[]) => ensureHabitTasksForDay(...(args as [])),
  // The real one, over the mocked generator.
  withHabitTasks: async <T>(
    userId: string,
    day: string,
    timeZone: string | null,
    read: () => Promise<T>
  ): Promise<T> => {
    if (!timeZone) return read();
    const [created, first] = await Promise.all([
      ensureHabitTasksForDay(...([userId, day, timeZone] as unknown as [])),
      read(),
    ]);
    return created.length > 0 ? read() : first;
  },
}));

vi.mock("@/components/productivity/board/board-view", () => ({ BoardView: () => null }));

import BoardPage from "./page";

type BoardProps = {
  day: string;
  timeZone: string;
  today: string;
  carryOver: unknown[];
  initialTasks: unknown[];
  initialColumns: unknown[];
};

async function renderPage(day?: string): Promise<BoardProps> {
  const element = await BoardPage({ searchParams: Promise.resolve({ day }) });
  return element.props as BoardProps;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("BoardPage", () => {
  it("puts today's habit tasks on the board and asks about earlier days, in the reader's zone", async () => {
    readRequestTimeZone.mockResolvedValue("America/Costa_Rica");
    getRequestTodayIso.mockResolvedValue("2026-10-19");

    const props = await renderPage();

    expect(ensureHabitTasksForDay).toHaveBeenCalledWith("user-1", "2026-10-19", "America/Costa_Rica");
    expect(getCarryOverCandidates).toHaveBeenCalledWith("user-1", "2026-10-19");
    expect(props).toEqual(
      expect.objectContaining({ day: "2026-10-19", timeZone: "America/Costa_Rica", carryOver: [{ id: "t-1" }] })
    );
  });

  it("writes nothing before the reader's zone is known", async () => {
    // First visit, Costa Rica evening: UTC already says tomorrow.
    readRequestTimeZone.mockResolvedValue(null);
    getRequestTodayIso.mockResolvedValue("2026-10-20");

    const props = await renderPage();

    expect(ensureHabitTasksForDay).not.toHaveBeenCalled();
    expect(getCarryOverCandidates).not.toHaveBeenCalled();
    expect(props).toEqual(expect.objectContaining({ timeZone: "UTC", carryOver: [] }));
  });

  it("only reads another day's board", async () => {
    readRequestTimeZone.mockResolvedValue("America/Costa_Rica");
    getRequestTodayIso.mockResolvedValue("2026-10-19");

    const props = await renderPage("2026-10-12");

    expect(props.day).toBe("2026-10-12");
    expect(getBoardTasksForDay).toHaveBeenCalledWith("user-1", "2026-10-12");
    expect(ensureHabitTasksForDay).not.toHaveBeenCalled();
    expect(getCarryOverCandidates).not.toHaveBeenCalled();
  });

  it("falls back to today for a day the calendar does not have", async () => {
    readRequestTimeZone.mockResolvedValue("America/Costa_Rica");
    getRequestTodayIso.mockResolvedValue("2026-10-19");

    expect((await renderPage("2026-02-30")).day).toBe("2026-10-19");
  });

  it("reads the day again when opening it just put habit tasks on it", async () => {
    readRequestTimeZone.mockResolvedValue("America/Costa_Rica");
    getRequestTodayIso.mockResolvedValue("2026-10-19");
    ensureHabitTasksForDay.mockResolvedValueOnce([{ id: "habit-1" }]);
    getBoardTasksForDay.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: "habit-1" }]);

    const props = await renderPage();

    expect(getBoardTasksForDay).toHaveBeenCalledTimes(2);
    expect(props.initialTasks).toEqual([{ id: "habit-1" }]);
  });

  it("gives a first board its columns, then the day's habit tasks", async () => {
    readRequestTimeZone.mockResolvedValue("America/Costa_Rica");
    getRequestTodayIso.mockResolvedValue("2026-10-19");
    getBoardColumns.mockResolvedValueOnce([]);
    // Nothing to land in on the first pass; written once the columns exist.
    ensureHabitTasksForDay.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: "habit-1" }]);
    getBoardTasksForDay.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: "habit-1" }]);

    const props = await renderPage();

    expect(initializeDefaultColumns).toHaveBeenCalledTimes(1);
    expect(props.initialColumns).toEqual([{ id: "c-new" }]);
    expect(props.initialTasks).toEqual([{ id: "habit-1" }]);
  });
});
