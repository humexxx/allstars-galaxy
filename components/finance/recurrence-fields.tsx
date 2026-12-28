"use client";

import { useCallback, useId, useState } from "react";
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Field,
  FieldDescription,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
} from "@/components/ui/input-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Text } from "@/components/ui/typography";
import { cn } from "@/lib/utils";
import { dateFromDay } from "@/lib/utils/date";
import type { RecurrenceType } from "@/types/finance";

/** The recurrence as the form holds it: the day is the text being typed. */
export type RecurrenceValue = {
  recurrenceType: RecurrenceType;
  dayOfMonth: string;
  weekOfMonth: number | null;
  dayOfWeek: number | null;
  intervalMonths: number | null;
  recurrenceStart: string | null;
};

type RecurrenceInitial = Partial<
  Omit<RecurrenceValue, "dayOfMonth"> & { dayOfMonth: number | null }
>;

/** The day a form saves (1–31), or null for anything else typed. */
export function parseDayOfMonth(text: string): number | null {
  const dom = parseInt(text, 10);
  return Number.isFinite(dom) && dom >= 1 && dom <= 31 ? dom : null;
}

export function useRecurrence(initial?: RecurrenceInitial): {
  value: RecurrenceValue;
  set: (patch: Partial<RecurrenceValue>) => void;
} {
  const [value, setValue] = useState<RecurrenceValue>(() => ({
    recurrenceType: initial?.recurrenceType ?? "monthly_day",
    dayOfMonth: initial?.dayOfMonth != null ? String(initial.dayOfMonth) : "1",
    weekOfMonth: initial?.weekOfMonth ?? null,
    dayOfWeek: initial?.dayOfWeek ?? null,
    intervalMonths: initial?.intervalMonths ?? null,
    recurrenceStart: initial?.recurrenceStart ?? null,
  }));
  const set = useCallback(
    (patch: Partial<RecurrenceValue>) => setValue((prev) => ({ ...prev, ...patch })),
    []
  );
  return { value, set };
}

const WEEKDAYS: Array<{ value: number; label: string }> = [
  { value: 0, label: "Sunday" },
  { value: 1, label: "Monday" },
  { value: 2, label: "Tuesday" },
  { value: 3, label: "Wednesday" },
  { value: 4, label: "Thursday" },
  { value: 5, label: "Friday" },
  { value: 6, label: "Saturday" },
];

// "Last" maps to DB value 5 — the projection / calendar logic treats 5 as
// "Nth if it exists, otherwise the last occurrence", which is exactly what
// "last Friday of the month" means. Labelled plainly here so users don't have
// to puzzle out the "5th / last" alias.
const WEEK_OF_MONTH: Array<{ value: number; label: string }> = [
  { value: 1, label: "1st" },
  { value: 2, label: "2nd" },
  { value: 3, label: "3rd" },
  { value: 4, label: "4th" },
  { value: 5, label: "Last" },
];

type RecurrenceFieldsProps = {
  value: RecurrenceValue;
  onChange: (patch: Partial<RecurrenceValue>) => void;
  domInputId: string;
  /** Word used in helper copy — "income", "expense", or "debt payment". */
  noun: string;
};

