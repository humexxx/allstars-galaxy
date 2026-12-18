"use client";

import { Button } from "@/components/ui/button";
import { useState } from "react";
import { CalendarDays, Check, Undo2 } from "lucide-react";
import { toast } from "sonner";

import { setHabitDoneTodayAction } from "@/app/actions/board";
import { Text } from "@/components/ui/typography";
import { formatWeekdayDay } from "@/lib/utils/date";
import { cn } from "@/lib/utils";

import { TaskCheck } from "../task-check";

type HabitCheckInProps = {
  /** A labelled button in place of the tick: the phone's thumb action. */
  asButton?: boolean;
  roadPathId: string;
  title: string;
  /** Today for this habit: still due, already done, or not a day it is due. */
  status: "due" | "done" | "off";
  /** The next day it is due after today. */
  next: string | null;
  className?: string;
};

/**
 * Where a habit stands today, and the tick that settles it: ticking finishes
 * its task on today's board, exactly as dragging the card to Done does.
 */
export function HabitCheckIn({ roadPathId, title, status, next, className, asButton = false }: HabitCheckInProps): React.ReactElement | null {
  // What the tick was last set to here, until the server's answer replaces it.
  const [local, setLocal] = useState<{ from: string; done: boolean } | null>(null);
  const done = local?.from === status ? local.done : status === "done";

  if (status === "off") {
    return next ? (
      <Text as="span" variant="small" className={cn("inline-flex items-center gap-1.5", className)}>
        <CalendarDays className="size-3.5" aria-hidden="true" />
        Next {formatWeekdayDay(next)}
      </Text>
    ) : null;
  }

  const toggle = (): void => {
    const nextDone = !done;
    setLocal({ from: status, done: nextDone });
    void setHabitDoneTodayAction({ roadPathId, done: nextDone })
      .then((result) => {
        if (!result.success) throw new Error(result.error);
        if (result.message) toast.success(result.message);
      })
      .catch((error: unknown) => {
        setLocal(null);
        toast.error(error instanceof Error && error.message ? error.message : "Could not update the habit");
      });
  };

  if (asButton) {
    return (
      <Button variant={done ? "outline" : "default"} className={className} onClick={toggle}>
        {done ? <Undo2 /> : <Check />}
        {done ? "Undo today" : "Mark done today"}
      </Button>
    );
  }

  return (
    <span className={cn("relative z-10 inline-flex items-center gap-2", className)}>
      <TaskCheck done={done} onToggle={toggle} label={done ? `Undo today's ${title}` : `Mark ${title} done today`} />
      <Text as="span" weight="medium" className={done ? "text-success" : "text-warning"}>
        {done ? "Done today" : "Due today"}
      </Text>
    </span>
  );
}
