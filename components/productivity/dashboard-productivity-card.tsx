import Link from "next/link";
import { ArrowRight, Kanban } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Eyebrow, Text } from "@/components/ui/typography";
import { getDashboardProductivity } from "@/lib/services/productivity-dashboard-service";
import { formatWeekdayDay } from "@/lib/utils/date";
import { getRequestTodayIso, readRequestTimeZone } from "@/lib/utils/request-today";

import { DashboardHabitRow } from "./dashboard-habit-row";
import { DashboardTicks } from "./dashboard-ticks";
import { DashboardToday } from "./dashboard-today";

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
  // What the ticks were guessed against: any change in it is the server's answer.
  const serverKey = [
    ...tasks.map((t) => `${t.id}:${t.done}`),
    ...habits.map((h) => `${h.id}:${h.today}`),
  ].join();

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
        <DashboardTicks serverKey={serverKey}>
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
                {habits.slice(0, SHOWN).map((habit, index) => (
                  <DashboardHabitRow key={habit.id} habit={habit} today={today} order={index} />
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
        </DashboardTicks>
      </CardContent>
    </Card>
  );
}
