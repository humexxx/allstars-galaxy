"use client";

import { useMemo } from "react";
import { ChevronLeft, ChevronRight, Scale } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Eyebrow, Heading, Mono, Text } from "@/components/ui/typography";
import { isoDay } from "@/lib/finance/schedule";
import { isResultOnly } from "@/lib/finance/trading";
import { cn } from "@/lib/utils";
import { UTC_MONTH_YEAR_LONG, formatDay } from "@/lib/utils/date";
import { formatCurrencyCompact, formatSignedCurrency, moneySign, roundCents } from "@/lib/utils/format";
import type { JournalAdjustment, JournalDay, JournalTrade } from "@/types/trading";

const WEEKDAY_HEADS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** Lanes of multi-day bars drawn under a week before "+N more". */
const MAX_LANES = 3;
const MONTH_TITLE = UTC_MONTH_YEAR_LONG;

const dayDate = (day: string): Date => new Date(`${day}T00:00:00Z`);
const addDays = (day: string, n: number): string => isoDay(new Date(dayDate(day).getTime() + n * 86_400_000));

/** Monday on or before `day`. */
function mondayOf(day: string): string {
  return addDays(day, -((dayDate(day).getUTCDay() + 6) % 7));
}

function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return isoDay(d).slice(0, 7);
}

/** Every week (Monday first) the month touches. */
function weeksOf(month: string): string[][] {
  const first = `${month}-01`;
  const last = addDays(`${shiftMonth(month, 1)}-01`, -1);
  const weeks: string[][] = [];
  for (let start = mondayOf(first); start <= last; start = addDays(start, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(start, i)));
  }
  return weeks;
}

/** A trade drawn across the days it was held, within one week. */
type Bar = { trade: JournalTrade; start: number; end: number; lane: number };

function barsFor(week: string[], trades: readonly JournalTrade[], today: string): { bars: Bar[]; hidden: number } {
  const from = week[0];
  const to = week[6];
  const spanning = trades
    .map((t) => ({ t, end: t.closedDay ?? today }))
    // One-day trades live in the day cell; a bar is for a position held overnight.
    .filter(({ t, end }) => end > t.openedDay && t.openedDay <= to && end >= from)
    .sort((a, b) => a.t.openedDay.localeCompare(b.t.openedDay) || b.end.localeCompare(a.end));
  const laneEnds: number[] = [];
  const bars: Bar[] = [];
  let hidden = 0;
  for (const { t, end } of spanning) {
    const start = Math.max(0, week.indexOf(t.openedDay < from ? from : t.openedDay));
    const stop = week.indexOf(end > to ? to : end);
    const lane = laneEnds.findIndex((e) => e < start);
    const at = lane === -1 ? laneEnds.length : lane;
    if (at >= MAX_LANES) {
      hidden += 1;
      continue;
    }
    laneEnds[at] = stop;
    bars.push({ trade: t, start, end: stop, lane: at });
  }
  return { bars, hidden };
}

/** The trades of a day: opened, closed or held on it. An open one is held through today, not past it. */
export function tradesOnDay(trades: readonly JournalTrade[], day: string, today: string): JournalTrade[] {
  return trades.filter((t) => t.openedDay === day || (t.openedDay < day && (t.closedDay ?? today) >= day));
}

/** How big the day was against the month's biggest: none, then three steps. */
export function tintStrength(pnl: number, scale: number): 0 | 1 | 2 | 3 {
  if (moneySign(pnl) === 0 || scale <= 0) return 0;
  const share = Math.abs(pnl) / scale;
  return share > 0.66 ? 3 : share > 0.33 ? 2 : 1;
}

/** Steps far enough apart to read as three, in the dark theme too (/10 and /15 read as one). */
function tint(pnl: number, scale: number): string {
  const strength = tintStrength(pnl, scale);
  if (pnl > 0) return ["", "bg-success/10", "bg-success/20", "bg-success/30"][strength];
  return ["", "bg-destructive/10", "bg-destructive/20", "bg-destructive/30"][strength];
}

/**
 * The day's figure on its tint. On the deepest step green on green (or red on
 * red) falls under 3:1, worst in the dark theme, so the figure turns to the
 * text colour there; the tint and the minus still say which way it went.
 */
