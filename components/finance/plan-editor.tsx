"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { GitBranch, Info, MoreHorizontal, Plus, RotateCcw, Star, Unlink, Zap } from "lucide-react";

import { PageHeader } from "@/components/portal/page-header";
import { PhoneHeader } from "@/components/portal/phone-header";
import { ThumbBar } from "@/components/portal/thumb-bar";
import { ChartStandIn } from "@/components/portal/dashboard-card-skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { deferred, useWarm } from "@/components/ui/deferred";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { statToneClass } from "@/components/ui/stat-card";
import { Eyebrow, Mono, Text } from "@/components/ui/typography";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

import { cn } from "@/lib/utils";
import { formatCurrency, moneySign } from "@/lib/utils/format";
import { periodIndexForDate } from "@/lib/finance/period";
import { rowStepFor } from "@/lib/finance/table-rows";
import { UTC_MONTH_YEAR, UTC_SHORT_DAY } from "@/lib/utils/date";
import { DEFAULT_PLAN_VIEW, hrefWithPlanView, type PlanView } from "@/lib/finance/plan-view";
import {
  alignTodayPoint,
  buildChartSeries,
  describeDebtFree,
  forecastKpiPoints,
  formatDebtFree,
  mapGhostValues,
  portfolioSeries,
  type PlanHistoryPoint,
} from "@/lib/finance/chart-series";
import { changeBaseline, checkpointLabels } from "@/lib/finance/dashboard";
import {
  confirmationPrefill,
  currentPeriodFigures,
  horizonLabel,
  monthAtHorizon,
  pointPeriodFigures,
  type BreakdownItem,
  type PeriodFigures,
} from "@/lib/finance/plan-period-figures";
import type {
  DebtStrategy,
  FinancePlanWithLines,
  InvestmentMethodOption,
  Projection,
  StrategyComparison,
  TodayState,
} from "@/types/finance";
import type { PlanSheetSetup } from "@/types/plan-sheet";
import type { TradingSummary } from "@/types/trading";

import { PlanSheetCard } from "./sheet/plan-sheet-card";
import { ConfirmationWarningButton, useDailyConfirmation } from "./confirmation-due";
import { CountUpCurrency } from "./count-up";
import { DeltaChip } from "./delta-chip";
import { dashboardSeries, type DashboardSeries } from "./dashboard-finance-series";
import { FinancialHealthDonut } from "./financial-health-donut";
import { PlanDebtEditor } from "./plan-debt-editor";
import { PlanFormSkeleton } from "./plan-form-skeleton";
import { PlanLineEditor } from "./plan-line-editor";
import { PortfolioCard, ScenarioDeltaCard, TradingCard } from "./plan-side-cards";
import { ViewSwitcher, useSwitcherSwipe } from "./plan-view-switcher";
import { SeriesSwatch } from "./series-swatch";
import { settle, usePlanMutations } from "./use-plan-mutations";
import { usePlanDevTools } from "./use-plan-dev-tools";

// Recharts is one of the heaviest deps in the app — lazy-load the chart so the
// projection editor's initial bundle stays small. The skeleton matches the
// rendered chart's responsive height so swapping in the real chart doesn't
// shift the hero (it's the first thing on screen).
// The calendar is the largest module in the editor and the table is the least
// visited view; neither is on screen until the reader switches to it, so they
// join the chart in loading on demand.
const PlanCalendar = dynamic(
  () => import("./plan-calendar").then((mod) => mod.PlanCalendar),
  { loading: () => <Skeleton className="min-h-80 w-full" /> }
);

// Asked for once a period: fetched when it is due, not with every plan page.
const loadConfirmation = (): Promise<typeof import("./confirmation-dialog")> =>
  import("./confirmation-dialog");
const ConfirmationDialog = deferred(() => loadConfirmation().then((mod) => mod.ConfirmationDialog));

// The Settings form carries zod, react-hook-form and the form itself, and the
// page opens on Overview.
const loadPlanForm = (): Promise<typeof import("./plan-form")> => import("./plan-form");
const PlanForm = dynamic(() => loadPlanForm().then((mod) => mod.PlanForm), {
  loading: () => <PlanFormSkeleton />,
});

const ProjectionTable = dynamic(
  () => import("./projection-table").then((mod) => mod.ProjectionTable),
  { loading: () => <Skeleton className="h-72 w-full" /> }
);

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

/**
 * Animates toward `target` whenever it changes (easeOutQuint, like the health
 * donut), so the sidebar figures count up/down on hover instead of snapping.
 * Initial render starts AT the target — no mount animation. With reduced
 * motion the figure simply changes.
 */
