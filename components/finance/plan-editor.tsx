"use client";

import dynamic from "next/dynamic";
import { useRef, useState } from "react";

import { GitBranch, Info, MoreHorizontal, Plus } from "lucide-react";

import { PageHeader } from "@/components/portal/page-header";
import { PhoneHeader } from "@/components/portal/phone-header";
import { ThumbBar } from "@/components/portal/thumb-bar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { deferred, useWarm } from "@/components/ui/deferred";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";

import { DEFAULT_PLAN_VIEW, type PlanView } from "@/lib/finance/plan-view";
import type { PlanHistoryPoint } from "@/lib/finance/chart-series";
import {
  confirmationPrefill,
  currentPeriodFigures,
  horizonLabel,
  monthAtHorizon,
  type PeriodFigures,
} from "@/lib/finance/plan-period-figures";
import type {
  FinancePlanWithLines,
  InvestmentMethodOption,
  Projection,
  StrategyComparison,
  TodayState,
} from "@/types/finance";
import type { PlanSheetSetup } from "@/types/plan-sheet";
import type { TradingSummary } from "@/types/trading";

import { useDailyConfirmation } from "./confirmation-due";
import { PlanDebtEditor } from "./plan-debt-editor";
import { PlanFiguresCard } from "./plan-figures-card";
import { PlanLineEditor } from "./plan-line-editor";
import { ProjectionPanel, type GhostPlan } from "./plan-projection-panel";
import { loadPlanForm, PlanSettingsTab } from "./plan-settings-tab";
import { PortfolioCard, ScenarioDeltaCard, TradingCard } from "./plan-side-cards";
import { settle, usePlanMutations } from "./use-plan-mutations";
import { usePlanDevTools } from "./use-plan-dev-tools";

// The largest module in the editor, and not on screen until the reader
// switches to it.
const PlanCalendar = dynamic(
  () => import("./plan-calendar").then((mod) => mod.PlanCalendar),
  { loading: () => <Skeleton className="min-h-80 w-full" /> }
);

// Asked for once a period: fetched when it is due, not with every plan page.
const loadConfirmation = (): Promise<typeof import("./confirmation-dialog")> =>
  import("./confirmation-dialog");
const ConfirmationDialog = deferred(() => loadConfirmation().then((mod) => mod.ConfirmationDialog));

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
}: PlanEditorProps): React.ReactElement {
  const mutations = usePlanMutations(plan);
  const { isPending } = mutations;

  const figures = currentPeriodFigures({ plan, baseline, projection, today: todayState, now });
  const {
    index: currentPeriodIdx,
    anchorDay: effectiveAnchorDay,
    periodLabel,
    confirmDialogLabel,
  } = figures;
  // Pre-fill for the confirmation dialog — and for the Settings form's
  // balance fields.
  const prefill = confirmationPrefill(baseline, todayState);

  // A period picked on the chart: the sidebar shows THAT period's figures until
  // the reader goes back to today. Hovering only shows the chart's tooltip —
  // a sidebar that changed under every pointer move read as flicker.
  const [picked, setPicked] = useState<{ index: number; figures: PeriodFigures } | null>(null);
  // The chart's horizon, here so the Portfolio card reads the same window.
  const [horizonMonths, setHorizonMonths] = useState(12);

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
            // under the chart on mobile).
            <>
              <PlanFiguresCard
                plan={plan}
                figures={figures}
                preview={picked?.figures ?? null}
                onBackToToday={() => setPicked(null)}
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
          <PlanSettingsTab
            plan={plan}
            baseName={ghost?.name ?? null}
            prefill={prefill}
            comparison={comparison}
            investmentMethods={investmentMethods}
            hadDebt={projection.hadDebt}
            anchorDay={effectiveAnchorDay}
            now={now}
            sheetSetup={sheetSetup}
            googleSignIn={googleSignIn}
            mutations={mutations}
          />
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
