/**
 * The dashboard's productivity card: today's board in figures, and where each
 * habit stands today. Pure, so the card and its tests read the same thing.
 */

import {
  addDays,
  dayStatus,
  habitOf,
  habitStats,
  hasSchedule,
  nextDueDay,
  type Habit,
  type HabitDayStatus,
} from "./habit";
import type { BoardColumn, BoardTask, RoadPath } from "@/types/productivity";

/** A row as it may arrive over JSON: every timestamp a `Date` or its string. */
type Serialized<T> = { [K in keyof T]: Date extends T[K] ? T[K] | string : T[K] };

type ColumnRow = Pick<BoardColumn, "id" | "name" | "order" | "isDone">;
type TaskRow = Serialized<Pick<BoardTask, "id" | "title" | "columnId" | "order" | "roadPathId" | "completedAt">>;
type RoadPathRow = Serialized<
  Pick<RoadPath, "id" | "title" | "scheduleDays" | "scheduleSince" | "startDate" | "completedAt">
> & { checkIns: { day: string }[] };

export type DashboardOpenTask = {
  id: string;
  title: string;
  columnName: string;
  isHabit: boolean;
};

/** A task of today's board as the card's checklist shows it. */
export type DashboardTask = DashboardOpenTask & {
  done: boolean;
  /** The habit it is today's task of, so its tick shows on the habit too. */
  roadPathId: string | null;
};

export type DashboardHabit = {
  id: string;
  title: string;
  habit: Habit;
  checkIns: string[];
  /** Today, for this habit: done, due, or not a day it is due. */
  today: HabitDayStatus;
  currentStreak: number;
  /** The next day it is due after today, when today is settled or off. */
  next: string | null;
};

export type DashboardProductivity = {
  today: string;
  total: number;
  done: number;
  /** Unfinished, in board order: column by column, top to bottom. */
  open: DashboardOpenTask[];
  /** The day's checklist: what is open in board order, then what is finished. */
  tasks: DashboardTask[];
  /** The column a task added from the card goes to: the first open one. */
  firstColumnId: string | null;
  /** Open tasks from earlier days waiting for the carry-over answer. */
  carryOverCount: number;
  /** Scheduled, not completed: what is due today first. */
  habits: DashboardHabit[];
};

/**
 * Today's habits first, due or done alike: ticking one off must not move its
 * row down the list a moment later.
 */
const HABIT_ORDER: Record<HabitDayStatus, number> = {
  due: 0,
  done: 0,
  missed: 2,
  upcoming: 3,
  rest: 3,
  outside: 4,
};

export function buildDashboardProductivity(input: {
  today: string;
  timeZone: string;
  columns: ColumnRow[];
  tasks: TaskRow[];
  carryOverCount: number;
  roadPaths: RoadPathRow[];
}): DashboardProductivity {
  const { today, timeZone, columns, tasks, carryOverCount, roadPaths } = input;
  const columnById = new Map(columns.map((c) => [c.id, c]));
  const finished = (task: TaskRow): boolean =>
    task.completedAt !== null || columnById.get(task.columnId)?.isDone === true;

  const inBoardOrder = (a: TaskRow, b: TaskRow): number =>
    (columnById.get(a.columnId)?.order ?? 0) - (columnById.get(b.columnId)?.order ?? 0) ||
    a.order - b.order;
  const row = (task: TaskRow): DashboardOpenTask => ({
    id: task.id,
    title: task.title,
    columnName: columnById.get(task.columnId)?.name ?? "",
    isHabit: task.roadPathId !== null,
  });

  const openRows = tasks.filter((task) => !finished(task)).sort(inBoardOrder);
  const closedRows = tasks.filter(finished).sort(inBoardOrder);
  const open = openRows.map(row);
  const firstOpen = [...columns].sort((a, b) => a.order - b.order).find((c) => !c.isDone);

  const habits = roadPaths
    .filter((path) => path.completedAt === null)
    .map((path, index) => {
      const habit = habitOf(path, timeZone);
      const checkIns = path.checkIns.map((c) => c.day);
      const status = dayStatus(habit, today, new Set(checkIns), today);
      return {
        index,
        id: path.id,
        title: path.title,
        habit,
        checkIns,
        today: status,
        currentStreak: habitStats(habit, checkIns, today).currentStreak,
        next: status === "due" ? today : nextDueDay(habit, addDays(today, 1)),
      };
    })
    .filter((entry) => hasSchedule(entry.habit))
    .sort(
      (a, b) =>
        HABIT_ORDER[a.today] - HABIT_ORDER[b.today] ||
        // Today's keep the order of the road paths; the rest go by when they are next.
        (HABIT_ORDER[a.today] === 0 ? 0 : (a.next ?? "~").localeCompare(b.next ?? "~")) ||
        a.index - b.index
    )
    .map(({ index: _index, ...entry }) => entry);

  return {
    today,
    total: tasks.length,
    done: tasks.length - open.length,
    open,
    tasks: [
      ...openRows.map((task) => ({ ...row(task), done: false, roadPathId: task.roadPathId })),
      ...closedRows.map((task) => ({ ...row(task), done: true, roadPathId: task.roadPathId })),
    ],
    firstColumnId: firstOpen?.id ?? null,
    carryOverCount,
    habits,
  };
}