function useAnimatedNumber(target: number, duration = 350): number {
  const reducedMotion = usePrefersReducedMotion();
  const [display, setDisplay] = useState(target);
  useEffect(() => {
    if (reducedMotion) return;
    let cancelled = false;
    let from: number | null = null;
    const start = performance.now();
    const ease = (t: number) => 1 - Math.pow(1 - t, 5);
    const tick = (now: number) => {
      if (cancelled) return;
      const t = Math.min(1, (now - start) / duration);
      setDisplay((curr) => {
        if (from === null) from = curr;
        return from + (target - from) * ease(t);
      });
      if (t < 1) requestAnimationFrame(tick);
    };
    const raf = requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [target, duration, reducedMotion]);
  return reducedMotion ? target : display;
}

/** Base plan overlay data for scenario plans (plans with basedOnPlanId). */
type GhostPlan = {
  name: string;
  color: string;
  /** The base plan's calibrated projection, as its own page shows it. */
  projection: Projection;
  /** The base plan's day-aware position today, for the ghost's today point. */
  today: TodayState | null;
};

type PlanEditorProps = {
  plan: FinancePlanWithLines;
  /** Plan calibrated from the latest confirmation (on its day) — drives every
   *  figure. The raw `plan` is what the line/debt editors mutate. */
  baseline: FinancePlanWithLines;
  projection: Projection;
  /** The plan as written — flows for hovered periods before the calibration
   *  start. Equals `projection` while the plan has no confirmation. */
  pastProjection: Projection;
  /** The plan's own forecast as the chart's past, only while it has never been
   *  confirmed; null once real confirmed values exist. */
  simulatedPast: Projection | null;
  /** Where the plan stands today — THE "today" figure (KPI, chart dot,
   *  sidebar debt, confirmation pre-fill). */
  today: TodayState | null;
  /** Real snapshots for the chart's past (oldest first). */
  history: PlanHistoryPoint[];
  comparison: StrategyComparison | null;
  investmentMethods: InvestmentMethodOption[];
  /** Base plan overlay when this plan is a scenario. */
  ghost?: GhostPlan | null;
  /** This scenario projected on the same footing as `ghost.projection`. */
  scenarioBasis?: Projection | null;
  /** Recorded portfolio value history — the past of the portfolio series. */
  portfolioHistory?: { date: Date; value: number }[];
  /** Net-worth milestones from the user's global preference. */
  milestones?: readonly number[];
  title: string;
  description: string;
  /** When set, renders the header's back link to here. */
  backHref?: string;
  /** The reader's calendar day (UTC midnight), resolved on the server in their
   *  time zone. Everything "today" derives from it. */
  now: Date;
  /** The main plan's current period has no confirmation yet. */
  confirmationDue?: boolean;
  /** The user's last own confirmation (YYYY-MM-DD): net worth's change is from there. */
  lastConfirmedDay?: string | null;
  /** The Overview view the page opens on, read from `?view=`. */
  initialView?: PlanView;
  /** The trading journal's balance and pace; null without a journal (or with the module off). */
  trading?: TradingSummary | null;
  /** The Portfolio module is on for the account: off, the plan shows none of it. */
  portfolioOn?: boolean;
  /** The account runs investment methods: only then does the Portfolio card
   *  break the managed margin out from its own money. */
  managesMoney?: boolean;
  /** The plan's Google Sheet link; null where spreadsheet checks are not available. */
  sheetSetup?: PlanSheetSetup | null;
  /** `?google=`, as the Google sign-in left it. */
  googleSignIn?: string;
  /** The tab the page opens on: Settings when it returns from the Google sign-in. */
  initialTab?: "overview" | "setup" | "settings";
};

export function PlanEditor({
  plan,
  baseline,
  projection,
  pastProjection,
  simulatedPast,
  today: todayState,
  history,
  comparison,
  investmentMethods,
  ghost = null,
  scenarioBasis = null,
  portfolioHistory = [],
  milestones,
  title,
  description,
  backHref,
  now,
  confirmationDue = false,
  lastConfirmedDay = null,
  initialView = DEFAULT_PLAN_VIEW,
  trading = null,
  portfolioOn = true,
  managesMoney = false,
  sheetSetup = null,
  googleSignIn,
  initialTab = "overview",
}: PlanEditorProps) {
  const mutations = usePlanMutations(plan);
  const { isPending } = mutations;

  const {
    index: currentPeriodIdx,
    anchorDay: effectiveAnchorDay,
    isPeriodMode,
    periodLabel,
    confirmDialogLabel,
    incomeLabel,
    income,
    livingExpenses,
    minDebtPayments,
    fixedOutflow,
    totalDebt,
    incomeItems,
    expenseItems,
    debtPaymentItems,
    debtBalanceItems,
    owedToYou,
    owedItems,
    debtFreeLabel,
  } = currentPeriodFigures({ plan, baseline, projection, today: todayState, now });
  // Pre-fill for the confirmation dialog — and for the Settings form's
  // balance fields.
  const prefill = confirmationPrefill(baseline, todayState);

  // A period picked on the chart: the sidebar shows THAT period's figures until
  // the reader goes back to today. Hovering only shows the chart's tooltip —
  // a sidebar that changed under every pointer move read as flicker.
  const [picked, setPicked] = useState<{ index: number; figures: PeriodFigures } | null>(null);
  const hoverFigures = picked?.figures ?? null;
  // The chart's horizon, here so the Portfolio card reads the same window.
  const [horizonMonths, setHorizonMonths] = useState(12);
  const isPreview = hoverFigures !== null;
  const dIncome = hoverFigures?.income ?? income;
  const dLivingExpenses = hoverFigures?.livingExpenses ?? livingExpenses;
  const dMinDebtPayments = hoverFigures?.minDebtPayments ?? minDebtPayments;
  const dFixedOutflow = dLivingExpenses + dMinDebtPayments;
  const dTotalDebt = hoverFigures?.totalDebt ?? totalDebt;

  // The row is living expenses PLUS debt minimums (the gauge numerator), so it
  // must not be called "Living expenses": the Surplus breakdown uses that name
  // for the expenses alone, and the two showed different figures.
  // One name in both modes: "Period expenses & debt" is wider than the 188px
  // this rail has at 1280 and broke onto two lines beside its figure. The
  // eyebrow over the rows already says which span they cover.
  const expensesLabel = "Expenses & debt";

  // Controlled tab value. Overview is the primary surface (it hosts the
  // Graph / Table / Calendar view-switcher); Setup / Settings are reached via
  // the More dropdown.
  const [tab, setTab] = useState<"overview" | "setup" | "settings">(initialTab);
  // Settings is drawn from the first sign of a visit, then stays mounted so
  // unsaved edits and a running spreadsheet check survive a change of tab.
  const [settingsSeen, setSettingsSeen] = useState(initialTab === "settings");
  const settingsIntent = {
    onPointerEnter: () => setSettingsSeen(true),
    onFocus: () => setSettingsSeen(true),
  };
  useWarm(loadPlanForm);
  const setupTabRef = useRef<HTMLButtonElement>(null);
  const phoneSetupTabRef = useRef<HTMLButtonElement>(null);
  const addIncome = useRef<() => void>(null);
  const addExpense = useRef<() => void>(null);
  const addDebt = useRef<() => void>(null);

  // The payoff comparison is drawn inside the Settings form's Debt
  // acceleration card and saves on its own. Only meaningful when the plan has
  // debts.
  const currentStrategy: DebtStrategy = plan.debtStrategy;
  // A plan with no lines projects a flat balance: three zeros say nothing,
  // the next step does.
  const isBlank =
    plan.incomes.length === 0 && plan.expenses.length === 0 && plan.debts.length === 0;
  const debtComparison = plan.debts.length > 0 ? comparison : null;

  // Opens by itself once a day while the main plan's period is unconfirmed,
  // as on the dashboard: a skip there or here holds for both until tomorrow.
  const confirmation = useDailyConfirmation(plan.id, plan.isMain && confirmationDue);
  const confirmOpen = confirmation.open;
  useWarm(loadConfirmation);
  const openConfirmation = confirmation.show;
  usePlanDevTools(openConfirmation);

  const horizonMonth = monthAtHorizon(projection, currentPeriodIdx, horizonMonths);
  // The description sits behind an icon: under the title it was a line of
  // help pushing the chart down on every visit.
  const about = (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          tabIndex={0}
          className="relative inline-flex size-6 shrink-0 cursor-help items-center justify-center rounded-md text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50 pointer-coarse:after:absolute pointer-coarse:after:-inset-1.5"
        >
          <Info className="size-3" aria-hidden="true" />
          <span className="sr-only">About this plan: {description}</span>
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">{description}</TooltipContent>
    </Tooltip>
  );
  const moreMenu = (variant: "outline" | "ghost"): React.ReactElement => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant={variant} size="icon" aria-label="More plan actions">
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem disabled={isPending} onSelect={() => settle(mutations.createScenario())}>
          <GitBranch />
          Create scenario
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
  return (
    <Tabs
      value={tab}
      onValueChange={(v) => {
        setTab(v as typeof tab);
        if (v === "settings") setSettingsSeen(true);
      }}
      className="gap-6"
    >
      {/* Title, tabs and the rest of the plan's actions share one header row
          so the chart starts higher; it wraps to two rows on phones. */}
      {backHref && (
        <PhoneHeader back={{ href: backHref, label: "Plans" }} title={title} heading>
          {about}
          {moreMenu("ghost")}
        </PhoneHeader>
      )}
      {/* On a phone the top bar has the way back, the name and the menu; what
          is left of this header there is the plan's two side notes. */}
      {backHref && (ghost || periodLabel) && (
        <div className="flex flex-wrap items-center gap-2 md:hidden">
          {ghost && (
            <Badge variant="outline" className="max-w-full min-w-0">
              <GitBranch />
              <span className="truncate">Based on: {ghost.name}</span>
            </Badge>
          )}
          {periodLabel && (
            <Text variant="small" as="span" className="tabular-nums">
              Current period · {periodLabel}
            </Text>
          )}
        </div>
      )}
      <PageHeader
        size="compact"
        className={backHref ? "max-md:hidden" : undefined}
        back={backHref ? { href: backHref, label: "Plans" } : undefined}
        title={title}
        badge={
          <>
            {about}
            {ghost && (
              <Badge variant="outline" className="max-w-full min-w-0">
                <GitBranch />
                <span className="truncate">Based on: {ghost.name}</span>
              </Badge>
            )}
            {/* Beside the title rather than under it: one line less above the chart. */}
            {periodLabel && (
              <Text variant="small" as="span" className="tabular-nums">
                Current period · {periodLabel}
              </Text>
            )}
          </>
        }
        actions={
          <>
            <TabsList className="max-md:hidden">
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger ref={setupTabRef} value="setup">Setup</TabsTrigger>
              <TabsTrigger value="settings" {...settingsIntent}>Settings</TabsTrigger>
            </TabsList>
            {/* A phone switches part of the plan from where the thumb is,
                whatever it has scrolled to. */}
            <ThumbBar phoneOnly>
              <TabsList className="h-14 min-w-0 flex-1 shadow-lg">
                <TabsTrigger value="overview" className="px-2">Overview</TabsTrigger>
                <TabsTrigger ref={phoneSetupTabRef} value="setup" className="px-2">Setup</TabsTrigger>
                <TabsTrigger value="settings" className="px-2" {...settingsIntent}>Settings</TabsTrigger>
              </TabsList>
              {/* Setup's three tables each have an Add at their own top; the
                  thumb gets one, and asks which. */}
              {tab === "setup" && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button size="icon" className="w-14" aria-label="Add income, an expense or a debt">
                      <Plus />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" side="top">
                    <DropdownMenuItem onSelect={() => addIncome.current?.()}>Income</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => addExpense.current?.()}>Expense</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => addDebt.current?.()}>Debt</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </ThumbBar>
            {moreMenu("outline")}
          </>
        }
      />

      <TabsContent value="overview" className="flex flex-col gap-6">
        <ProjectionPanel
          projection={projection}
          pastProjection={pastProjection}
          simulatedPast={simulatedPast}
          today={todayState}
          baseline={baseline}
          history={history}
          ghost={ghost}
          portfolioHistory={portfolioHistory}
          portfolioEnabled={plan.includePortfolio && portfolioOn}
          showTrading={trading !== null}
          horizonMonths={horizonMonths}
          onHorizonChange={setHorizonMonths}
          selectedIndex={picked?.index ?? null}
          onSelectPeriod={(index, figures) =>
            setPicked(index !== null && figures ? { index, figures } : null)
          }
          milestones={milestones}
          // Only the main plan records reality; a what-if reads its past.
          onConfirmToday={plan.isMain ? openConfirmation : undefined}
          confirmationDue={plan.isMain && confirmationDue}
          lastConfirmedDay={lastConfirmedDay}
          initialView={initialView}
          now={now}
          calendar={(header) => (
            <PlanCalendar
              plan={plan}
              today={now}
              header={header}
              projections={[projection, pastProjection]}
              onAddIncome={mutations.addIncome}
              onAddExpense={mutations.addExpense}
              onUpdateIncome={mutations.updateIncome}
              onUpdateExpense={mutations.updateExpense}
              onUpdateDebt={mutations.updateDebt}
              onUpsertOverride={mutations.upsertOverride}
              onDeleteOverride={mutations.deleteOverride}
            />
          )}
          sidebar={
            // Condensed Polymarket-style rail (right 1/4 on desktop, stacked
            // under the chart on mobile): a figures card — health gauge on top,
            // cycle figures as compact rows (tap a row for its breakdown) — and,
            // below it, the debt payoff strategy card when the plan has debts.
            <>
            {/* The preview chip straddles the card's top edge, and `Card`
                clips its children (`overflow-hidden`) — so it has to be a
                SIBLING of the card, not a child, or it renders sliced in half.
                This wrapper is what it positions against. */}
            {/* No min-h-0: the column may grow past the main panel rather
                than clip this card (the fixed-height column cut off Total
                debt and Surplus once the strategy card grew). */}
            <div className="relative flex flex-col md:row-span-2 xl:flex-1">
              {isPreview && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-2.5 left-1/2 z-10 -translate-x-1/2 rounded-full border bg-popover px-2.5 py-0.5 text-2xs font-medium shadow-sm"
                >
                  {hoverFigures.label}
                </div>
              )}
            <Card
              className={cn(
                // xl:flex-1 — fills the sidebar column so its bottom edge
                // tracks the main panel's fixed height (see ProjectionPanel's
                // grid). Below xl the cards sit top-aligned, unstretched.
                "transition-[background-color,box-shadow] duration-200 xl:flex-1",
                // Card already draws the ring; the preview only darkens it.
                isPreview && "bg-muted/40 ring-foreground/10"
              )}
            >
              <CardContent className="flex flex-col gap-3">
                {isBlank ? (
                  <PlanSetupPrompt
                    onSetUp={() => {
                      setTab("setup");
                      // The prompt unmounts with its tab: focus goes with the
                      // reader, to whichever tab row this screen is showing.
                      const shown = [setupTabRef, phoneSetupTabRef].find(
                        (ref) => ref.current?.getClientRects().length
                      );
                      shown?.current?.focus();
                    }}
                  />
                ) : (
                <>
                <div className="relative flex flex-col items-center gap-1.5">
                  {isPreview && (
                    <Button
                      variant="outline"
                      size="xs"
                      className="absolute top-0 right-0"
                      onClick={() => setPicked(null)}
                    >
                      <RotateCcw />
                      Today
                    </Button>
                  )}
                  <FinancialHealthDonut
                    obligations={dFixedOutflow}
                    income={dIncome}
                    size={120}
                    showFooter={false}
                  />
                  <Eyebrow size="sm" as="p">
                    {isPeriodMode ? "Period health" : "Monthly health"}
                  </Eyebrow>
                </div>
                <div>
                  <StatRow
                    label={incomeLabel}
                    value={dIncome}
                    description="Every income landing in the current period."
                    breakdown={
                      <BreakdownList
                        items={incomeItems}
                        emptyLabel="No income sources yet"
                        total={income}
                      />
                    }
                  />
                  <StatRow
                    label={expensesLabel}
                    value={dFixedOutflow}
                    description="Expenses and debt minimums due this period."
                    breakdown={
                      <BreakdownList
                        groups={[
                          { heading: "Expenses", items: expenseItems },
                          { heading: "Debt minimums", items: debtPaymentItems },
                        ]}
                        emptyLabel="No fixed obligations yet"
                        total={fixedOutflow}
                      />
                    }
                  />
                  <StatRow
                    label="Total debt"
                    series={dashboardSeries("debt")}
                    value={dTotalDebt}
                    description="What each debt stands at today."
                    hint={plan.debts.length === 0 ? undefined : debtFreeLabel}
                    breakdown={
                      <BreakdownList
                        items={debtBalanceItems}
                        emptyLabel="No active debts"
                        total={totalDebt}
                      />
                    }
                  />
                  {owedToYou > 0 && (
                    <StatRow
                      label="Owed to you"
                      series={dashboardSeries("receivables")}
                      value={owedToYou}
                      description="Money still to be paid back to you, counted in net worth."
                      breakdown={
                        <BreakdownList items={owedItems} emptyLabel="Nothing owed to you" total={owedToYou} />
                      }
                    />
                  )}
                </div>
                </>
                )}
              </CardContent>
            </Card>
            </div>
            {ghost && scenarioBasis && (
              <ScenarioDeltaCard
                ghost={ghost}
                scenario={scenarioBasis}
                anchorDay={effectiveAnchorDay}
                today={now}
              />
            )}
            {portfolioOn && (
            <PortfolioCard
              enabled={plan.includePortfolio}
              managesMoney={managesMoney}
              today={{
                managed:
                  (todayState?.portfolioValue ?? projection.months[currentPeriodIdx]?.portfolioValue ?? 0) -
                  (todayState?.portfolioClaims ?? 0),
                own: todayState?.investments ?? projection.months[currentPeriodIdx]?.investments ?? 0,
              }}
              horizonLabel={horizonLabel(projection, currentPeriodIdx, horizonMonths)}
              atHorizon={
                horizonMonth
                  ? { managed: horizonMonth.portfolioValue - (horizonMonth.portfolioClaims ?? 0), own: horizonMonth.investments }
                  : null
              }
            />
            )}
            {trading && (
              <TradingCard
                today={todayState?.tradingValue ?? trading.balance}
                atHorizon={horizonMonth?.tradingValue ?? null}
                horizonMonths={horizonMonths}
              />
            )}
            </>
          }
        />
      </TabsContent>

      <TabsContent value="setup" className="flex flex-col gap-6">
        <Card>
          <CardContent>
            <PlanLineEditor
              variant="income"
              adder={addIncome}
              title="Income"
              description="Recurring income or one-time receipts."
              emptyLabel="No income sources yet"
              lines={plan.incomes}
              today={now}
              schedule={{ startMonth: plan.startMonth, overrides: plan.overrides }}
              addLabel="Add income"
              onAdd={mutations.addIncome}
              onUpdate={mutations.updateIncome}
              onDelete={mutations.deleteIncome}
            />
          </CardContent>
        </Card>

        <Card>
          <CardContent>
            <PlanLineEditor
              variant="expense"
              adder={addExpense}
              title="Expenses"
              description="Recurring expenses or one-time payments."
              emptyLabel="No expense categories yet"
              lines={plan.expenses}
              today={now}
              addLabel="Add expense"
              onAdd={mutations.addExpense}
              onUpdate={mutations.updateExpense}
              onDelete={mutations.deleteExpense}
            />
          </CardContent>
        </Card>

        <Card>
          <CardContent>
            <PlanDebtEditor
              adder={addDebt}
              debts={plan.debts}
              onAdd={mutations.addDebt}
              onUpdate={mutations.updateDebt}
              onDelete={mutations.deleteDebt}
            />
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent
        value="settings"
        forceMount
        // One column for every card: the form is a reading width, and cards
        // left at full width beside it looked like a different page.
        className="flex w-full max-w-3xl flex-col gap-6 data-[state=inactive]:hidden"
      >
        {settingsSeen && (
          <>
            <MainPlanToggle plan={plan} onMakeMain={mutations.makeMain} pending={isPending} />
            {plan.basedOnPlanId && (
              <Card>
                <CardContent className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <GitBranch className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <div className="flex flex-col gap-0.5">
                      <Text weight="medium">Scenario plan</Text>
                      <Text variant="small">
                        {ghost
                          ? `Based on "${ghost.name}" — its projection shows as a reference line on this plan's chart.`
                          : "Linked to a base plan that could not be loaded."}
                      </Text>
                    </div>
                  </div>
                  <ConfirmAction
                    title="Detach from the base plan?"
                    description={
                      ghost
                        ? `This plan stops being a scenario of “${ghost.name}”: its reference line leaves the chart and the comparison with it goes away. Both plans keep all their entries.`
                        : "This plan stops being a scenario: the link to its base plan is removed. Its entries stay."
                    }
                    confirmLabel="Detach"
                    cancelLabel="Keep it linked"
                    onConfirm={() => settle(mutations.detachFromBase())}
                  >
                    <Button type="button" variant="outline" size="sm" disabled={isPending}>
                      {isPending ? <Spinner /> : <Unlink />}
                      Detach
                    </Button>
                  </ConfirmAction>
                </CardContent>
              </Card>
            )}
            {sheetSetup && <PlanSheetCard planId={plan.id} setup={sheetSetup} signInResult={googleSignIn} />}
            {/* Mounted for good once seen, so re-seeded by key: whenever what the form was
                given changes on the server (a save, the assistant, the strategy),
                a form left as it was would save the old
                figures back over the new ones. */}
            <PlanForm
              key={planFormSeed(plan)}
              plan={plan}
              current={prefill}
              investmentMethods={investmentMethods}
              hasDebts={plan.debts.length > 0}
              debtStrategy={
                debtComparison && (
                  <StrategyPicker
                    comparison={debtComparison}
                    currentStrategy={currentStrategy}
                    onChange={mutations.changeStrategy}
                    pending={isPending}
                    hadDebt={projection.hadDebt}
                    anchorDay={effectiveAnchorDay}
                    today={now}
                  />
                )
              }
            />
          </>
        )}
      </TabsContent>

      {/* The confirmation dialog for the CURRENT period. Reached by clicking
          today's point on the chart (clicking any other point compares that
          period instead), and force-openable from the dev drawer's Finance
          section. Saving it writes a real confirmation and recalibrates the
          projection, exactly like the dashboard prompt. */}
      {/* Mounted only while open: the dialog seeds its inputs from props once,
          so a debt added after mount, or figures refreshed by an edit, would
          otherwise never reach it (and a new debt was confirmed at $0). */}
      {confirmOpen && (
        <ConfirmationDialog
          open
          onOpenChange={(next) => {
            if (!next) confirmation.close();
          }}
          onSkip={confirmation.dismissForToday}
          onSaved={confirmation.dismissForToday}
          planId={plan.id}
          planName={plan.name}
          monthLabel={confirmDialogLabel}
          projected={prefill}
          debts={plan.debts}
        />
      )}
    </Tabs>
  );
}

