"use client";

import { memo } from "react";
import { GripVertical, MoreHorizontal, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Heading, Mono, Text } from "@/components/ui/typography";
import { dayEntriesLabel, type DayEntry, type DragPayload } from "@/lib/finance/plan-calendar-model";
import { cn } from "@/lib/utils";
import { formatDay } from "@/lib/utils/date";
import {
  formatCurrency,
  formatSignedCurrency,
  moneySign,
} from "@/lib/utils/format";
import type { OverrideSide } from "@/types/finance";

const DND_MIME = "application/x-allstars-finance-entry";

type CalendarCellProps = {
  day: Date;
  isoKey: string;
  entries: DayEntry[];
  muted: boolean;
  isCurrent: boolean;
  /** True on the confirmation-day anchor (clamped to month-end). */
  isAnchor: boolean;
  isExpanded: boolean;
  /** The day whose entries the narrow calendar lists under the month. */
  isSelected: boolean;
  isDragOver: boolean;
  onSelect: (key: string) => void;
  // Every handler takes the cell's key (or the entry) rather than being bound
  // per cell, so the parent can hand the same functions to all ~42 cells.
  onToggleExpand: (key: string) => void;
  onAdd: (side: "income" | "expense", key: string) => void;
  onEditEntry: (entry: DayEntry) => void;
  onSkipMonth: (entry: DayEntry, key: string) => void;
  onResetMonth: (entry: DayEntry, key: string) => void;
  onDropEntry: (key: string, payload: DragPayload) => void;
  onDragEnterCell: (key: string) => void;
  onDragLeaveCell: (key: string) => void;
};

/**
 * One day. The cell itself is not interactive: everything it does lives on a
 * real button inside it (add, each entry, its menu, "+N more"), so nothing
 * interactive is nested in anything else and all of it is keyboard-reachable.
 */
