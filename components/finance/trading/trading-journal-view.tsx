"use client";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import dynamic from "next/dynamic";
import { useState } from "react";
import { ArrowDownLeft, ArrowUpRight, CalendarDays, Info, LineChart, List, MoreHorizontal, Plus, Scale } from "lucide-react";

import { CountUpCurrency } from "@/components/finance/count-up";
import { PageHeader } from "@/components/portal/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Eyebrow, Mono, Text } from "@/components/ui/typography";
import { hrefWithJournalView, JOURNAL_VIEWS, type JournalView } from "@/lib/finance/journal-view";
import { cn } from "@/lib/utils";
import { formatCurrency, formatSignedCurrency, moneySign } from "@/lib/utils/format";
import type { JournalTrade, TradingCashKind, TradingInstrument, TradingJournal } from "@/types/trading";

import {
  initialCalendarState,
  JournalCalendarControls,
  JournalCalendarGrid,
  JournalCalendarSide,
  type CalendarState,
} from "./journal-calendar";
import { JournalAnalyticsMainSkeleton, JournalAnalyticsSideSkeleton } from "./journal-analytics-skeleton";
import { JournalCashCard, JournalTradesTable, TradeFilterControl, type TradeFilter } from "./journal-trades";
import { ThumbBar } from "@/components/portal/thumb-bar";
import { deferred, useWarm } from "@/components/ui/deferred";

// The analytics are the charting library and the page opens on the calendar,
// so they load when the reader asks for them.
const JournalAnalyticsMain = dynamic(
  () => import("./journal-analytics").then((mod) => mod.JournalAnalyticsMain),
  { loading: () => <JournalAnalyticsMainSkeleton /> }
);
const JournalAnalyticsSide = dynamic(
  () => import("./journal-analytics").then((mod) => mod.JournalAnalyticsSide),
  { loading: () => <JournalAnalyticsSideSkeleton /> }
);

const loadDialogs = (): Promise<typeof import("./journal-dialogs")> => import("./journal-dialogs");
const TradeDialog = deferred(() => loadDialogs().then((mod) => mod.TradeDialog));
const CloseTradeDialog = deferred(() => loadDialogs().then((mod) => mod.CloseTradeDialog));
const CashDialog = deferred(() => loadDialogs().then((mod) => mod.CashDialog));
const AdjustBalanceDialog = deferred(() => loadDialogs().then((mod) => mod.AdjustBalanceDialog));

const VIEW_ICON = { calendar: CalendarDays, analytics: LineChart, trades: List } as const;
const VIEW_LABEL = { calendar: "Calendar", analytics: "Analytics", trades: "Trades" } as const;

const toneText = (n: number): string =>
  moneySign(n) > 0 ? "text-success" : moneySign(n) < 0 ? "text-destructive" : "";

/**
 * The trading journal, laid out like a plan: one panel as tall as the screen
 * with the balance as its headline and the view switcher beside it — the
 * calendar of the days' P&L, the analytics a trader reviews, the trade list —
 * and a column beside it with what that view is read with. Below `xl`
 * everything stacks at its natural height. An empty journal shows all of it
 * at zero. The view is kept in the address (`?view=`), so a reload stays put.
 */
