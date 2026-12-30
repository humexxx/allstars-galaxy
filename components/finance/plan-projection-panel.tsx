"use client";

import dynamic from "next/dynamic";
import { useCallback, useMemo, useState } from "react";

import { ChartStandIn } from "@/components/portal/dashboard-card-skeleton";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { statToneClass } from "@/components/ui/stat-card";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Eyebrow, Mono, Text } from "@/components/ui/typography";
import {
  alignTodayPoint,
  buildChartSeries,
  forecastKpiPoints,
  mapGhostValues,
  portfolioSeries,
  type PlanHistoryPoint,
} from "@/lib/finance/chart-series";
import { changeBaseline, checkpointLabels } from "@/lib/finance/dashboard";
import { periodIndexForDate } from "@/lib/finance/period";
import { pointPeriodFigures, type PeriodFigures } from "@/lib/finance/plan-period-figures";
import { hrefWithPlanView, type PlanView } from "@/lib/finance/plan-view";
import { rowStepFor } from "@/lib/finance/table-rows";
import { cn } from "@/lib/utils";
import { UTC_MONTH_YEAR, UTC_SHORT_DAY } from "@/lib/utils/date";
import { formatCurrency, moneySign } from "@/lib/utils/format";
import type { FinancePlanWithLines, Projection, TodayState } from "@/types/finance";

import { ConfirmationWarningButton } from "./confirmation-due";
import { CountUpCurrency } from "./count-up";
import { dashboardSeries } from "./dashboard-finance-series";
import { DeltaChip } from "./delta-chip";
import { ViewSwitcher, useSwitcherSwipe } from "./plan-view-switcher";
import { SeriesSwatch } from "./series-swatch";

// The table is the least visited view: it loads when the reader switches to it.
const ProjectionTable = dynamic(
  () => import("./projection-table").then((mod) => mod.ProjectionTable),
  { loading: () => <Skeleton className="h-72 w-full" /> }
);

// Recharts is one of the heaviest deps in the app — lazy-load the chart so the
// projection editor's initial bundle stays small. The skeleton matches the
// rendered chart's responsive height so swapping in the real chart doesn't
// shift the hero (it's the first thing on screen).
const ProjectionChart = dynamic(
  () => import("./projection-chart").then((mod) => mod.ProjectionChart),
  {
    ssr: false,
    loading: () => (
      <div data-skeleton-wave className="h-72 w-full sm:h-80 xl:h-full">
        <ChartStandIn className="h-full" />
      </div>
    ),
  }
);

/** Base plan overlay data for scenario plans (plans with basedOnPlanId). */
export type GhostPlan = {
  name: string;
  color: string;
  /** The base plan's calibrated projection, as its own page shows it. */
  projection: Projection;
  /** The base plan's day-aware position today, for the ghost's today point. */
  today: TodayState | null;
};

