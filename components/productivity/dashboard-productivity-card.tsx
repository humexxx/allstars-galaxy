import Link from "next/link";
import { ArrowRight, CircleCheck, Flame, Kanban } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Eyebrow, Mono, Text } from "@/components/ui/typography";
import { cn } from "@/lib/utils";
import { scheduleLabel } from "@/lib/productivity/habit";
import type { DashboardHabit } from "@/lib/productivity/dashboard";
import { getDashboardProductivity } from "@/lib/services/productivity-dashboard-service";
import { formatWeekdayDay } from "@/lib/utils/date";
import { getRequestTodayIso, readRequestTimeZone } from "@/lib/utils/request-today";

import { DashboardToday } from "./dashboard-today";
import { HabitWeek } from "./road-paths/habit-days";

const BOARD_PATH = "/portal/productivity/board";
const ROAD_PATHS_PATH = "/portal/productivity/road-paths";
/** Habits listed; the road paths have the rest. */
const SHOWN = 4;

type DashboardProductivityCardProps = {
  userId: string;
};

/** Today at a glance: the day's board, and how each habit stands. */
export async function DashboardProductivityCard({ userId }: DashboardProductivityCardProps) {
  const [timeZone, today] = await Promise.all([readRequestTimeZone(), getRequestTodayIso()]);
  const summary = await getDashboardProductivity(userId, today, timeZone);
  const { tasks, firstColumnId, carryOverCount, habits } = summary;

  return (
    <Card className="col-span-full">
      <CardHeader>
        <CardTitle as="h2" className="flex items-center gap-2">
          <Kanban className="size-5" />
          Productivity
        </CardTitle>
        <CardDescription>{formatWeekdayDay(today)}</CardDescription>
        <CardAction>
          <Button variant="outline" size="sm" asChild>
            <Link href={BOARD_PATH}>
              Open board <ArrowRight />
            </Link>
          </Button>
        </CardAction>
      </CardHeader>
      {/* Side by side once the card is wide enough for two readable lists. */}
      <CardContent className="@container">
        <div className="grid gap-3 @2xl:grid-cols-2">
          <DashboardToday
            tasks={tasks}
            today={today}
            firstColumnId={firstColumnId}
            carryOverCount={carryOverCount}
          />

          <section className="flex min-w-0 flex-col gap-3 rounded-lg border p-4" aria-labelledby="dash-habits">
            <div className="flex min-h-10 items-center justify-between gap-3">
              <Text asChild weight="medium">
                <h3 id="dash-habits">Habits</h3>
              </Text>
              <Eyebrow>This week</Eyebrow>
            </div>
            {habits.length > 0 ? (
              <ul className="flex flex-col gap-3">
                {habits.slice(0, SHOWN).map((habit) => (
                  <HabitRow key={habit.id} habit={habit} today={today} />
                ))}
              </ul>
            ) : (
              <Text variant="muted">
                No habits yet.{" "}
                <Link
                  href={ROAD_PATHS_PATH}
                  className="font-medium text-primary underline-offset-4 hover:underline"
                >
                  Set one up
                </Link>
              </Text>
            )}
            {habits.length > SHOWN ? (
              <Link href={ROAD_PATHS_PATH} className="text-sm text-muted-foreground hover:underline">
                and {habits.length - SHOWN} more
              </Link>
            ) : null}
          </section>
        </div>
      </CardContent>
    </Card>
  );
}

function HabitRow({ habit, today }: { habit: DashboardHabit; today: string }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <div className="flex min-w-0 flex-col">
        <Link
          href={`${ROAD_PATHS_PATH}?path=${habit.id}`}
          className="relative min-w-0 font-medium underline-offset-4 hover:underline pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-top-2 pointer-coarse:after:-bottom-1"
        >
          <span className="block truncate">{habit.title}</span>
        </Link>
        <Text as="span" variant="small" className={cn(habit.today === "due" && "text-warning")}>
          <HabitToday habit={habit} today={today} />
        </Text>
      </div>
      <div className="flex items-center gap-3">
        <HabitWeek habit={habit.habit} checkIns={habit.checkIns} today={today} />
        <Text weight="medium" as="span" className="inline-flex w-10 items-center justify-end gap-1">
          <Flame
            className={cn("size-4", habit.currentStreak > 0 ? "text-warning" : "text-muted-foreground")}
            aria-hidden="true"
          />
          <Mono>{habit.currentStreak}</Mono>
          <span className="sr-only">in a row</span>
        </Text>
      </div>
    </li>
  );
}

function HabitToday({ habit, today }: { habit: DashboardHabit; today: string }) {
  const days = scheduleLabel(habit.habit.scheduleDays);
  if (habit.today === "done") {
    return (
      <span className="inline-flex items-center gap-1 text-success">
        <CircleCheck className="size-3.5" aria-hidden="true" /> Done today
      </span>
    );
  }
  if (habit.today === "due" && habit.next === today) return <>Due today · {days}</>;
  return habit.next ? (
    <>
      Next {formatWeekdayDay(habit.next)} · {days}
    </>
  ) : (
    <>{days}</>
  );
}
