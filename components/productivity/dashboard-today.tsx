"use client";

import { Button } from "@/components/ui/button";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Plus, Repeat } from "lucide-react";
import { toast } from "sonner";

import { createBoardTaskAction, setBoardTaskDoneAction } from "@/app/actions/board";
import { SWEEP_MS } from "@/components/finance/dashboard-motion";
import { MORPH_MS } from "@/components/ui/chart-motion";
import { CountUp } from "@/components/ui/count-up";
import { Eyebrow, Mono, Text } from "@/components/ui/typography";
import { useDrawOnView } from "@/components/ui/use-draw-on-view";
import type { DashboardTask } from "@/lib/productivity/dashboard";
import { cn } from "@/lib/utils";

import { useDashboardTicks } from "./dashboard-ticks";
import { TaskCheck } from "./task-check";

const BOARD_PATH = "/portal/productivity/board";
/** Rows the checklist shows; the board has the rest. */
const SHOWN = 5;

type DashboardTodayProps = {
  tasks: DashboardTask[];
  today: string;
  /** Where a task added here goes; null on a board with no open column. */
  firstColumnId: string | null;
  carryOverCount: number;
};

/**
 * Today's board as a checklist: tick a task off, untick it, or add one,
 * without opening the board. A tick shows at once — here and on its habit's
 * row, through `DashboardTicks` — and is saved behind it; what the server
 * sends back replaces what was guessed.
 */
export function DashboardToday({
  tasks,
  today,
  firstColumnId,
  carryOverCount,
}: DashboardTodayProps): React.ReactElement {
  const router = useRouter();
  const { tasks: ticks, tick, untick } = useDashboardTicks();
  // Tasks added here and not yet on the list the server sends.
  const serverKey = tasks.map((t) => t.id).join();
  const [local, setLocal] = useState<{ key: string; added: string[] }>({ key: serverKey, added: [] });
  const state = local.key === serverKey ? local : { key: serverKey, added: [] };
  const [draft, setDraft] = useState("");

  const rows = tasks.map((task) => ({ ...task, done: ticks[task.id] ?? task.done }));
  const total = rows.length + state.added.length;
  const done = rows.filter((t) => t.done).length;
  const shown = [...rows.filter((t) => !t.done), ...rows.filter((t) => t.done)].slice(0, SHOWN);
  const hidden = rows.length - shown.length;

  const toggle = (task: DashboardTask, next: boolean): void => {
    tick(task.id, task.roadPathId, next);
    void setBoardTaskDoneAction({ taskId: task.id, done: next })
      .then((result) => {
        if (!result.success) throw new Error(result.error);
        if (result.message) toast.success(result.message);
        router.refresh();
      })
      .catch((error: unknown) => {
        untick(task.id, task.roadPathId);
        toast.error(error instanceof Error && error.message ? error.message : "Could not update the task");
      });
  };

  const add = (): void => {
    const title = draft.trim();
    if (!title || !firstColumnId) return;
    setDraft("");
    setLocal({ ...state, added: [...state.added, title] });
    const drop = (): void =>
      setLocal((current) => {
        const at = current.added.indexOf(title);
        return at === -1 ? current : { ...current, added: current.added.filter((_, i) => i !== at) };
      });
    void createBoardTaskAction({ columnId: firstColumnId, boardDate: today, title })
      .then((result) => {
        if (!result.success) throw new Error(result.error);
        router.refresh();
      })
      .catch((error: unknown) => {
        drop();
        setDraft(title);
        toast.error(error instanceof Error && error.message ? error.message : "Could not add the task");
      });
  };

  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-lg border p-4" aria-labelledby="dash-today">
      <div className="flex items-center gap-3">
        <DayRing done={done} total={total} />
        <div className="flex min-w-0 flex-col">
          <Text asChild weight="medium">
            <h3 id="dash-today">Today’s board</h3>
          </Text>
          <Eyebrow>
            {total === 0 ? (
              "Nothing on it yet"
            ) : done === total ? (
              "Everything is done"
            ) : (
              <>
                <Mono>{done}</Mono> of <Mono>{total}</Mono> done
              </>
            )}
          </Eyebrow>
        </div>
      </div>

      {shown.length + state.added.length > 0 ? (
        <ul className="flex flex-col">
          {shown.map((task) => (
            <li key={task.id} className="flex items-center gap-3 py-1.5">
              <TaskCheck
                done={task.done}
                onToggle={() => toggle(task, !task.done)}
                label={task.done ? `Reopen ${task.title}` : `Finish ${task.title}`}
              />
              <Text
                as="span"
                className={cn(
                  "inline-flex min-w-0 flex-1 items-center gap-1.5 transition-colors",
                  task.done && "text-muted-foreground line-through decoration-muted-foreground/60"
                )}
              >
                {task.isHabit ? (
                  <Repeat className="size-3.5 shrink-0 text-primary" aria-label="Habit" />
                ) : null}
                <span className="truncate">{task.title}</span>
              </Text>
              {!task.done ? (
                <Text as="span" variant="small" className="shrink-0">
                  {task.columnName}
                </Text>
              ) : null}
            </li>
          ))}
          {state.added.map((title, i) => (
            <li key={`added-${i}`} className="flex items-center gap-3 py-1.5 opacity-60">
              <span className="size-5 shrink-0 rounded-full border-2 border-muted-foreground/40" aria-hidden="true" />
              <Text as="span" className="min-w-0 flex-1 truncate">
                {title}
              </Text>
            </li>
          ))}
        </ul>
      ) : null}

      {hidden > 0 ? (
        <Link href={BOARD_PATH} className="text-xs text-muted-foreground hover:underline">
          and <Mono>{hidden}</Mono> more on the board
        </Link>
      ) : null}

      <div className="mt-auto flex flex-col gap-3">
        {firstColumnId ? (
          <form
            className="flex items-center gap-3 border-t pt-3 focus-within:border-primary"
            onSubmit={(event) => {
              event.preventDefault();
              add();
            }}
          >
            <Plus className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              maxLength={200}
              placeholder="Add a task for today"
              aria-label="Add a task for today"
              // 16px on a phone: anything smaller and iOS zooms the page in.
              className="h-9 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:pointer-fine:text-sm"
            />
            {draft.trim() ? (
              <Button type="submit" variant="ghost" size="xs" className="shrink-0 text-primary">
                Add
              </Button>
            ) : null}
          </form>
        ) : null}
        {carryOverCount > 0 ? (
          <Link
            href={BOARD_PATH}
            className="relative self-start text-sm font-medium text-warning underline-offset-4 hover:underline pointer-coarse:after:absolute pointer-coarse:after:-inset-2"
          >
            {carryOverCount} unfinished from earlier days — review
          </Link>
        ) : null}
      </div>
    </section>
  );
}