export const CalendarCell = memo(function CalendarCell({
  day,
  isoKey,
  entries,
  muted,
  isCurrent,
  isAnchor,
  isExpanded,
  isSelected,
  isDragOver,
  onSelect,
  onToggleExpand,
  onAdd,
  onEditEntry,
  onSkipMonth,
  onResetMonth,
  onDropEntry,
  onDragEnterCell,
  onDragLeaveCell,
}: CalendarCellProps) {
  // Collapsed, a day shows its one entry, or ONE summary chip for several
  // ("3 entries" and the day's net): two chips side by side made the busy
  // weeks twice as tall as the rest. Expanded, every entry, scrolling.
  const visible = isExpanded || entries.length === 1 ? entries : [];
  const extra = isExpanded ? 0 : entries.length - visible.length;
  const dayTotals = sumBySide(entries);
  const dayNet = dayTotals.income - dayTotals.expense - dayTotals.debt;
  const dayLabel = formatDay(day);

  // Native HTML5 drop handlers — onDragOver must preventDefault to make the
  // cell a valid drop target, otherwise onDrop never fires.
  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes(DND_MIME)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    const raw = e.dataTransfer.getData(DND_MIME);
    if (!raw) return;
    e.preventDefault();
    try {
      const payload = JSON.parse(raw) as DragPayload;
      onDropEntry(isoKey, payload);
    } catch {
      // bad payload, ignore
    }
  };

  return (
    <div
      onDragOver={handleDragOver}
      onDragEnter={() => onDragEnterCell(isoKey)}
      onDragLeave={(e) => {
        // Only fire leave when we actually leave the cell (not when crossing
        // into a child element). currentTarget contains the cell; relatedTarget
        // is where the cursor is going.
        const next = e.relatedTarget as Node | null;
        if (next && e.currentTarget.contains(next)) return;
        onDragLeaveCell(isoKey);
      }}
      onDrop={handleDrop}
      className={cn(
        "group relative flex min-w-0 flex-col rounded-xl text-xs transition-[min-height,box-shadow,border-color,background-color] duration-200 ease-out @2xl/cal:rounded-md @2xl/cal:border @2xl/cal:p-1.5",
        muted ? "text-muted-foreground/60 @2xl/cal:bg-muted/30" : "@2xl/cal:bg-card",
        isAnchor && !muted && "bg-warning/10 @2xl/cal:border-warning/60 @2xl/cal:bg-warning/10",
        isSelected && "@max-2xl/cal:bg-primary/10 @max-2xl/cal:ring-1 @max-2xl/cal:ring-primary/40",
        // Ring only: the cell's own border already draws the edge.
        isDragOver && "bg-primary/5 ring-1 ring-primary/50 @2xl/cal:bg-primary/5",
        isExpanded ? "@2xl/cal:min-h-80" : "@2xl/cal:min-h-20"
      )}
      data-date={isoKey}
    >
      {/* Narrow calendar: the whole day is one target. It picks the day, and
          the list under the month shows what is on it; a dot per kind of
          entry says there is something to look at. */}
      <button
        type="button"
        aria-pressed={isSelected}
        aria-label={`${dayLabel}${isCurrent ? " (today)" : ""}${isAnchor ? " (confirmation day)" : ""}, ${dayEntriesLabel(entries)}`}
        onClick={() => onSelect(isoKey)}
        className="flex min-h-12 w-full cursor-pointer flex-col items-center gap-1 rounded-xl py-1.5 outline-none focus-visible:ring-2 focus-visible:ring-ring @2xl/cal:hidden"
      >
        <span className={dayNumberClass(isCurrent)}>{day.getDate()}</span>
        <span aria-hidden="true" className="flex h-1.5 items-center gap-0.5">
          {dayTotals.income > 0 && <span className="size-1.5 rounded-full bg-success" />}
          {dayTotals.expense > 0 && <span className="size-1.5 rounded-full bg-warning" />}
          {dayTotals.debt > 0 && <span className="size-1.5 rounded-full bg-destructive" />}
        </span>
      </button>

      <div className="mb-0.5 hidden items-center justify-between @2xl/cal:flex">
        {/* Today's date number lives inside a filled pill (Google / Apple
            calendar pattern) so it pops out from a quick scan. Other days
            stay as flat numerals. Colour is not the only signal: the markers
            are spelled out for screen readers. */}
        <span
          aria-current={isCurrent ? "date" : undefined}
          // Visibility last: tailwind-merge keeps the later display class, and
          // today's pill carries its own inline-flex.
          className={cn(dayNumberClass(isCurrent), "inline-flex")}
        >
          {day.getDate()}
          {isCurrent && <span className="sr-only"> (today)</span>}
          {isAnchor && <span className="sr-only"> (confirmation day)</span>}
        </span>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={`Add entry on ${dayLabel}`}
              className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100 pointer-coarse:opacity-100"
            >
              <Plus />
            </Button>
          </DropdownMenuTrigger>
          <AddEntryMenuContent isoKey={isoKey} onAdd={onAdd} />
        </DropdownMenu>
      </div>

      <ul
        className={cn(
          "hidden flex-col gap-1 @2xl/cal:flex",
          isExpanded && "max-h-65 overflow-y-auto pr-0.5"
        )}
      >
        {visible.map((entry) => (
          <EntryChip
            key={`${entry.side}-${entry.id}`}
            entry={entry}
            dayKey={isoKey}
            onEdit={onEditEntry}
            onSkipMonth={onSkipMonth}
            onResetMonth={onResetMonth}
          />
        ))}
        {extra > 0 && (
          <li>
            <Tooltip delayDuration={500}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-expanded={false}
                  aria-label={`Show the ${extra} entries on ${dayLabel}`}
                  onClick={() => onToggleExpand(isoKey)}
                  className="flex w-full min-w-0 cursor-pointer flex-col rounded bg-muted p-1 text-left text-2xs outline-none hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="truncate font-medium leading-tight">
                    {extra} entries
                  </span>
                  <Mono
                    className={cn(
                      "truncate leading-tight",
                      moneySign(dayNet) >= 0 ? "text-success" : "text-destructive"
                    )}
                  >
                    {formatSignedCurrency(dayNet)}
                  </Mono>
                </button>
              </TooltipTrigger>
              <TooltipContent side="top" sideOffset={10} className="max-w-xs">
                <DayEntriesTooltipBody entries={entries} />
              </TooltipContent>
            </Tooltip>
          </li>
        )}
        {isExpanded && (
          <li>
            <button
              type="button"
              aria-expanded
              aria-label={`Show fewer on ${dayLabel}`}
              onClick={() => onToggleExpand(isoKey)}
              className="w-full cursor-pointer rounded px-1 text-left text-2xs text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              Show less
            </button>
          </li>
        )}
      </ul>
    </div>
  );
});

function dayNumberClass(isCurrent: boolean): string {
  return isCurrent
    ? "inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary-fill px-1 tabular-nums text-2xs font-semibold text-primary-foreground"
    : "px-1 py-0.5 tabular-nums text-2xs";
}

function AddEntryMenuContent({
  isoKey,
  onAdd,
}: {
  isoKey: string;
  onAdd: (side: "income" | "expense", key: string) => void;
}) {
  return (
    <DropdownMenuContent align="end" className="w-44">
      <DropdownMenuItem onSelect={() => onAdd("income", isoKey)}>
        <span aria-hidden="true" className="inline-block size-2 rounded-full bg-success" />
        Add income
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => onAdd("expense", isoKey)}>
        <span aria-hidden="true" className="inline-block size-2 rounded-full bg-warning" />
        Add expense
      </DropdownMenuItem>
    </DropdownMenuContent>
  );
}