function amountTone(pnl: number, scale: number): string {
  return tintStrength(pnl, scale) === 3 ? "text-foreground" : toneText(pnl);
}

/**
 * A day's result in the five characters a phone's cell has: no currency sign,
 * the minus kept (colour alone would not say a loss), a decimal only under 10k.
 */
function cellAmount(pnl: number): string {
  const abs = Math.abs(pnl);
  const body =
    abs < 9_950 || abs >= 999_500 ? formatCurrencyCompact(abs).replace("$", "") : `${Math.round(abs / 1_000)}k`;
  return `${moneySign(pnl) < 0 && body !== "0" ? "-" : ""}${body}`;
}

const toneText = (n: number): string =>
  moneySign(n) > 0 ? "text-success" : moneySign(n) < 0 ? "text-destructive" : "text-muted-foreground";

/** Each day's balance adjustments, summed; a day whose adjustments cancel out is left out. */
function adjustedByDay(adjustments: readonly JournalAdjustment[]): Map<string, number> {
  const byDay = new Map<string, number>();
  for (const a of adjustments) byDay.set(a.day, roundCents((byDay.get(a.day) ?? 0) + a.amount));
  for (const [day, net] of byDay) if (moneySign(net) === 0) byDay.delete(day);
  return byDay;
}

/** Today's month, or one picked with the arrows; and the day whose trades are listed. */
export type CalendarState = { month: string; picked: string | null };

export function initialCalendarState(today: string): CalendarState {
  return { month: today.slice(0, 7), picked: today };
}

/** The month the calendar shows, with arrows to move it and Today to come back. */
export function JournalCalendarControls({
  month,
  today,
  onChange,
}: {
  month: string;
  today: string;
  onChange: (next: CalendarState | ((s: CalendarState) => CalendarState)) => void;
}): React.ReactElement {
  return (
    <div className="flex items-center gap-1 max-sm:w-full">
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Previous month"
        onClick={() => onChange((s) => ({ ...s, month: shiftMonth(s.month, -1) }))}
      >
        <ChevronLeft />
      </Button>
      <Heading level="h6" as="h2" className="min-w-36 text-center max-sm:flex-1 sm:text-sm" aria-live="polite">
        {MONTH_TITLE.format(dayDate(`${month}-01`))}
      </Heading>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Next month"
        onClick={() => onChange((s) => ({ ...s, month: shiftMonth(s.month, 1) }))}
      >
        <ChevronRight />
      </Button>
      <Button variant="outline" size="sm" onClick={() => onChange(initialCalendarState(today))}>
        Today
      </Button>
    </div>
  );
}

/**
 * The journal's month: each day's realized P&L in green or red, deeper the
 * bigger it was, a week total on the right, and the positions held across
 * days drawn as bars over the days they were open. A day whose balance was
 * adjusted says so, with the amount; its P&L stays the trades'. Pick a day for
 * its trades. On a wide screen the weeks share the card's height between them.
 */