// Recurrence selector + the type-specific fields underneath. The debt form
// embeds it directly (debts are always recurring, so they skip the kind radio).
export function RecurrenceFields({
  value,
  onChange,
  domInputId,
  noun,
}: RecurrenceFieldsProps): React.ReactElement {
  const { recurrenceType, dayOfMonth, weekOfMonth, dayOfWeek, intervalMonths, recurrenceStart } =
    value;
  const repeatsId = useId();
  const firstMonthId = useId();

  return (
    <div className="flex flex-col gap-3">
      <Field className="gap-2">
        <FieldLabel htmlFor={repeatsId}>Repeats</FieldLabel>
        <Select
          value={recurrenceType}
          onValueChange={(v) => onChange({ recurrenceType: v as RecurrenceType })}
        >
          <SelectTrigger id={repeatsId}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="monthly_day">Every month on a day</SelectItem>
            <SelectItem value="monthly_weekday">
              Every month on the Nth weekday
            </SelectItem>
            <SelectItem value="every_n_months">Every N months</SelectItem>
          </SelectContent>
        </Select>
      </Field>

      {recurrenceType === "monthly_day" && (
        <Field className="gap-2">
          <FieldLabel htmlFor={domInputId}>Day of month</FieldLabel>
          <Input
            id={domInputId}
            value={dayOfMonth}
            onChange={(e) => onChange({ dayOfMonth: e.target.value })}
            inputMode="numeric"
            placeholder="1"
          />
          <FieldDescription>
            {/* One string: the JSX transform dropped the space after {noun}
                when the sentence ran onto a second line ("incomehits"). */}
            {`When in the month this ${noun} hits (1–31). Day 31 clamps to the last day of months that don't have it.`}
          </FieldDescription>
        </Field>
      )}

      {recurrenceType === "monthly_weekday" && (
        <FieldSet className="gap-2">
          <FieldLegend variant="label" className="mb-2">
            Occurs on the
          </FieldLegend>
          {/* Inline-sentence layout: "the [Last] [Friday] of every month" so
              the relationship between the two selects is obvious without
              separate labels. Wraps to two lines on narrow widths. */}
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Select
              value={weekOfMonth != null ? String(weekOfMonth) : ""}
              onValueChange={(v) => onChange({ weekOfMonth: parseInt(v, 10) })}
            >
              <SelectTrigger className="w-28" aria-label="Week of the month">
                <SelectValue placeholder="Pick" />
              </SelectTrigger>
              <SelectContent>
                {WEEK_OF_MONTH.map((w) => (
                  <SelectItem key={w.value} value={String(w.value)}>
                    {w.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={dayOfWeek != null ? String(dayOfWeek) : ""}
              onValueChange={(v) => onChange({ dayOfWeek: parseInt(v, 10) })}
            >
              <SelectTrigger className="w-36" aria-label="Weekday">
                <SelectValue placeholder="Pick day" />
              </SelectTrigger>
              <SelectContent>
                {WEEKDAYS.map((d) => (
                  <SelectItem key={d.value} value={String(d.value)}>
                    {d.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Text variant="muted" as="span">of every month</Text>
          </div>
          <FieldDescription>
            Pick <strong>Last</strong> to always use the last occurrence of the
            chosen weekday (handles months that have only four).
          </FieldDescription>
        </FieldSet>
      )}

      {recurrenceType === "every_n_months" && (
        <div className="flex flex-col gap-3">
          <FieldSet className="gap-2">
            <FieldLegend variant="label" className="mb-2">
              Occurs
            </FieldLegend>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Text variant="muted" as="span">Every</Text>
              <Input
                value={intervalMonths != null ? String(intervalMonths) : ""}
                onChange={(e) => {
                  const n = parseInt(e.target.value, 10);
                  onChange({
                    intervalMonths: Number.isFinite(n) && n >= 1 && n <= 12 ? n : null,
                  });
                }}
                inputMode="numeric"
                placeholder="3"
                className="w-16 text-center"
                aria-label="Interval in months"
              />
              <Text variant="muted" as="span">months on day</Text>
              <Input
                id={domInputId}
                value={dayOfMonth}
                onChange={(e) => onChange({ dayOfMonth: e.target.value })}
                inputMode="numeric"
                placeholder="1"
                className="w-16 text-center"
                aria-label="Day of month"
              />
            </div>
            <FieldDescription>
              Interval is 1–12 months. Day clamps to the last day in shorter
              months.
            </FieldDescription>
          </FieldSet>
          <Field className="gap-2">
            <FieldLabel htmlFor={firstMonthId}>First month</FieldLabel>
            <MonthPicker
              id={firstMonthId}
              value={recurrenceStart}
              onChange={(month) => onChange({ recurrenceStart: month })}
              placeholder="Plan start"
              clearable
            />
            <FieldDescription>
              The month the cycle first lands on. Leave empty to anchor to the
              plan&apos;s start month.
            </FieldDescription>
          </Field>
        </div>
      )}
    </div>
  );
}

const MONTH_NAMES = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

const MONTH_LABEL = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" });

/**
 * Lightweight month/year picker for fields where the day is meaningless (e.g.
 * "First month" of a recurring cycle). Stores values as ISO "YYYY-MM-01" so it
 * stays compatible with the existing date columns and string-parsing helpers,
 * but UX-wise the user never sees or picks a day.
 *
 * UX: trigger renders "Month YYYY" (e.g. "January 2027"); popover has a year
 * stepper (◄ 2027 ►) and a 4×3 grid of month buttons. Selected month is
 * highlighted; the current real-world month is outlined for context. The clear
 * button sits inside the control, the same way `DateField` does it.
 */
function MonthPicker({
  id,
  value,
  onChange,
  placeholder,
  clearable,
}: {
  id?: string;
  value: string | null;
  onChange: (value: string | null) => void;
  placeholder: string;
  clearable?: boolean;
}): React.ReactElement {
  const [open, setOpen] = useState(false);
  const selected = dateFromDay(value);
  // Only rendered after a click opens the dialog, so reading the clock here
  // never runs during the server render.
  const today = new Date();
  const todayYear = today.getFullYear();
  const todayMonth = today.getMonth();

  // The popover-visible year defaults to the selected value's year, falling
  // back to today's year for new entries.
  const [viewYear, setViewYear] = useState<number>(
    selected ? selected.getFullYear() : todayYear
  );

  const selectedYear = selected?.getFullYear();
  const selectedMonth = selected?.getMonth();
  const showClear = Boolean(clearable && value);

  const trigger = (
    <Popover
      open={open}
      onOpenChange={(o) => {
        // Reset the year-stepper to follow the saved value each time the
        // popover opens, so reopening doesn't strand the user on a year
        // they navigated away from last time.
        if (o) setViewYear(selected ? selected.getFullYear() : todayYear);
        setOpen(o);
      }}
    >
      <PopoverTrigger asChild>
        <Button
          id={id}
          variant={showClear ? "ghost" : "field"}
          className={cn(
            "min-w-0 flex-1 justify-start font-normal",
            showClear && "rounded-md px-3 hover:bg-none active:bg-none",
            !selected && "text-muted-foreground"
          )}
          type="button"
        >
          <CalendarIcon className="shrink-0" />
          <span className="truncate">
            {selected ? MONTH_LABEL.format(selected) : placeholder}
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-3" align="start">
        <div className="flex items-center justify-between">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => setViewYear((y) => y - 1)}
            aria-label="Previous year"
          >
            <ChevronLeft />
          </Button>
          <span className="text-sm font-medium">{viewYear}</span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => setViewYear((y) => y + 1)}
            aria-label="Next year"
          >
            <ChevronRight />
          </Button>
        </div>
        <div className="mt-2 grid grid-cols-3 gap-1">
          {MONTH_NAMES.map((name, idx) => {
            const isSelected =
              selectedYear === viewYear && selectedMonth === idx;
            const isCurrent = viewYear === todayYear && idx === todayMonth;
            return (
              <Button
                key={name}
                type="button"
                size="sm"
                variant={isSelected ? "default" : "ghost"}
                aria-pressed={isSelected}
                aria-current={isCurrent ? "date" : undefined}
                className={cn("h-9", !isSelected && isCurrent && "border border-border")}
                onClick={() => {
                  // ISO "YYYY-MM-01" — day is meaningless for this control
                  // but the DB column is a date, so we pin to day 1.
                  const mm = String(idx + 1).padStart(2, "0");
                  onChange(`${viewYear}-${mm}-01`);
                  setOpen(false);
                }}
              >
                {name}
              </Button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );

  if (!showClear) {
    return <div className="flex min-w-0 items-center">{trigger}</div>;
  }

  return (
    <InputGroup className="min-w-0">
      {trigger}
      <InputGroupAddon align="inline-end">
        <InputGroupButton
          size="icon-xs"
          onClick={() => onChange(null)}
          aria-label="Clear month"
        >
          <X />
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  );
}