export function TradingJournalView({
  journal,
  initialView,
  linkedInstruments,
}: {
  journal: TradingJournal;
  initialView: JournalView;
  /** The assets linked for pricing: what the trade form offers as instruments. */
  linkedInstruments: TradingInstrument[];
}): React.ReactElement {
  const [view, setView] = useState<JournalView>(initialView);
  const [calendar, setCalendar] = useState<CalendarState>(() => initialCalendarState(journal.today));
  const [filter, setFilter] = useState<TradeFilter>("all");
  const [editing, setEditing] = useState<JournalTrade | null>(null);
  const [tradeOpen, setTradeOpen] = useState(false);
  const [closing, setClosing] = useState<JournalTrade | null>(null);
  const [cashKind, setCashKind] = useState<TradingCashKind | null>(null);
  const [adjusting, setAdjusting] = useState(false);
  // The four forms are fetched the first time one is asked for, then stay
  // mounted so they close with their animation.
  const [dialogsWanted, setDialogsWanted] = useState(false);
  if (!dialogsWanted && (tradeOpen || closing !== null || cashKind !== null || adjusting)) {
    setDialogsWanted(true);
  }
  useWarm(loadDialogs);

  const month = journal.months.at(-1);
  const monthPnl = month && month.month === journal.today.slice(0, 7) ? month.pnl : 0;
  const open = journal.trades.filter((t) => t.status === "open");
  const { stats } = journal;

  const goView = (next: JournalView): void => {
    setView(next);
    // The History API, not the router: a navigation would render the page again on the server.
    window.history.replaceState(null, "", hrefWithJournalView(window.location.href, next));
  };
  const newTrade = (): void => {
    setEditing(null);
    setTradeOpen(true);
  };
  const editTrade = (trade: JournalTrade): void => {
    setEditing(trade);
    setTradeOpen(true);
  };
  const openTrade = (trade: JournalTrade): void => {
    if (trade.status === "open") setClosing(trade);
    else editTrade(trade);
  };

  const controls =
    view === "calendar" ? (
      <JournalCalendarControls month={calendar.month} today={journal.today} onChange={setCalendar} />
    ) : view === "trades" ? (
      <TradeFilterControl value={filter} onChange={setFilter} />
    ) : null;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        size="compact"
        title="Trading journal"
        badge={
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label="About the journal: every trade, what it made, and how your trading is going"
                className="text-muted-foreground"
              >
                <Info />
              </Button>
            </TooltipTrigger>
            <TooltipContent className="max-w-xs">
              Every trade, what it made, and how your trading is going. Your plans count the balance and grow it at
              its recent pace.
            </TooltipContent>
          </Tooltip>
        }
        actions={
          <>
            <div className="contents max-md:hidden">
            <Button variant="outline" onClick={() => setCashKind("deposit")}>
              <ArrowDownLeft />
              Deposit
            </Button>
            <Button variant="outline" onClick={() => setCashKind("withdrawal")} disabled={journal.balance <= 0}>
              <ArrowUpRight />
              Withdraw
            </Button>
            <Button variant="outline" onClick={() => setAdjusting(true)}>
              <Scale />
              {/* The whole label left a tablet's title 14px short, and it wrapped. */}
              <span className="relative">
                Adjust<span className="max-lg:sr-only"> balance</span>
              </span>
            </Button>
            </div>
            {/* Three labelled buttons took two rows above the balance on a phone. */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="Deposit, withdraw or adjust the balance" className="md:hidden">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setCashKind("deposit")}>
                  <ArrowDownLeft />
                  Deposit
                </DropdownMenuItem>
                <DropdownMenuItem disabled={journal.balance <= 0} onSelect={() => setCashKind("withdrawal")}>
                  <ArrowUpRight />
                  Withdraw
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setAdjusting(true)}>
                  <Scale />
                  Adjust balance
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <ThumbBar>
              <Button onClick={newTrade}>
                <Plus />
                New trade
              </Button>
            </ThumbBar>
          </>
        }
      />

      {/* The panel's height is the plan's (see "Plan panel" in SPACING.md):
          the screen below the page header, never under 40rem. The column
          beside it takes the same height, its last card absorbing the rest. */}
      <div className="grid gap-4 xl:grid-cols-4 xl:items-start">
        <Card className="min-w-0 xl:col-span-3 xl:h-[max(40rem,calc(100svh-11.5rem))]">
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
              <div className="flex min-w-0 flex-col gap-1">
                <Eyebrow size="sm" as="p">
                  Account balance
                </Eyebrow>
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <Mono as="p" className="text-3xl font-semibold sm:text-4xl">
                    <CountUpCurrency value={journal.balance} />
                  </Mono>
                  <Badge
                    variant={moneySign(monthPnl) > 0 ? "success" : moneySign(monthPnl) < 0 ? "destructive" : "secondary"}
                    className="tabular-nums"
                  >
                    {formatSignedCurrency(monthPnl)} · this month
                  </Badge>
                </div>
                <Text variant="small" as="p">
                  {formatCurrency(journal.deposited)} deposited · {formatCurrency(journal.withdrawn)} withdrawn ·{" "}
                  <span className={toneText(journal.realizedPnl)}>{formatSignedCurrency(journal.realizedPnl)}</span>{" "}
                  from trades
                  {journal.adjustments.length > 0 && (
                    <>
                      {" · "}
                      <span className={toneText(journal.adjusted)}>{formatSignedCurrency(journal.adjusted)}</span>{" "}
                      adjustments
                    </>
                  )}
                </Text>
                <Text variant="small" as="p" className="max-sm:hidden">
                  {stats.winRate == null ? "—" : `${Math.round(stats.winRate * 100)}%`} win rate · profit factor{" "}
                  {stats.profitFactor == null ? "—" : stats.profitFactor.toFixed(2)} · {open.length} open
                  {journal.openExposure > 0 && ` (${formatCurrency(journal.openExposure)})`}
                </Text>
              </div>
              <div className="flex flex-col items-start gap-2 max-sm:w-full max-sm:items-stretch xl:items-end">
                <ToggleGroup
                  className="max-sm:w-full"
                  type="single"
                  size="sm"
                  value={view}
                  onValueChange={(v) => v && goView(v as JournalView)}
                  aria-label="Journal view"
                >
                  {JOURNAL_VIEWS.map((v) => {
                    const Icon = VIEW_ICON[v];
                    return (
                      <ToggleGroupItem key={v} value={v} aria-label={VIEW_LABEL[v]} className="max-sm:flex-1">
                        <Icon />
                        {VIEW_LABEL[v]}
                      </ToggleGroupItem>
                    );
                  })}
                </ToggleGroup>
                {controls}
              </div>
            </div>
          </CardHeader>
          <CardContent
            key={view}
            className={cn(
              "flex flex-col motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200 xl:min-h-0 xl:flex-1",
              // The narrower gutter is what gets a phone's seven day cells past 44px.
              view === "calendar" && "max-sm:px-3"
            )}
          >
            {view === "calendar" && (
              <JournalCalendarGrid
                days={journal.days}
                trades={journal.trades}
                adjustments={journal.adjustments}
                today={journal.today}
                state={calendar}
                onPick={(day) => setCalendar((s) => ({ ...s, picked: day }))}
                onOpenTrade={openTrade}
              />
            )}
            {view === "analytics" && <JournalAnalyticsMain journal={journal} />}
            {view === "trades" && (
              <JournalTradesTable trades={journal.trades} filter={filter} onEdit={editTrade} onClose={setClosing} />
            )}
          </CardContent>
        </Card>

        <div
          className={cn(
            "grid min-w-0 items-start gap-4 md:grid-cols-2",
            "xl:flex xl:h-[max(40rem,calc(100svh-11.5rem))] xl:flex-col xl:items-stretch"
          )}
        >
          {view === "calendar" && (
            <JournalCalendarSide
              days={journal.days}
              trades={journal.trades}
              adjustments={journal.adjustments}
              today={journal.today}
              state={calendar}
              onOpenTrade={openTrade}
            />
          )}
          {view === "analytics" && <JournalAnalyticsSide journal={journal} />}
          {view === "trades" && <JournalCashCard cash={journal.cash} adjustments={journal.adjustments} />}
        </div>
      </div>

      {dialogsWanted ? (
        <>
          <TradeDialog
            open={tradeOpen}
            onOpenChange={setTradeOpen}
            trade={editing}
            trades={journal.trades}
            cash={journal.cash}
            adjustments={journal.adjustments}
            linked={linkedInstruments}
          />
          <CloseTradeDialog
            trade={closing}
            onOpenChange={(o) => !o && setClosing(null)}
            trades={journal.trades}
            cash={journal.cash}
            adjustments={journal.adjustments}
          />
          <CashDialog kind={cashKind} onOpenChange={(o) => !o && setCashKind(null)} balance={journal.balance} />
          <AdjustBalanceDialog open={adjusting} onOpenChange={setAdjusting} balance={journal.balance} />
        </>
      ) : null}
    </div>
  );
}
