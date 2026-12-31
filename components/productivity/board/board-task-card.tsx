"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Button } from "@/components/ui/button";
import { Heading, Mono, Text } from "@/components/ui/typography";
import { GripVertical, MoreHorizontal, Calendar, Repeat } from "lucide-react";
import { ConfirmAction } from "@/components/ui/confirm-action";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TaskCheck } from "../task-check";
import { preloadOn } from "@/components/ui/deferred";
import { loadTaskDialog, TaskDialog } from "./lazy-dialogs";
import { dayKey, dueTone, formatDueDay, type DueTone } from "./due-date";
import type { BoardColumn, BoardTask, TaskPriority } from "@/types";
import type { CreateBoardTaskData } from "@/schemas/board";
import { cn } from "@/lib/utils";

type BoardTaskCardProps = {
  task: BoardTask;
  isOverlay?: boolean;
  /** Every column, so the edit form can move the task. */
  columns?: BoardColumn[];
  /** The reader's IANA zone — due dates are days in it. */
  timeZone?: string;
  /** Today in that zone (`YYYY-MM-DD`), from the server so both renders agree. */
  today?: string;
  /** The task sits in the Done column: a past due date is not a warning. */
  isDone?: boolean;
  /** The day's board the card is on. */
  day?: string;
  onDelete?: (taskId: string) => Promise<void>;
  onUpdate?: (taskId: string, data: CreateBoardTaskData) => Promise<string | undefined>;
  /** The card's check: finish the task, or reopen a finished one. */
  onToggleDone?: (taskId: string) => void;
  /** On an earlier day's board: put this open task on today's. */
  onMoveToToday?: (taskId: string) => Promise<void>;
  /** Puts the task at the end of another column: the way to move it without dragging. */
  onMoveToColumn?: (taskId: string, columnId: string) => void;
};

const PRIORITY_STYLES: Record<TaskPriority, { bar: string; label: string; tone: string }> = {
  low: { bar: "bg-success", label: "Low", tone: "text-success" },
  medium: { bar: "bg-warning", label: "Medium", tone: "text-warning" },
  high: { bar: "bg-destructive", label: "High", tone: "text-destructive" },
};

const DUE_STYLES: Record<DueTone, { tone: string; prefix: string | null }> = {
  overdue: { tone: "font-medium text-destructive", prefix: "Overdue" },
  today: { tone: "font-medium text-warning", prefix: "Today" },
  tomorrow: { tone: "text-muted-foreground", prefix: "Tomorrow" },
  later: { tone: "text-muted-foreground", prefix: null },
};