const RING = 40;
const STROKE = 4;
const RADIUS = (RING - STROKE) / 2;
const LENGTH = 2 * Math.PI * RADIUS;

/**
 * The day's share done as a ring that closes into a tick. It draws round from
 * empty when it is first seen, its figure counting with it, and closes into
 * the tick as the arc meets itself; a tick later moves it in the charts'
 * short beat, and the tick pops once that move has landed.
 */
export function DayRing({ done, total }: { done: number; total: number }): React.ReactElement {
  const { ref, waiting } = useDrawOnView<HTMLSpanElement>();
  const [arrived, setArrived] = useState(false);
  useEffect(() => {
    if (waiting) return;
    const settle = window.setTimeout(() => setArrived(true), SWEEP_MS);
    return () => window.clearTimeout(settle);
  }, [waiting]);
  const share = total > 0 ? done / total : 0;
  const all = total > 0 && done === total;
  return (
    <span
      ref={ref}
      data-draw={waiting ? "wait" : undefined}
      className="relative grid size-10 shrink-0 place-items-center"
      aria-hidden="true"
    >
      <svg viewBox={`0 0 ${RING} ${RING}`} className="absolute inset-0 -rotate-90">
        <circle cx={RING / 2} cy={RING / 2} r={RADIUS} fill="none" strokeWidth={STROKE} className="stroke-muted" />
        <circle
          data-slot="day-ring-arc"
          cx={RING / 2}
          cy={RING / 2}
          r={RADIUS}
          fill="none"
          strokeWidth={STROKE}
          // A round cap paints a dot even on an empty dash.
          strokeLinecap={share > 0 ? "round" : "butt"}
          strokeDasharray={LENGTH}
          strokeDashoffset={LENGTH * (1 - share)}
          style={{ "--chart-arc": LENGTH } as React.CSSProperties}
          className={cn(
            "chart-arc transition-[stroke-dashoffset,stroke] duration-420 ease-(--ease-emphasized) motion-reduce:transition-none",
            all ? "stroke-success" : "stroke-primary-fill"
          )}
        />
      </svg>
      {all ? (
        <DoneTick arrived={arrived} className="size-4 text-success" />
      ) : (
        <Mono className="text-2xs font-medium text-muted-foreground">
          <CountUp value={share * 100} seen={!waiting} format={(n) => `${Math.round(n)}%`} className="text-center" />
        </Mono>
      )}
    </span>
  );
}

/**
 * The tick that pops when the last task is done. Its delay is fixed when it
 * appears: on a day that loads already done it waits for the arrival
 * (SWEEP_MS), after a live tick only for the move (MORPH_MS). Read live, the
 * delay would shrink mid-wait at SWEEP_MS and end the pop before it played.
 */
function DoneTick({ arrived, className, ...props }: { arrived: boolean } & React.ComponentProps<typeof Check>): React.ReactElement {
  const [at] = useState(() => (arrived ? MORPH_MS : SWEEP_MS));
  return (
    <Check
      {...props}
      className={cn("chart-pop", className)}
      strokeWidth={3}
      style={{ "--chart-at": `${at}ms` } as React.CSSProperties}
    />
  );
}
