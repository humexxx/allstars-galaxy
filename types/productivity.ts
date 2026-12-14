import type {
  boardColumns,
  boardTasks,
  roadPaths,
  roadPathCheckIns,
} from "@/db/schema";
import type { HabitStats } from "@/lib/productivity/habit";

export type BoardColumn = typeof boardColumns.$inferSelect;
export type BoardTask = typeof boardTasks.$inferSelect;
export type RoadPath = typeof roadPaths.$inferSelect;
export type RoadPathCheckIn = typeof roadPathCheckIns.$inferSelect;

export type TaskPriority = NonNullable<BoardTask["priority"]>;

export type BoardTaskWithColumn = BoardTask & {
  column: BoardColumn;
};

/** An unfinished task from an earlier day, offered to today's board. */
export type CarryOverTask = {
  id: string;
  title: string;
  columnId: string;
  columnName: string;
  boardDate: string;
};

/** A path with the days it was checked in: the day is all any reader uses, so it is all that is read. */
export type RoadPathWithCheckIns = RoadPath & {
  checkIns: Pick<RoadPathCheckIn, "day">[];
};

export type RoadPathDetail = {
  roadPath: RoadPathWithCheckIns;
  stats: HabitStats;
};