type ProjectionPanelProps = {
  projection: Projection;
  /** The plan as written — hover flows before the calibration start. */
  pastProjection: Projection;
  /** The plan's own forecast as the past, only while never confirmed. */
  simulatedPast: Projection | null;
  /** Where the plan stands today (see PlanEditorProps). */
  today: TodayState | null;
  /** Confirmation-calibrated plan behind `projection`. */
  baseline: FinancePlanWithLines;
  /** Real monthly snapshots for the chart's past (newest-last). */
  history: PlanHistoryPoint[];
  /** The Calendar view of the switcher (PlanCalendar, built by the parent which
   *  owns the line/debt mutation handlers). Brings its own Card, and puts the
   *  panel's headline at its top. */
  calendar: (header: React.ReactNode) => React.ReactNode;
  /** Right-hand sidebar content (health gauge + cycle figures + debt strategy).
   *  Rendered in the narrow column beside the chart on desktop, stacked below
   *  the chart on mobile. */
  sidebar: React.ReactNode;
  /** Months the chart shows ahead (6 mo … 10 yr), held by the editor. */
  horizonMonths: number;
  onHorizonChange: (months: number) => void;
  /** The chart point the reader picked (its figures fill the sidebar), or
   *  null for today. */
  selectedIndex?: number | null;
  /** A point clicked, with its period's figures; null, null for back to
   *  today (today's own point, a new horizon, another view). */
  onSelectPeriod?: (index: number | null, figures: PeriodFigures | null) => void;
  /** Opens the confirmation dialog — the warning icon's action. */
  onConfirmToday?: () => void;
  /** Base plan overlay when this plan is a scenario (ghost line + delta). */
  ghost?: GhostPlan | null;
  /** Recorded portfolio history for the portfolio series' past segment. */
  portfolioHistory?: { date: Date; value: number }[];
  /** Net-worth milestones annotated on the chart (user preference). */
  milestones?: readonly number[];
  /** Current includePortfolio flag: the chart draws the portfolio when set. */
  portfolioEnabled: boolean;
  /** The account has a trading journal (and the module): the chart draws it. */
  showTrading: boolean;
  /** The current period still waits for a confirmation (main plan only). */
  confirmationDue?: boolean;
  /** The user's last own confirmation (YYYY-MM-DD). */
  lastConfirmedDay?: string | null;
  /** The server's clock for this render — see PlanEditorProps. */
  now: Date;
  initialView: PlanView;
};

// Same UTC-anchored display formatter the chart uses — keeps the header KPIs
// in sync with the chart's month labels even in negative-offset timezones.
const FORMATTER = UTC_MONTH_YEAR;

// Projection horizon presets shown in the top-right of the panel. The window
// always includes ~25% past + 75% future so "today" sits about a quarter of
// the way from the left edge regardless of which horizon is active — that
// keeps the early-history context visible without dominating the forecast.
const HORIZON_PRESETS: ReadonlyArray<{ months: number; label: string }> = [
  { months: 6, label: "6 mo" },
  { months: 12, label: "12 mo" },
  { months: 24, label: "2 yr" },
  { months: 60, label: "5 yr" },
  { months: 120, label: "10 yr" },
];

const TODAY_LABEL = UTC_SHORT_DAY;

/**
 * Projection chart with a header that surfaces the headline number — how much
 * the net worth is expected to grow over the chosen horizon. Preset buttons
 * (12 mo / 2 yr / 5 yr / 10 yr) let the user switch horizons; the chart and KPIs
 * re-render against whatever is selected.
 */
