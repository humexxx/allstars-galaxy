import { Check, Flame, Repeat } from "lucide-react";

import { Mono } from "@/components/ui/typography";
import { cn } from "@/lib/utils";

/**
 * Small drawings of the product for the landing: each is the real screen's
 * shape with sample numbers, built from the same tokens, so they follow the
 * theme and never go stale as a screenshot does. Decorative: every one is
 * hidden from assistive tech, and the copy beside it says what it shows.
 */

const frame = "pointer-events-none select-none";

/** The plan chart: history as a solid line, the forecast dashed, debt falling under it. */
export function NetWorthVignette({ className }: { className?: string }): React.ReactElement {
  const layer = "absolute inset-0 size-full";
  const at = (ms: number): React.CSSProperties => ({ "--chart-at": `${ms}ms` }) as React.CSSProperties;
  return (
    // Three layers: the series sweep in from the left over a grid that is
    // already there, and the mark at "today" pops as the line reaches it.
    <div aria-hidden className={cn(frame, "relative h-28 w-full", className)}>
      <svg viewBox="0 0 320 120" preserveAspectRatio="none" className={layer}>
        {[30, 60, 90].map((y) => (
          <line key={y} x1="0" x2="320" y1={y} y2={y} stroke="var(--border)" strokeWidth="1" />
        ))}
        <line x1="200" x2="200" y1="0" y2="120" stroke="var(--muted-foreground)" strokeWidth="1" strokeDasharray="2 4" className="chart-fade" style={at(380)} />
      </svg>
      <svg viewBox="0 0 320 120" preserveAspectRatio="none" className={cn(layer, "chart-sweep")}>
        <defs>
          <linearGradient id="lv-worth" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--success)" stopOpacity="0.28" />
            <stop offset="100%" stopColor="var(--success)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d="M0 100 C40 96 70 92 110 84 S170 66 200 56 L200 120 L0 120 Z" fill="url(#lv-worth)" />
        <path d="M200 56 C240 42 280 26 320 8 L320 120 L200 120 Z" fill="url(#lv-worth)" opacity="0.55" />
        <path d="M0 100 C40 96 70 92 110 84 S170 66 200 56" fill="none" stroke="var(--success)" strokeWidth="2.5" />
        <path d="M200 56 C240 42 280 26 320 8" fill="none" stroke="var(--success)" strokeWidth="2.5" strokeDasharray="5 5" />
        <path d="M0 78 C60 82 120 96 200 108 S280 116 320 118" fill="none" stroke="var(--destructive)" strokeWidth="1.5" strokeDasharray="4 4" />
      </svg>
      <svg viewBox="0 0 320 120" preserveAspectRatio="none" className={layer}>
        <circle cx="200" cy="56" r="4.5" fill="var(--success)" stroke="var(--card)" strokeWidth="2" className="chart-pop" style={at(380)} />
      </svg>
    </div>
  );
}

/** A month of the trading journal: green and red days, deeper the bigger they were. */
export function TradingVignette({ className }: { className?: string }): React.ReactElement {
  // 0 none, 1-3 gain, -1..-3 loss; five weeks, Monday first.
  const days = [0, 2, 1, 0, 3, 0, 0, 1, -1, 2, 2, 0, 0, 0, 3, 1, -2, 1, 2, 0, 0, 0, 2, 3, 1, -1, 0, 0, 1, 2, 0, 0, 0, 0, 0];
  const tone = (d: number): string =>
    d > 0
      ? ["", "bg-success/15", "bg-success/30", "bg-success/50"][d]
      : d < 0
        ? ["", "bg-destructive/15", "bg-destructive/30", "bg-destructive/50"][-d]
        : "bg-muted";
  return (
    <div aria-hidden className={cn(frame, "grid grid-cols-7 gap-1", className)}>
      {days.map((d, i) => (
        <span
          key={i}
          className={cn("aspect-square rounded-sm", tone(d), d !== 0 && "chart-pop")}
          style={d !== 0 ? ({ "--chart-at": `${i * 16}ms` } as React.CSSProperties) : undefined}
        />
      ))}
    </div>
  );
}