/**
 * Banner card in the Settings tab that surfaces whether THIS plan is the
 * user's main plan, and offers a one-click promotion when it isn't.
 * `onMakeMain` runs through the editor's `wrap`, so its failure toast stays
 * consistent with every other server-action button.
 */
function MainPlanToggle({
  plan,
  onMakeMain,
  pending,
}: {
  plan: FinancePlanWithLines;
  onMakeMain: () => Promise<void>;
  pending: boolean;
}): React.ReactElement {
  return (
    <Card>
      <CardContent className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Star
            aria-hidden="true"
            className={cn(
              "size-5 shrink-0",
              plan.isMain ? "fill-warning text-warning" : "text-muted-foreground"
            )}
          />
          <div className="flex flex-col gap-0.5">
            <Text weight="medium">
              {plan.isMain ? "Main plan" : "Set as main plan"}
            </Text>
            <Text variant="small">
              {plan.isMain
                ? "This is the plan the dashboard follows and the only one that fires the monthly confirmation prompt."
                : "Make this the plan the dashboard follows. The current main plan will lose the flag."}
            </Text>
          </div>
        </div>
        {!plan.isMain && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() => settle(onMakeMain())}
          >
            {pending && <Spinner />}
            Make main
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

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
  /** The chart point the reader picked (its figures fill the sidebar), or
   *  null for today. */
  /** Months the chart shows ahead (6 mo … 10 yr), held by the editor. */
  horizonMonths: number;
  onHorizonChange: (months: number) => void;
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

const STRATEGY_LABEL: Record<DebtStrategy, string> = {
  avalanche: "Avalanche",
  snowball: "Snowball",
  none: "No acceleration",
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
function ProjectionPanel({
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
}: ProjectionPanelProps) {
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

function StrategyPicker({
  comparison,
  currentStrategy,
  onChange,
  pending,
  hadDebt,
  anchorDay,
  today,
}: {
  comparison: StrategyComparison;
  currentStrategy: DebtStrategy;
  onChange: (next: DebtStrategy) => Promise<void>;
  pending: boolean;
  hadDebt: boolean;
  anchorDay: number;
  today: Date;
}) {
  const rows: { key: DebtStrategy; data: StrategyComparison["avalanche"] }[] = [
    { key: "avalanche", data: comparison.avalanche },
    { key: "snowball", data: comparison.snowball },
    { key: "none", data: comparison.none },
  ];
  const minInterest = Math.min(
    comparison.avalanche.totalInterestPaid,
    comparison.snowball.totalInterestPaid,
    comparison.none.totalInterestPaid
  );
  // Every row is run with the plan's own surplus-to-debts share, so it
  // describes what selecting it would actually do.
  const surplusPct = Math.round(comparison.surplusToDebtsPercent * 100);

  return (
    <div className="flex flex-col gap-2">
      <Text variant="small" as="p" className="text-2xs">
        {surplusPct === 0
          ? "Total interest each one costs. No surplus goes to debt, so they only decide where a paid-off debt's minimum goes next. Turn on “Apply surplus to debts” above to pay down faster."
          : `Total interest each one costs, with ${surplusPct}% of surplus to debt. Picking one saves it.`}
      </Text>
      {/* Not `disabled` while saving: that would disable the radio that has
          just taken focus and drop the keyboard to <body>. */}
      <RadioGroup
        value={currentStrategy}
        onValueChange={(v) => {
          if (!pending) settle(onChange(v as DebtStrategy));
        }}
        aria-labelledby="debt-strategy-heading"
        aria-busy={pending}
        className="gap-1.5"
      >
        {rows.map(({ key, data }) => {
          // What this option costs against the cheapest one — the number that
          // actually decides it, so it sits on the row instead of behind a click.
          const costVsBest = data.totalInterestPaid - minInterest;
          const isCheapest = costVsBest < 0.5;
          const id = `debt-strategy-${key}`;
          // Every row is about payoff, so "Debt-free in" is implied: dropping
          // it keeps the line to one row in the narrow sidebar.
          const debtFree = formatDebtFree(
            describeDebtFree({ hadDebt, debtFreeDate: data.debtFreeDate }, anchorDay, today)
          ).replace(/^Debt-free in /, "in ");
          return (
            <label
              key={key}
              htmlFor={id}
              className="flex w-full cursor-pointer items-start gap-2 rounded-md border px-2.5 py-1.5 transition hover:bg-muted/30 has-data-checked:border-primary has-data-checked:bg-primary/5"
            >
              {/* Two lines, not two columns: side by side, the debt-free text
                  took the whole width of the narrow sidebar and squeezed the
                  strategy's own name down to nothing. */}
              <RadioGroupItem id={id} value={key} className="mt-px" />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate text-xs font-medium">
                      {STRATEGY_LABEL[key]}
                    </span>
                    {isCheapest && (
                      <Zap className="size-3 shrink-0 text-warning" aria-hidden="true" />
                    )}
                  </span>
                  {/* The cheapest row states the interest itself; the others
                      what they cost on top of it. */}
                  <Mono
                    className={cn(
                      "shrink-0 text-2xs",
                      isCheapest ? "text-success" : "text-muted-foreground"
                    )}
                  >
                    {isCheapest
                      ? formatCurrency(data.totalInterestPaid)
                      : `+${formatCurrency(costVsBest)}`}
                    <span className="sr-only">
                      {isCheapest ? " interest, the cheapest" : " more interest"}
                    </span>
                  </Mono>
                </span>
                <Mono className="text-2xs text-muted-foreground">{debtFree}</Mono>
              </span>
            </label>
          );
        })}
      </RadioGroup>
    </div>
  );
}

/** What the Overview's figures card says while a plan has no lines at all. */
function PlanSetupPrompt({ onSetUp }: { onSetUp: () => void }): React.ReactElement {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <Eyebrow size="sm" asChild>
          <h2>Set up this plan</h2>
        </Eyebrow>
        <Text variant="small">
          So far it only knows what you hold today. Tell it what comes in and what goes out, and
          the chart shows where that takes you.
        </Text>
      </div>
      <ol className="flex flex-col gap-2">
        {[
          ["Income", "Your salary and anything else you receive."],
          ["Expenses", "Rent, bills, and what a normal month costs."],
          ["Debts", "Cards and loans, if you have any."],
        ].map(([title, detail], i) => (
          <li key={title} className="flex items-start gap-3">
            <Mono className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-2xs">
              {i + 1}
            </Mono>
            <span className="flex flex-col">
              <Text as="span" variant="small" weight="medium" className="text-foreground">
                {title}
              </Text>
              <Text as="span" variant="small">
                {detail}
              </Text>
            </span>
          </li>
        ))}
      </ol>
      <Button onClick={onSetUp} className="self-start">
        Add income and expenses
      </Button>
    </div>
  );
}

/**
 * Compact label/value row for the condensed Overview sidebar. Tapping a row
 * (when it has a `breakdown`) opens the per-line detail in a dialog — which is
 * already a bottom sheet on phones.
 */
function StatRow({
  label,
  series,
  value,
  tone,
  hint,
  description,
  breakdown,
}: {
  label: string;
  /** The chart series this figure reads, whose swatch keys it as on the dashboard. */
  series?: DashboardSeries;
  value: number;
  tone?: "positive" | "negative";
  /** Optional one-line context shown under the value (e.g. "Debt-free in 8 mo"). */
  hint?: string;
  /** One line under the breakdown dialog's title. */
  description?: string;
  breakdown?: React.ReactNode;
}) {
  // Count up/down toward the latest value (e.g. while a chart point is
  // hovered) instead of snapping. No-op on mount and for static values.
  const animatedValue = useAnimatedNumber(value);

  const inner = (
    <>
      <Text variant="small" as="span" className="flex items-center gap-1.5">
        {series && <SeriesSwatch series={series} />}
        {label}
      </Text>
      <Mono
        className={cn(
          "shrink-0 text-sm font-semibold",
          tone === "positive" && "text-success",
          tone === "negative" && "text-destructive"
        )}
      >
        {formatCurrency(animatedValue)}
      </Mono>
      {/* A line of its own: beside the figure it set the column's width, and
          "Total debt" broke in two to make room for "Debt-free in 4 mo". */}
      {hint && (
        <Text variant="small" as="span" className="basis-full text-right text-2xs">
          {hint}
        </Text>
      )}
    </>
  );

  const rowClass = "flex flex-wrap items-center justify-between gap-x-3 border-t py-2";

  if (!breakdown) {
    return <div className={rowClass}>{inner}</div>;
  }

  return (
    <Dialog>
      <DialogTrigger asChild>
        {/* No aria-label: it would replace the visible figure in the name. */}
        <button
          type="button"
          className={cn(rowClass, "w-full cursor-pointer text-left transition hover:bg-muted/30")}
        >
          {inner}
          <span className="sr-only">, show breakdown</span>
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{label}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {breakdown}
      </DialogContent>
    </Dialog>
  );
}

type BreakdownGroup = { heading?: string; items: BreakdownItem[] };

function BreakdownList({
  items,
  groups,
  emptyLabel,
  total,
}: {
  items?: BreakdownItem[];
  groups?: BreakdownGroup[];
  emptyLabel: string;
  total: number;
}) {
  // Normalise to one shape: a list of groups. Callers can pass either a flat
  // `items` (single anonymous group) or pre-grouped `groups` with headings.
  const sections: BreakdownGroup[] = groups ?? [{ items: items ?? [] }];
  const hasAny = sections.some((g) => g.items.length > 0);
  if (!hasAny) {
    return <EmptyState title={emptyLabel} />;
  }
  return (
    // min-w-0: DialogContent is a grid, and a grid item is as wide as its
    // longest unbreakable word — one long line name pushed every amount off
    // the side of the sheet instead of truncating.
    <div className="flex min-w-0 flex-col gap-3 text-sm">
      {sections.map((section, gi) =>
        section.items.length === 0 ? null : (
          <div key={gi} className="flex flex-col gap-1.5">
            {section.heading && (
              <Eyebrow size="sm" as="div">
                {section.heading}
              </Eyebrow>
            )}
            <ul className="flex flex-col gap-1.5">
              {section.items.map((item, idx) => (
                <li
                  key={`${item.name}-${idx}`}
                  className="flex items-start justify-between gap-4"
                >
                  <span className="min-w-0">
                    <span className="block truncate">{item.name}</span>
                    {item.hint && (
                      <Text variant="small" as="span" className="mt-0.5 block">
                        {item.hint}
                      </Text>
                    )}
                  </span>
                  <Mono className="shrink-0">
                    {formatCurrency(item.amount)}
                  </Mono>
                </li>
              ))}
            </ul>
          </div>
        )
      )}
      <div className="flex items-baseline justify-between gap-4 border-t pt-2 font-semibold">
        <span>Total</span>
        <Mono>{formatCurrency(total)}</Mono>
      </div>
    </div>
  );
}

function planFormSeed(plan: FinancePlanWithLines): string {
  return JSON.stringify([
    plan.name,
    plan.description,
    plan.color,
    plan.startMonth,
    plan.monthsAhead,
    plan.confirmationDayOfMonth,
    plan.surplusToDebtsPercent,
    plan.monthlySavingsRate,
    plan.includePortfolio,
    plan.initialSavings,
    plan.initialInvestments,
    plan.autoInvestPercent,
    plan.autoInvestMethodId,
    plan.autoInvestCustomRate,
  ]);
}