export function BoardTaskCard({
  task,
  isOverlay,
  columns = [],
  timeZone,
  today,
  isDone = false,
  day,
  onDelete,
  onUpdate,
  onToggleDone,
  onMoveToToday,
  onMoveToColumn,
}: BoardTaskCardProps): React.ReactElement {
  const [editing, setEditing] = useState(false);
  // A board holds dozens of cards and each dialog carries a form: it mounts
  // on the first edit and stays, so closing it still animates.
  const [editorMounted, setEditorMounted] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: task.id,
    disabled: isOverlay,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const priorityStyle = task.priority ? PRIORITY_STYLES[task.priority] : null;
  // A habit's task counts for its own day, so it never moves to another.
  const canMoveToToday = onMoveToToday !== undefined && task.roadPathId === null;
  const isOptimistic = task.id.startsWith("temp-");

  const due = task.dueDate
    ? {
        label: formatDueDay(task.dueDate, timeZone),
        ...DUE_STYLES[
          today && !isDone ? dueTone(dayKey(task.dueDate, timeZone), today) : "later"
        ],
      }
    : null;

  return (
    // Only the grip drags. With the whole card as the drag button, the card
    // was a `role="button"` that contained the options button, and a keyboard
    // user had no way to pick one without the other.
    //
    // The grip is a column of its own, so the title, the description and the
    // meta line all start at the same edge. With the grip inline before the
    // title, the title sat 18px to the right of everything under it.
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        "group relative flex gap-1 rounded-lg bg-card py-3 pr-2 pl-2 ring-1 ring-foreground/5 transition-colors",
        isDragging && "opacity-40",
        isOverlay && "shadow-lg ring-1 ring-primary/30",
        isOptimistic && "opacity-70"
      )}
    >
      {priorityStyle ? (
        <span
          className={cn("absolute left-0 top-2 bottom-2 w-1 rounded-r-full", priorityStyle.bar)}
          aria-hidden="true"
        />
      ) : null}

      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`Drag ${task.title}`}
        className={cn(
          // The coarse margin keeps its touch area clear of the check's.
          "relative mt-0.5 h-5 shrink-0 pointer-coarse:mr-3.5 cursor-grab touch-none self-start rounded-sm pointer-coarse:after:absolute pointer-coarse:after:-inset-x-2.5 pointer-coarse:after:-inset-y-2 text-muted-foreground/60 opacity-60 transition hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 active:cursor-grabbing sm:pointer-fine:opacity-0 sm:pointer-fine:group-hover:opacity-100",
          isOverlay && "cursor-grabbing opacity-100 sm:pointer-fine:opacity-100"
        )}
      >
        <GripVertical className="size-4" aria-hidden="true" />
      </button>

      {onToggleDone || isOverlay ? (
        <TaskCheck
          done={isDone}
          onToggle={() => onToggleDone?.(task.id)}
          label={isDone ? `Reopen ${task.title}` : `Finish ${task.title}`}
          disabled={isOptimistic}
          className="mt-0.5 mr-1"
        />
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex items-start justify-between gap-2">
          <Heading
            level="h6"
            as="h3"
            className={cn(
              "min-w-0 break-words sm:text-sm",
              isDone && "text-muted-foreground line-through decoration-muted-foreground/60"
            )}
          >
            {task.title}
          </Heading>
          {onDelete ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  ref={menuButton}
                  variant="ghost"
                  size="icon-sm"
                  className="-my-1.5 shrink-0 text-muted-foreground/60 opacity-60 transition hover:text-foreground focus-visible:opacity-100 data-[state=open]:opacity-100 sm:-my-0.5 sm:size-6 sm:pointer-fine:opacity-0 sm:pointer-fine:group-hover:opacity-100"
                  aria-label={`Options for ${task.title}`}
                  {...preloadOn(loadTaskDialog)}
                >
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {onUpdate ? (
                  <DropdownMenuItem
                    onSelect={() => {
                      setEditorMounted(true);
                      setEditing(true);
                    }}
                  >
                    Edit task
                  </DropdownMenuItem>
                ) : null}
                {canMoveToToday ? (
                  <DropdownMenuItem onSelect={() => void onMoveToToday(task.id)}>
                    Move to today
                  </DropdownMenuItem>
                ) : null}
                {onMoveToColumn
                  ? (columns ?? [])
                      .filter((column) => column.id !== task.columnId)
                      .map((column) => (
                        <DropdownMenuItem key={column.id} onSelect={() => onMoveToColumn(task.id, column.id)}>
                          Move to {column.name}
                        </DropdownMenuItem>
                      ))
                  : null}
                <DropdownMenuItem variant="destructive" onSelect={() => setConfirmingDelete(true)}>
                  Delete task
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>

        {task.description ? (
          <Text variant="small" className="line-clamp-2 break-words">
            {task.description}
          </Text>
        ) : null}

        {priorityStyle || due || task.roadPathId ? (
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs">
            {task.roadPathId ? (
              <Link
                href={`/portal/productivity/road-paths?path=${task.roadPathId}`}
                className="inline-flex items-center gap-1 rounded-sm font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                <Repeat className="size-3" aria-hidden="true" />
                Habit
              </Link>
            ) : null}
            {priorityStyle ? (
              <span className={cn("inline-flex items-center gap-1 font-medium", priorityStyle.tone)}>
                <span className={cn("size-1.5 rounded-full", priorityStyle.bar)} aria-hidden="true" />
                {priorityStyle.label}
              </span>
            ) : null}
            {due ? (
              <span className={cn("inline-flex items-center gap-1", due.tone)}>
                <Calendar className="size-3" aria-hidden="true" />
                {due.prefix ? <span>{due.prefix} ·</span> : <span className="sr-only">Due</span>}
                <Mono>{due.label}</Mono>
              </span>
            ) : null}
          </div>
        ) : null}
      </div>

      {onUpdate && editorMounted ? (
        <TaskDialog
          columns={columns}
          day={day ?? task.boardDate}
          task={task}
          open={editing}
          onOpenChange={setEditing}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            menuButton.current?.focus();
          }}
          onSubmit={(data) => onUpdate(task.id, data)}
        />
      ) : null}

      {onDelete ? (
        // The column asks before it deletes; a card went at the first click
        // with no way back.
        <ConfirmAction
          open={confirmingDelete}
          onOpenChange={setConfirmingDelete}
          title={<>Delete “{task.title}”?</>}
          // Optimistic: the card leaves at once and a failure puts it back
          // with a toast.
          onConfirm={() => onDelete(task.id)}
        />
      ) : null}
    </div>
  );
}