function EntryChip({
  entry,
  dayKey,
  onEdit,
  onSkipMonth,
  onResetMonth,
}: {
  entry: DayEntry;
  dayKey: string;
  onEdit: (entry: DayEntry) => void;
  onSkipMonth: (entry: DayEntry, key: string) => void;
  onResetMonth: (entry: DayEntry, key: string) => void;
}) {
  // Only the grip is draggable. The name/amount is the edit button — that's
  // the disambiguation: drag from the dots, click the entry to edit.
  const handleDragStart = (e: React.DragEvent<HTMLSpanElement>) => {
    const payload: DragPayload = {
      id: entry.id,
      side: entry.side,
      sourceDate: dayKey,
      cadenceMonth: entry.cadenceMonth,
    };
    e.dataTransfer.setData(DND_MIME, JSON.stringify(payload));
    e.dataTransfer.effectAllowed = "move";
  };

  const menuItems = (
    <EntryMenuItems entry={entry} dayKey={dayKey} onEdit={onEdit} onSkipMonth={onSkipMonth} onResetMonth={onResetMonth} />
  );

  return (
    <li className={cn("group/entry relative min-w-0 rounded text-2xs", chipPalette(entry.side))}>
      <div className="flex items-stretch gap-1">
        {/* Pointer-only affordance: the keyboard path to moving an entry is
            "Edit full entry", so the grip stays out of the accessibility tree. */}
        <span
          draggable
          onDragStart={handleDragStart}
          aria-hidden="true"
          className="flex shrink-0 cursor-grab items-center pl-1 pr-0.5 opacity-50 transition-opacity hover:opacity-100 active:cursor-grabbing"
        >
          <GripVertical className="size-3" />
        </span>
        <button
          type="button"
          onClick={() => onEdit(entry)}
          className="flex min-w-0 flex-1 cursor-pointer flex-col gap-0 rounded py-1 pr-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-current pointer-coarse:pr-6"
        >
          <span className="truncate text-2xs font-medium leading-tight">
            {entry.name}
          </span>
          <span className="truncate text-2xs tabular-nums leading-tight opacity-90">
            {formatCurrency(entry.amount)}
          </span>
        </button>
        {/* Floats over the chip's right edge instead of reserving a column:
            the reserved 24px cut every name to a few letters ("Groceri…"). */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={`More actions for ${entry.name}`}
              className="absolute top-1/2 right-0.5 -translate-y-1/2 bg-card text-current opacity-0 shadow-xs aria-expanded:bg-card focus-visible:opacity-100 group-hover/entry:opacity-100 data-[state=open]:opacity-100 pointer-coarse:opacity-100"
            >
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">{menuItems}</DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}

type EntryActions = {
  onEdit: (entry: DayEntry) => void;
  onSkipMonth: (entry: DayEntry, key: string) => void;
  onResetMonth: (entry: DayEntry, key: string) => void;
};

function EntryMenuItems({
  entry,
  dayKey,
  onEdit,
  onSkipMonth,
  onResetMonth,
}: EntryActions & { entry: DayEntry; dayKey: string }): React.ReactElement {
  return (
    <>
      <DropdownMenuItem onSelect={() => onEdit(entry)}>Edit full entry</DropdownMenuItem>
      {entry.kind === "recurring" && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => onSkipMonth(entry, dayKey)}>Skip this month</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onResetMonth(entry, dayKey)}>
            Clear this month&apos;s override
          </DropdownMenuItem>
        </>
      )}
    </>
  );
}

const SIDE_DOT: Record<OverrideSide, string> = {
  income: "bg-success",
  expense: "bg-warning",
  debt: "bg-destructive",
};

/**
 * The picked day, written out: what a narrow calendar shows instead of
 * squeezing names and amounts into its cells. Every entry is a full-width
 * row that opens the same actions as its chip on a wide calendar.
 */
