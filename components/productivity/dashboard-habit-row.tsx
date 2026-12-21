"use client";

import Link from "next/link";
import { CircleCheck, Flame } from "lucide-react";

import { Mono, Text } from "@/components/ui/typography";
import type { DashboardHabit } from "@/lib/productivity/dashboard";
import { habitStats, scheduleLabel } from "@/lib/productivity/habit";
import { formatWeekdayDay } from "@/lib/utils/date";
import { cn } from "@/lib/utils";

import { useDashboardTicks } from "./dashboard-ticks";
import { HabitWeek } from "./road-paths/habit-days";

const ROAD_PATHS_PATH = "/portal/productivity/road-paths";

/**
 * One habit on the dashboard card: its name, where today stands, the week and
 * the streak. A tick made in the checklist beside it counts here at once.
 */
export function DashboardHabitRow({
  habit,
  today,
  order = 0,
}: {
  habit: DashboardHabit;
  today: string;
  /** The row's place in the list, for its week's arrival. */
  order?: number;
}): React.ReactElement {
  const ticked = useDashboardTicks().habits[habit.id];
  const doneToday = ticked ?? habit.today === "done";
  const checkIns =
    ticked === undefined
      ? habit.checkIns
      : ticked
        ? [...habit.checkIns.filter((day) => day !== today), today]
        : habit.checkIns.filter((day) => day !== today);
  const streak =
    ticked === undefined ? habit.currentStreak : habitStats(habit.habit, checkIns, today).currentStreak;
  const due = !doneToday && (habit.today === "due" || habit.today === "done");
  const days = scheduleLabel(habit.habit.scheduleDays);

  return (
    <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <div className="flex min-w-0 flex-col">
        <Link
          href={`${ROAD_PATHS_PATH}?path=${habit.id}`}
          className="relative min-w-0 font-medium underline-offset-4 hover:underline pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-top-2 pointer-coarse:after:-bottom-1"
        >
          <span className="block truncate">{habit.title}</span>
        </Link>
        <Text as="span" variant="small" className={cn(due && "text-warning")}>
          {doneToday ? (
            <span className="inline-flex items-center gap-1 text-success">
              <CircleCheck className="size-3.5" aria-hidden="true" /> Done today
            </span>
          ) : due ? (
            <>Due today · {days}</>
          ) : habit.next ? (
            <>
              Next {formatWeekdayDay(habit.next)} · {days}
            </>
          ) : (
            days
          )}
        </Text>
      </div>
      <div className="flex items-center gap-3">
        <HabitWeek habit={habit.habit} checkIns={checkIns} today={today} order={order} />
        <Text weight="medium" as="span" className="inline-flex w-10 items-center justify-end gap-1">
          <Flame
            className={cn("size-4", streak > 0 ? "text-warning" : "text-muted-foreground")}
            aria-hidden="true"
          />
          <Mono>{streak}</Mono>
          <span className="sr-only">in a row</span>
        </Text>
      </div>
    </li>
  );
}