export function ProjectionPanel({
  projection,
  pastProjection,
  simulatedPast,
  today: todayState,
  baseline,
  history,
  calendar,
  sidebar,
  horizonMonths: horizonPick,
  onHorizonChange,
  selectedIndex = null,
  onSelectPeriod,
  onConfirmToday,
  milestones,
  ghost = null,
  portfolioHistory = [],
  portfolioEnabled,
  showTrading,
  confirmationDue = false,
  lastConfirmedDay = null,
  now,
  initialView,
}: ProjectionPanelProps): React.ReactElement {
  // View switcher — Graph (chart) / Table / Calendar. Segmented control (every
  // device) sits at the BOTTOM, Polymarket-style; horizontal swipe on touch
  // changes view too. A plain fade on switch — no horizontal slide, so nothing
  // clips the active view's card.
  const [view, setView] = useState<PlanView>(initialView);
  const goView = (next: PlanView) => {
    // Leaving the chart view unmounts it mid-hover — drop any active preview
    // so the sidebar doesn't stay stuck on a hovered period.
    onSelectPeriod?.(null, null);
    setView(next);
    // Kept in the address so a reload reopens it. The History API, not the
    // router: a router navigation would re-render this dynamic page on the server.
    window.history.replaceState(null, "", hrefWithPlanView(window.location.href, next));
  };
  const swipe = useSwitcherSwipe(view, goView);

  // Horizon — 12 mo by default (held by the editor, which the Portfolio card
  // reads too), never past what the plan projects.
  const maxAvailable = projection.months.length;
  const horizonMonths = Math.min(horizonPick, maxAvailable);

  // Accounting-period anchor (the plan's confirmation day). The window / chart /
  // today-seed all resolve "today" against this so a non-1 anchor lands on the
  // period that actually contains today, not a raw calendar-month bucket.
  const anchorDay = baseline.confirmationDayOfMonth;

  // Chart series: real snapshots (as period closes) for the past, the
  // calibrated projection from today's period on; today's point carries the
  // day-aware position. The End KPI and the table read this same series.
  const chartSeries = useMemo(
    () =>
      alignTodayPoint(
        buildChartSeries(history, projection, horizonMonths, now, anchorDay, simulatedPast),
        todayState,
        anchorDay
      ),
    [history, projection, horizonMonths, now, anchorDay, simulatedPast, todayState]
  );

  // Scenario ghost: the base plan's net worth aligned to this chart's points
  // (matched by accounting period — the base can have a different startMonth).
  // Hidden via the "vs base" chip without losing the alignment work.
  const [showGhost, setShowGhost] = useState(true);
  const ghostValues = useMemo<(number | null)[] | undefined>(() => {
    if (!ghost || !showGhost) return undefined;
    const values = mapGhostValues(chartSeries.points, ghost.projection, anchorDay);
    // The main series' today point is the day-aware position; the ghost is
    // read the same way, or the two show a spurious delta at today.
    if (ghost.today?.status === "in-range" && values[chartSeries.pastCount] != null) {
      values[chartSeries.pastCount] = ghost.today.netWorth;
    }
    // The past is the user's, the same under both plans: the base branches
    // off at today like the scenario does.
    return values.map((v, i) => (i < chartSeries.pastCount ? null : v));
  }, [ghost, showGhost, chartSeries.points, chartSeries.pastCount, anchorDay]);

  // The Portfolio series (see `portfolioSeries`): the same one the
  // dashboard card draws.
  const portfolioValues = useMemo<(number | null)[]>(
    () => portfolioSeries(chartSeries, portfolioHistory, projection, anchorDay, portfolioEnabled),
    [portfolioEnabled, chartSeries, portfolioHistory, projection, anchorDay]
  );
  // Per-point period figures for the sidebar preview (see `pointPeriodFigures`).
  const pointFigures = useMemo<(PeriodFigures | null)[]>(
    () => pointPeriodFigures(chartSeries.points, projection, pastProjection, anchorDay),
    [chartSeries.points, projection, pastProjection, anchorDay]
  );

  // Only an in-range today has a "today" point. Before the plan starts the
  // first point is its first CLOSE (a future period like any other), and the
  // Today KPI holds the opening figures instead.
  const beforeStart = todayState?.status === "before-start";
  const todayIsOnChart = todayState?.status === "in-range";

  // Clicking a point shows its period in the sidebar and marks it on the
  // chart; clicking today's point (or the one already picked) goes back.
  const handleSelectIndex = useCallback(
    (idx: number): void => {
      if ((todayIsOnChart && idx === chartSeries.pastCount) || idx === selectedIndex) {
        onSelectPeriod?.(null, null);
        return;
      }
      onSelectPeriod?.(idx, pointFigures[idx] ?? null);
    },
    [chartSeries.pastCount, onSelectPeriod, pointFigures, selectedIndex, todayIsOnChart]
  );
  const effAnchor = anchorDay > 0 ? anchorDay : 1;
  // Today as the header and the compare dialog read it — see
  // `forecastKpiPoints` (before the start: the opening).
  const { todayPoint } = forecastKpiPoints(chartSeries, todayState);
  const today = todayState?.netWorth ?? todayPoint?.netWorth ?? 0;
  const todayCaption =
    todayState?.status === "before-start"
      ? `Starts ${FORMATTER.format(todayState.periodStart)}`
      : todayState?.status === "after-end"
        ? `Ended ${FORMATTER.format(todayState.periodStart)}`
        : `Today ${TODAY_LABEL.format(now)}`;

  // Table rows: the horizon the picker names, from today's period — plus the
  // closed periods before it the projection still has, as many as the chart
  // shows of the past — so 12 mo is twelve months ahead, not whatever the
  // chart's points happened to span.
  const tableRange = useMemo(() => {
    const months = projection.months;
    if (months.length === 0) return { startIndex: 0, count: 0 };
    const todayIdx = Math.min(
      months.length - 1,
      Math.max(0, periodIndexForDate(months[0].date, effAnchor, now))
    );
    const past = Math.min(todayIdx, Math.max(1, Math.round(horizonMonths * 0.25)));
    return { startIndex: todayIdx - past, count: past + horizonMonths };
  }, [projection, effAnchor, now, horizonMonths]);


  // The last closed period, for the "since" chip beside today's figure.
  // Net worth's change: from the snapshot before this period's confirmation,
  // else the user's last confirmation, else the last close.
  const changeFrom = changeBaseline(
    // A skipped period is a straight-line guess, never a baseline.
    chartSeries.points.slice(0, chartSeries.pastCount).filter((p) => !p.skipped),
    (p) => checkpointLabels(p).time,
    (p) => checkpointLabels(p),
    lastConfirmedDay,
    now,
    effAnchor
  );
  const sinceClose = changeFrom && todayIsOnChart ? today - changeFrom.point.netWorth : null;

  // Every control here is h-8 from `sm` (h-9 to h-10 on a phone, where they
  // step up for a thumb), so the cluster wraps as one row height.
  const viewControls = (
    <div className="flex flex-wrap items-center gap-2">
      {confirmationDue && onConfirmToday && <ConfirmationWarningButton onClick={onConfirmToday} />}
      <ViewSwitcher value={view} onChange={goView} />
    </div>
  );

  // Forecast header (today's net worth + its change since the last close, and
  // the horizon picker) — every view's card opens with it, so the number reads
  // as the headline, as on the dashboard. The calendar has no horizon.
  const forecastHeader = (withHorizon: boolean): React.ReactNode => (
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
      <div className="flex min-w-0 flex-col gap-1">
        <Eyebrow size="sm" as="p" className="flex items-center gap-1.5">
          <SeriesSwatch series={dashboardSeries("netWorth")} />
          {todayCaption}
        </Eyebrow>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <Mono
            as="p"
            className={cn(
              "text-3xl font-semibold sm:text-4xl",
              statToneClass(moneySign(today) >= 0 ? "positive" : "negative")
            )}
          >
            <CountUpCurrency value={today} />
          </Mono>
          {changeFrom && sinceClose !== null && <DeltaChip delta={sinceClose} since={changeFrom.since} />}
        </div>
        {todayState && todayState.receivables > 0 && (
          <Text variant="small" as="p">
            incl. {formatCurrency(todayState.receivables)} owed to you
          </Text>
        )}
      </div>
      <div className="flex flex-col items-start gap-2 xl:items-end">
        {viewControls}
        {withHorizon && (
          <div className="flex flex-wrap items-center gap-2 xl:justify-end">
            {ghost && (
              <Toggle
                variant="outline"
                size="sm"
                pressed={showGhost}
                onPressedChange={setShowGhost}
                className="text-xs max-sm:h-9"
              >
                vs base
              </Toggle>
            )}
            <ToggleGroup
              type="single"
              size="sm"
              value={String(horizonMonths)}
              onValueChange={(v) => {
                if (!v) return;
                // The picked point's index means another month on a new horizon.
                onSelectPeriod?.(null, null);
                onHorizonChange(Number(v));
              }}
              aria-label="Projection horizon"
            >
              {HORIZON_PRESETS.map((preset, i) => (
                <ToggleGroupItem
                  key={preset.months}
                  value={String(preset.months)}
                  // A horizon past the plan's end still runs to it, so it is
                  // off only when it would show nothing the one before shows.
                  disabled={i > 0 && HORIZON_PRESETS[i - 1].months >= maxAvailable}
                >
                  {preset.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        )}
      </div>
    </div>
  );

  return (
    // Polymarket-style hero: the main panel fills 3/4 of the row on desktop, the
    // narrow sidebar (gauge + cycle figures + debt strategy) rides the right
    // 1/4. One column on mobile.
    //
    // The split starts at xl, not lg: beside the app sidebar a 1024px screen
    // leaves the quarter column ~155px, which clipped the figures card (Total
    // debt and Surplus were cut off) and squeezed the strategy names to
    // nothing. Below xl the sidebar cards sit under the panel, two abreast
    // from lg where there is room for both.
    //
    // Equal heights on desktop: the view area is FIXED to the screen's height
    // below the page header (never under 40rem; see "Plan panel" in
    // SPACING.md) — every view (graph / table / calendar) fills exactly that
    // box, scrolling internally when taller — and the sidebar column takes the
    // same value as a min-height so its cards stretch to the same bottom edge
    // (min- rather than fixed, so the expanded strategy picker can grow past
    // it instead of clipping). Keep the two values in sync, and in the
    // skeleton. On mobile everything sizes naturally.
    <div className="grid gap-4 xl:grid-cols-4 xl:items-start">
      {/* min-w-0 on both grid children: grid items default to min-width:auto,
          so wide content (the table, recharts' measured svg) would inflate the
          column past the viewport on mobile instead of shrinking. */}
      <div className="flex min-w-0 flex-col gap-3 xl:col-span-3">
        {/* Active view. Swipe handlers on the stable wrapper; the keyed child
            fades in on switch (no horizontal slide → nothing clips the card's
            border/shadow). The active view brings its own Card. */}
        <div
          className="touch-pan-y xl:h-[max(40rem,calc(100svh-11.5rem))]"
          onTouchStart={swipe.onTouchStart}
          onTouchEnd={swipe.onTouchEnd}
        >
          <div key={view} className="motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200 xl:h-full">
            {view === "calendar" ? (
              calendar(forecastHeader(false))
            ) : (
              <Card className="xl:h-full">
                <CardHeader className="gap-3">{forecastHeader(true)}</CardHeader>
                <CardContent className="xl:min-h-0 xl:flex-1">
                  {view === "chart" ? (
                    <ProjectionChart
                      points={chartSeries.points}
                      pastCount={chartSeries.pastCount}
                      heightClass="h-72 sm:h-80 xl:h-full"
                      onSelectIndex={handleSelectIndex}
                      selectedIndex={selectedIndex}
                      milestones={milestones}
                      todayLabel={todayIsOnChart ? todayCaption : undefined}
                      markToday={!beforeStart}
                      ghostValues={ghostValues}
                      ghostLabel={ghost?.name}
                      portfolioValues={portfolioValues}
                      showTrading={showTrading}
                    />
                  ) : (
                    <ProjectionTable
                      projection={projection}
                      monthsToShow={tableRange.count}
                      startIndex={tableRange.startIndex}
                      currentIndex={todayIsOnChart ? todayState?.periodIndex : undefined}
                      rowStep={rowStepFor(horizonMonths)}
                    />
                  )}
                </CardContent>
              </Card>
            )}
          </div>
        </div>

      </div>

      {/* flex column so the figures card (xl:flex-1, set by the parent) absorbs
          the leftover height and the sidebar's bottom edge lines up with the
          main panel's. */}
      <div className="grid min-w-0 items-start gap-4 md:grid-cols-2 xl:flex xl:min-h-[max(40rem,calc(100svh-11.5rem))] xl:flex-col xl:items-stretch">
        {sidebar}
      </div>

    </div>
  );
}