export function DayAgenda({
  isoKey,
  entries,
  onAdd,
  onEdit,
  onSkipMonth,
  onResetMonth,
}: EntryActions & {
  isoKey: string;
  entries: DayEntry[];
  onAdd: (side: "income" | "expense", key: string) => void;
}): React.ReactElement {
  const totals = sumBySide(entries);
  const net = totals.income - totals.expense - totals.debt;

  return (
    <section aria-label="Entries on the selected day" className="flex flex-col gap-2 border-t pt-3 @2xl/cal:hidden">
      <div className="flex items-baseline justify-between gap-3 px-1">
        <Heading level="h6" as="h3" aria-live="polite">
          {formatDay(isoKey)}
        </Heading>
        {entries.length > 0 && (
          <Mono className={cn("text-sm", moneySign(net) >= 0 ? "text-success" : "text-destructive")}>
            {formatSignedCurrency(net)}
          </Mono>
        )}
      </div>

      {entries.length === 0 ? (
        <Text variant="small" className="px-1">
          Nothing planned on this day.
        </Text>
      ) : (
        <ul className="flex flex-col">
          {entries.map((entry) => (
            <li key={`${entry.side}-${entry.id}`}>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg px-1 text-left text-sm outline-none hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", SIDE_DOT[entry.side])} />
                    <span className="min-w-0 flex-1 truncate font-medium">{entry.name}</span>
                    <Mono className={entry.side === "income" ? "text-success" : undefined}>
                      {entry.side === "income" ? "+" : "-"}
                      {formatCurrency(entry.amount)}
                    </Mono>
                    <MoreHorizontal aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <EntryMenuItems
                    entry={entry}
                    dayKey={isoKey}
                    onEdit={onEdit}
                    onSkipMonth={onSkipMonth}
                    onResetMonth={onResetMonth}
                  />
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          ))}
        </ul>
      )}

      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" onClick={() => onAdd("income", isoKey)}>
          <Plus />
          Income
        </Button>
        <Button variant="outline" onClick={() => onAdd("expense", isoKey)}>
          <Plus />
          Expense
        </Button>
      </div>
    </section>
  );
}

function chipPalette(side: OverrideSide): string {
  return side === "income"
    ? "bg-success/10 text-success"
    : side === "expense"
      ? "bg-warning/10 text-warning"
      : "bg-destructive/10 text-destructive";
}

// The entries behind a day's summary chip, plus a per-side / net total for
// the day: a one-glance answer to "is this day positive or negative?"
// without expanding the cell.
function DayEntriesTooltipBody({ entries }: { entries: DayEntry[] }) {
  const totals = sumBySide(entries);
  const net = totals.income - totals.expense - totals.debt;

  return (
    <div className="flex flex-col gap-2">
      <div className="text-2xs opacity-80">{entries.length} entries on this day</div>
      <ul className="flex flex-col gap-0.5 text-2xs">
        {entries.map((e) => (
          <li
            key={`${e.side}-${e.id}`}
            className="flex items-center justify-between gap-3"
          >
            <span className="flex min-w-0 items-center gap-1">
              <span
                className={cn(
                  "inline-block size-1.5 shrink-0 rounded-full",
                  e.side === "income"
                    ? "bg-success"
                    : e.side === "expense"
                      ? "bg-warning"
                      : "bg-destructive"
                )}
                aria-hidden
              />
              <span className="truncate">{e.name}</span>
            </span>
            <Mono className="opacity-90">
              {formatCurrency(e.amount)}
            </Mono>
          </li>
        ))}
      </ul>

      <div className="flex flex-col gap-0.5 border-t border-background/20 pt-1.5 text-2xs">
        <div className="text-2xs opacity-60">
          Day total
        </div>
        {totals.income > 0 && (
          <TotalRow label="Income" amount={totals.income} sign="+" color="text-success" />
        )}
        {totals.expense > 0 && (
          <TotalRow label="Expense" amount={totals.expense} sign="-" color="text-warning" />
        )}
        {totals.debt > 0 && (
          <TotalRow label="Debt" amount={totals.debt} sign="-" color="text-destructive" />
        )}
        <div className="flex items-baseline justify-between gap-3 border-t border-background/20 pt-1 font-semibold">
          <span>Net</span>
          <Mono className={moneySign(net) >= 0 ? "text-success" : "text-destructive"}>
            {formatSignedCurrency(net)}
          </Mono>
        </div>
      </div>

      <div className="text-2xs italic opacity-60">Click to expand</div>
    </div>
  );
}

function TotalRow({
  label,
  amount,
  sign,
  color,
}: {
  label: string;
  amount: number;
  // ASCII "-", the sign `formatCurrency` prints, so every figure in the
  // module carries the same glyph.
  sign: "+" | "-";
  color: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="opacity-80">{label}</span>
      <Mono className={color}>
        {sign}
        {formatCurrency(amount)}
      </Mono>
    </div>
  );
}

function sumBySide(entries: DayEntry[]): {
  income: number;
  expense: number;
  debt: number;
} {
  let income = 0;
  let expense = 0;
  let debt = 0;
  for (const e of entries) {
    if (e.side === "income") income += e.amount;
    else if (e.side === "expense") expense += e.amount;
    else debt += e.amount;
  }
  return { income, expense, debt };
}