export function JournalCalendarGrid({
  days,
  trades,
  adjustments,
  today,
  state,
  onPick,
  onOpenTrade,
}: {
  days: readonly JournalDay[];
  trades: readonly JournalTrade[];
  adjustments: readonly JournalAdjustment[];
  today: string;
  state: CalendarState;
  onPick: (day: string) => void;
  onOpenTrade: (trade: JournalTrade) => void;
}): React.ReactElement {
  const { month, picked } = state;
  const byDay = useMemo(() => new Map(days.map((d) => [d.day, d])), [days]);
  const adjusted = useMemo(() => adjustedByDay(adjustments), [adjustments]);
  const weeks = useMemo(() => weeksOf(month), [month]);
  const scale = Math.max(0, ...days.filter((d) => d.day.startsWith(month)).map((d) => Math.abs(d.pnl)));

  return (
    <div className="@container flex flex-col gap-1 xl:min-h-0 xl:flex-1">
      {/* What a cell says follows the width the calendar has, not the screen's: a
          tablet's cell is narrower than a phone's is tall. Under 36rem the week
          column goes — seven days are the calendar, and an eighth cut every amount. */}
      <div className="grid grid-cols-7 gap-0.5 text-center @xl:grid-cols-8 sm:gap-1">
        {[...WEEKDAY_HEADS, "Week"].map((d) => (
          <Eyebrow key={d} size="sm" as="div" className={cn("py-1", d === "Week" && "hidden @xl:block")}>
            {d}
          </Eyebrow>
        ))}
      </div>
      {/* A new month settles in week by week, as the charts do, instead of
          swapping at once. */}
      <div key={month} className="contents">
        {weeks.map((week, weekIndex) => {
          const { bars, hidden } = barsFor(week, trades, today);
          const lanes = Math.max(-1, ...bars.map((b) => b.lane)) + 1 + (hidden > 0 ? 1 : 0);
          const weekDays = week.map((d) => byDay.get(d)).filter((d): d is JournalDay => Boolean(d));
          const weekPnl = weekDays.reduce((s, d) => s + d.pnl, 0);
          const weekTrades = weekDays.reduce((s, d) => s + d.trades, 0);
          return (
            <div
              key={week[0]}
              className="chart-fade grid grid-cols-7 gap-0.5 @xl:grid-cols-8 sm:gap-1 xl:min-h-0 xl:flex-1"
              // The day cells take what the bars under them leave.
              style={
                {
                  gridTemplateRows: `minmax(0, 1fr) repeat(${lanes}, auto)`,
                  "--chart-at": `${weekIndex * 40}ms`,
                } as React.CSSProperties
              }
            >
              {week.map((day, i) => {
                const d = byDay.get(day);
                const adjustment = adjusted.get(day);
                const outside = !day.startsWith(month);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => onPick(day)}
                    aria-pressed={picked === day}
                    aria-label={`${formatDay(day)}${d ? `, ${formatSignedCurrency(d.pnl)} over ${d.trades} trades` : ""}${adjustment == null ? "" : `, balance adjustment ${formatSignedCurrency(adjustment)}`}`}
                    title={adjustment == null ? undefined : `Balance adjustment ${formatSignedCurrency(adjustment)}`}
                    style={{ gridColumn: i + 1, gridRow: 1 }}
                    className={cn(
                      // Narrow: a day is a soft tile, its number and figure centred, with no
                      // box around the empty ones. Seven outlined 45px cells read as a form.
                      "flex min-h-16 min-w-0 cursor-pointer flex-col items-center gap-0.5 overflow-hidden rounded-xl border border-transparent px-0.5 py-1.5 text-center outline-none transition-colors hover:border-foreground/30 focus-visible:ring-2 focus-visible:ring-ring @xl:items-start @xl:rounded-md @xl:border-border @xl:p-1.5 @xl:text-left sm:min-h-20 xl:min-h-12",
                      d ? tint(d.pnl, scale) : "@xl:bg-card",
                      outside && "opacity-40",
                      picked === day && "ring-2 ring-primary/60"
                    )}
                  >
                    {/* The count shares the date's row: under the bars a cell is a
                        short box, and a third line cut the amount in half. */}
                    <span className="flex w-full items-center justify-center gap-1 @xl:justify-between">
                      <span
                        className={cn(
                          "tabular-nums text-2xs",
                          day === today &&
                            "inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary-fill px-1 font-semibold text-primary-foreground"
                        )}
                      >
                        {Number(day.slice(8))}
                      </span>
                      {d && (
                        <span className="hidden truncate text-2xs text-muted-foreground @2xl:block">
                          {d.trades} {d.trades === 1 ? "trade" : "trades"}
                        </span>
                      )}
                    </span>
                    {adjustment != null && (
                      // A short cell gives these lines up whole, the label first, never sliced: a line
                      // this box has no height for wraps to a further column, which the box clips.
                      <span className="flex min-h-0 w-full shrink flex-col-reverse flex-wrap overflow-hidden">
                        <span className="h-0 w-full" />
                        {/* A phone's cell has no room for an exact figure, and a rounded one misstates a
                            small adjustment: the mark says there is one, the day's panel says how much. */}
                        <span className={cn("flex w-full items-center gap-1", toneText(adjustment))}>
                          <Scale aria-hidden className="size-3 shrink-0" />
                          <Mono className="hidden truncate text-2xs @2xl:inline">{formatSignedCurrency(adjustment)}</Mono>
                        </span>
                        <span className="hidden w-full text-2xs leading-tight text-muted-foreground @3xl:block">
                          Balance adjustment
                        </span>
                      </span>
                    )}
                    {d && (
                      <Mono
                        className={cn(
                          "mt-auto w-full shrink-0 overflow-hidden whitespace-nowrap text-2xs font-semibold @xl:text-xs @5xl:text-sm",
                          amountTone(d.pnl, scale)
                        )}
                      >
                        <span className="@xl:hidden">{cellAmount(d.pnl)}</span>
                        <span className="hidden @xl:inline @3xl:hidden">{formatCurrencyCompact(d.pnl)}</span>
                        <span className="hidden @3xl:inline">{formatSignedCurrency(d.pnl)}</span>
                      </Mono>
                    )}
                  </button>
                );
              })}
              <div
                style={{ gridColumn: 8, gridRow: 1 }}
                className="hidden min-w-0 flex-col items-end justify-center gap-0.5 rounded-md bg-muted/40 p-1.5 @xl:flex"
              >
                <Mono className={cn("truncate text-xs font-semibold", toneText(weekPnl))}>
                  {weekTrades > 0 ? formatCurrencyCompact(weekPnl) : "—"}
                </Mono>
                {weekTrades > 0 && (
                  <span className="hidden text-2xs text-muted-foreground @2xl:block">
                    {weekTrades} {weekTrades === 1 ? "trade" : "trades"}
                  </span>
                )}
              </div>
              {bars.map((b) => (
                <button
                  key={`${b.trade.id}-${week[0]}`}
                  type="button"
                  onClick={() => onOpenTrade(b.trade)}
                  style={{ gridColumn: `${b.start + 1} / ${b.end + 2}`, gridRow: b.lane + 2 }}
                  title={`${b.trade.symbol}${isResultOnly(b.trade) ? "" : ` ${b.trade.side}`} · ${formatDay(b.trade.openedDay)} → ${b.trade.closedDay ? formatDay(b.trade.closedDay) : "open"}`}
                  className={cn(
                    // Narrow, a bar is a mark: 20px under the days a thumb aims at. The
                    // picked day lists the trade; a keyboard still reaches it here.
                    "pointer-events-none relative flex h-5 min-w-0 cursor-pointer items-center justify-between gap-2 rounded px-1.5 text-2xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring @xl:pointer-events-auto pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-px",
                    b.trade.status === "open"
                      ? "border border-dashed border-primary/60 bg-primary/10 text-primary"
                      : (b.trade.pnl ?? 0) >= 0
                        ? "bg-success/15 text-success"
                        : "bg-destructive/15 text-destructive"
                  )}
                >
                  <span className="truncate">
                    {b.trade.symbol}
                    {!isResultOnly(b.trade) && (b.trade.side === "long" ? " ↑" : " ↓")}
                  </span>
                  <Mono className="hidden shrink-0 @xl:inline">
                    {b.trade.status === "open" ? "open" : formatCurrencyCompact(b.trade.pnl ?? 0)}
                  </Mono>
                </button>
              ))}
              {hidden > 0 && (
                <Text variant="small" as="span" style={{ gridColumn: "1 / 8", gridRow: lanes + 1 }} className="text-2xs">
                  +{hidden} more held this week
                </Text>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** The month's figures, and the trades and adjustments of the picked day (it fills what the column has left). */
export function JournalCalendarSide({
  days,
  trades,
  adjustments,
  today,
  state,
  onOpenTrade,
}: {
  days: readonly JournalDay[];
  trades: readonly JournalTrade[];
  adjustments: readonly JournalAdjustment[];
  today: string;
  state: CalendarState;
  onOpenTrade: (trade: JournalTrade) => void;
}): React.ReactElement {
  const { month, picked } = state;
  const inMonth = days.filter((d) => d.day.startsWith(month));
  const tradesPnl = inMonth.reduce((s, d) => s + d.pnl, 0);
  const monthAdjustments = adjustments.filter((a) => a.day.startsWith(month));
  const monthAdjusted = monthAdjustments.reduce((s, a) => s + a.amount, 0);
  const monthPnl = tradesPnl + monthAdjusted;
  const pickedAdjustments = picked ? adjustments.filter((a) => a.day === picked) : [];
  const winDays = inMonth.filter((d) => d.pnl > 0).length;
  const lossDays = inMonth.filter((d) => d.pnl < 0).length;
  const best = inMonth.reduce<JournalDay | null>((b, d) => (!b || d.pnl > b.pnl ? d : b), null);
  const worst = inMonth.reduce<JournalDay | null>((w, d) => (!w || d.pnl < w.pnl ? d : w), null);
  const pickedTrades = picked ? tradesOnDay(trades, picked, today) : [];

  return (
    <>
      <Card className="gap-3">
        <CardHeader>
          <Heading level="h6" as="h3">
            {MONTH_TITLE.format(dayDate(`${month}-01`))}
          </Heading>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm">
          <SummaryRow label="Net P&L" value={formatSignedCurrency(monthPnl)} tone={toneText(monthPnl)} />
          {monthAdjustments.length > 0 && (
            <>
              <SummaryRow label="Trades" value={formatSignedCurrency(tradesPnl)} tone={toneText(tradesPnl)} />
              <SummaryRow
                label="Adjustments"
                value={formatSignedCurrency(monthAdjusted)}
                tone={toneText(monthAdjusted)}
              />
            </>
          )}
          <SummaryRow label="Trading days" value={String(inMonth.length)} />
          <SummaryRow label="Green · red days" value={`${winDays} · ${lossDays}`} />
          <SummaryRow
            label="Day win rate"
            value={inMonth.length ? `${Math.round((winDays / inMonth.length) * 100)}%` : "—"}
          />
          <SummaryRow
            label="Best day"
            value={best ? `${formatSignedCurrency(best.pnl)} · ${formatDay(best.day).replace(/, \d{4}$/, "")}` : "—"}
            tone={best ? toneText(best.pnl) : undefined}
          />
          <SummaryRow
            label="Worst day"
            value={worst ? `${formatSignedCurrency(worst.pnl)} · ${formatDay(worst.day).replace(/, \d{4}$/, "")}` : "—"}
            tone={worst ? toneText(worst.pnl) : undefined}
          />
        </CardContent>
      </Card>

      {/* On a phone the picked day comes first, right under the month it was
          picked from; the month's figures follow. */}
      <Card className="gap-3 max-md:order-first xl:min-h-0 xl:flex-1">
        <CardHeader>
          <Heading level="h6" as="h3" aria-live="polite">
            {picked ? formatDay(picked) : "Pick a day"}
          </Heading>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 xl:min-h-0 xl:overflow-y-auto">
          {pickedAdjustments.map((a) => (
            <div key={a.id} className="flex items-center justify-between gap-3 rounded-md border border-dashed px-2 py-1.5">
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-medium">Balance adjustment</span>
                {a.note && <span className="truncate text-2xs text-muted-foreground">{a.note}</span>}
              </span>
              <Mono className={cn("shrink-0 text-sm", toneText(a.amount))}>{formatSignedCurrency(a.amount)}</Mono>
            </div>
          ))}
          {pickedTrades.length === 0 ? (
            pickedAdjustments.length === 0 && <Text variant="small">No trades that day.</Text>
          ) : (
            pickedTrades.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onOpenTrade(t)}
                className="flex cursor-pointer items-center justify-between gap-3 rounded-md border px-2 py-1.5 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring max-sm:min-h-11 max-sm:px-3"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium">
                    {t.symbol}
                    {!isResultOnly(t) && (
                      <span className="text-muted-foreground"> {t.side === "long" ? "Long" : "Short"}</span>
                    )}
                  </span>
                  <span className="text-2xs text-muted-foreground">
                    {t.closedDay === picked ? "Closed" : t.openedDay === picked ? "Opened" : "Held"}
                    {t.setup ? ` · ${t.setup}` : ""}
                  </span>
                </span>
                <Mono className={cn("shrink-0 text-sm", t.pnl == null ? "text-primary" : toneText(t.pnl))}>
                  {t.pnl == null ? "Open" : formatSignedCurrency(t.pnl)}
                </Mono>
              </button>
            ))
          )}
        </CardContent>
      </Card>
    </>
  );
}

function SummaryRow({ label, value, tone }: { label: string; value: string; tone?: string }): React.ReactElement {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <Text variant="small" as="span">
        {label}
      </Text>
      <Mono className={cn("text-sm", tone)}>{value}</Mono>
    </div>
  );
}