/** What a portfolio is split into, as the methods' shares. */
export function PortfolioVignette({ className }: { className?: string }): React.ReactElement {
  const methods = [
    { name: "Index core", share: 46, color: "bg-chart-1" },
    { name: "Dividends", share: 27, color: "bg-chart-2" },
    { name: "Crypto", share: 17, color: "bg-chart-3" },
    { name: "Cash", share: 10, color: "bg-chart-5" },
  ];
  return (
    <div aria-hidden className={cn(frame, "flex flex-col gap-3", className)}>
      <div className="chart-sweep flex h-2.5 overflow-hidden rounded-full">
        {methods.map((m) => (
          <span key={m.name} className={m.color} style={{ width: `${m.share}%` }} />
        ))}
      </div>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-1.5">
        {methods.map((m) => (
          <li key={m.name} className="flex items-center justify-between gap-2 text-xs">
            <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
              <span className={cn("size-2 shrink-0 rounded-full", m.color)} />
              <span className="truncate">{m.name}</span>
            </span>
            <Mono className="text-xs">{m.share}%</Mono>
          </li>
        ))}
      </ul>
    </div>
  );
}

type BoardTask = { title: string; tone: string; done?: boolean; /** Only in the `fuller` board, from `lg`. */ extra?: boolean };

/**
 * Today's board: what is to do, what is under way, what is done. `fuller` adds
 * tasks from `lg` up, for a wide tile that shares its row with a tall one.
 */
export function BoardVignette({ className, fuller = false }: { className?: string; fuller?: boolean }): React.ReactElement {
  const columns: { name: string; tasks: BoardTask[] }[] = [
    {
      name: "Todo",
      tasks: [
        { title: "Renew the car registration", tone: "bg-destructive" },
        { title: "Call the bank", tone: "bg-warning" },
        { title: "Pay the electricity bill", tone: "bg-destructive", extra: true },
        { title: "Order new running shoes", tone: "bg-success", extra: true },
        { title: "Reply to the landlord", tone: "bg-warning", extra: true },
        { title: "Plan the week's meals", tone: "bg-success", extra: true },
      ],
    },
    {
      name: "Working",
      tasks: [
        { title: "Travel budget", tone: "bg-warning" },
        { title: "Tax paperwork", tone: "bg-destructive", extra: true },
        { title: "Read two chapters", tone: "bg-success", extra: true },
      ],
    },
    {
      name: "Done",
      tasks: [
        { title: "Book the padel court", tone: "bg-success", done: true },
        { title: "Gym", tone: "bg-success", done: true, extra: true },
        { title: "Send the invoice", tone: "bg-destructive", done: true, extra: true },
        { title: "Water the plants", tone: "bg-success", done: true, extra: true },
      ],
    },
  ];
  return (
    <div aria-hidden className={cn(frame, "grid grid-cols-3 gap-2", className)}>
      {columns.map((column) => (
        <div key={column.name} className="flex min-w-0 flex-col gap-1.5">
          <span className="text-xs text-muted-foreground">{column.name}</span>
          {column.tasks.filter((task) => fuller || !task.extra).map((task) => (
            <div
              key={task.title}
              className={cn("flex min-w-0 items-center gap-1.5 rounded-md border bg-card px-2 py-1.5", task.extra && "max-lg:hidden")}
            >
              <span className={cn("h-3 w-0.5 shrink-0 rounded-full", task.tone)} />
              <span className={cn("truncate text-xs", task.done && "text-muted-foreground line-through")}>{task.title}</span>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** A habit's week: the days it is due, the ones kept, and its streak. */
export function HabitVignette({ className }: { className?: string }): React.ReactElement {
  const week = ["S", "M", "T", "W", "T", "F", "S"];
  const kept = [false, true, false, true, false, true, false];
  const due = [false, true, false, true, false, true, false];
  return (
    <div aria-hidden className={cn(frame, "flex items-center justify-between gap-3", className)}>
      <div className="flex flex-col gap-1">
        <span className="flex items-center gap-1.5 text-sm font-medium">
          <Repeat className="size-3.5 text-primary" /> Gym
        </span>
        <div className="flex gap-1.5">
          {week.map((day, i) => (
            <span key={i} className="flex flex-col items-center gap-1">
              <span className="text-2xs text-muted-foreground">{day}</span>
              <span
                className={cn(
                  "grid size-5 place-items-center rounded-full",
                  kept[i] && i < 4 ? "bg-success text-success-foreground" : due[i] ? "border border-dashed border-primary" : "bg-muted"
                )}
              >
                {kept[i] && i < 4 && <Check className="size-3" />}
              </span>
            </span>
          ))}
        </div>
      </div>
      <span className="flex items-center gap-1 text-sm font-medium">
        <Flame className="size-4 text-warning" />
        <Mono>12</Mono>
      </span>
    </div>
  );
}

/** A trip's days: what is booked on each and what it comes to. */
export function TripVignette({ className }: { className?: string }): React.ReactElement {
  const items = [
    { day: "Mon", title: "Flight SJO → LIS", color: "bg-trip-flight", price: "$890" },
    { day: "Mon", title: "Hotel in Alfama", color: "bg-trip-lodging", price: "$640" },
    { day: "Wed", title: "Day trip to Sintra", color: "bg-trip-activity", price: "$75" },
    { day: "Thu", title: "Train to Porto", color: "bg-trip-transport", price: "$110" },
  ];
  return (
    <ul aria-hidden className={cn(frame, "flex flex-col gap-1.5", className)}>
      {items.map((item) => (
        <li key={item.title} className="flex items-center gap-2 text-xs">
          <span className="w-7 shrink-0 text-muted-foreground">{item.day}</span>
          <span className={cn("size-2 shrink-0 rounded-full", item.color)} />
          <span className="min-w-0 flex-1 truncate">{item.title}</span>
          <Mono className="text-xs text-muted-foreground">{item.price}</Mono>
        </li>
      ))}
    </ul>
  );
}

function Tie({ a, b, win }: { a: [string, number]; b: [string, number]; win: 0 | 1 }): React.ReactElement {
  return (
    <div className="flex w-full flex-col gap-0.5 rounded-md border bg-card px-2 py-1 text-xs">
      {[a, b].map(([name, score], i) => (
        <span key={name} className={cn("flex items-center justify-between gap-2", i !== win && "text-muted-foreground")}>
          <span className={cn("truncate", i === win && "font-medium")}>{name}</span>
          <Mono className="text-xs">{score}</Mono>
        </span>
      ))}
    </div>
  );
}

/** A knockout as the sports pages draw it: two semi-finals into a final. */
export function BracketVignette({ className }: { className?: string }): React.ReactElement {
  return (
    <div aria-hidden className={cn(frame, "grid grid-cols-2 items-center gap-3", className)}>
      <div className="flex flex-col gap-2">
        <Tie a={["Real Madrid", 3]} b={["Arsenal", 1]} win={0} />
        <Tie a={["PSG", 2]} b={["Barça", 4]} win={1} />
      </div>
      <Tie a={["Real Madrid", 2]} b={["Barça", 1]} win={0} />
    </div>
  );
}

/** The calorie result: the day's target and how it splits. */
export function CaloriesVignette({ className }: { className?: string }): React.ReactElement {
  const macros = [
    { name: "Protein", grams: 151, share: 31, color: "bg-chart-1" },
    { name: "Carbs", grams: 214, share: 44, color: "bg-chart-5" },
    { name: "Fat", grams: 54, share: 25, color: "bg-chart-4" },
  ];
  return (
    <div aria-hidden className={cn(frame, "flex flex-col gap-3", className)}>
      <div className="flex items-baseline gap-2">
        <Mono className="text-2xl font-semibold">1,946</Mono>
        <span className="text-xs text-muted-foreground">kcal a day</span>
      </div>
      <div className="chart-sweep flex h-2 overflow-hidden rounded-full">
        {macros.map((m) => (
          <span key={m.name} className={m.color} style={{ width: `${m.share}%` }} />
        ))}
      </div>
      <ul className="flex justify-between gap-2 text-xs text-muted-foreground">
        {macros.map((m) => (
          <li key={m.name}>
            {m.name} <Mono className="text-xs text-foreground">{m.grams} g</Mono>
          </li>
        ))}
      </ul>
    </div>
  );
}
