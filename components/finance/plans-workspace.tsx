"use client";

import dynamic from "next/dynamic";
import { UTC_MONTH_YEAR } from "@/lib/utils/date";
import Link from "next/link";
import { useMemo, useRef, useState, useTransition } from "react";
import { Copy, Highlighter, LineChart, MoreHorizontal, Plus, Star, Trash2 } from "lucide-react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { GoogleSheetsMark } from "@/components/finance/sheet/google-sheets-mark";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/ui/empty-state";
import { ChartStandIn } from "@/components/portal/dashboard-card-skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { statToneClass } from "@/components/ui/stat-card";
import { Eyebrow, Mono, Text } from "@/components/ui/typography";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ConfirmAction } from "@/components/ui/confirm-action";

import {
  clonePlanAction,
  deletePlanAction,
  setMainPlanAction,
} from "@/app/actions/finance-plans";
import { CountUpCurrency } from "./count-up";
import { STAGGER_MS } from "./dashboard-motion";
import { DeltaChip } from "./delta-chip";
import { PlanColorPicker } from "./plan-color-picker";
import { runAction } from "@/lib/actions/run";
import { cn } from "@/lib/utils";
import { formatCurrency, formatPercent, formatSignedCurrency, moneySign } from "@/lib/utils/format";
import { Progress } from "@/components/ui/progress";
import {
  formatDebtFree,
  summaryDebtFree,
  type PlanTimeline,
} from "@/lib/finance/chart-series";
import { changeBaseline, checkpointLabels } from "@/lib/finance/dashboard";
import type { PlanSheetState } from "@/types/plan-sheet";
import type { FinancePlan, PlanSummary } from "@/types/finance";

const END_LABEL = UTC_MONTH_YEAR;

// Same rationale as plan-editor / compare-view: defer recharts to a lazy chunk
// so the list page's first paint stays light.
const ComparePlansChart = dynamic(
  () => import("./compare-plans-chart").then((mod) => mod.ComparePlansChart),
  {
    ssr: false,
    // The chart's own curve, on the wave, as the route's skeleton draws it.
    loading: () => (
      <div data-skeleton-wave className={cn("w-full", CHART_HEIGHT)}>
        <ChartStandIn className="h-full" />
      </div>
    ),
  }
);

const CHART_HEIGHT = "h-64 sm:h-80 lg:h-115";

/** Horizon options, in periods. 10 years is as far as a plan projects. */
const RANGES = [
  { value: "3", label: "3 months" },
  { value: "6", label: "6 months" },
  { value: "12", label: "12 months" },
  { value: "60", label: "5 years" },
  { value: "120", label: "10 years" },
] as const;

const DEFAULT_RANGE = "12";
/** Periods before today kept in view, regardless of the horizon picked. */
const PAST_MONTHS = 3;

const NEGATIVE = "text-destructive";

/**
 * Polymarket-style plans workspace: a giant comparison chart on the left and a
 * rail of plans on the right (stacked below on mobile). The rail rows double as
 * the chart's series toggles — checking a plan adds its line to the chart —
 * while still linking through to the plan and exposing clone / delete / set-main.
 *
 * Rows also drive emphasis: pointing at one fades every other series back, and
 * its colour swatch pins that focus so it survives the pointer leaving (and is
 * reachable on touch, where there is no hover at all).
 */
export function PlansWorkspace({
  plans,
  summaries,
  timelines,
  today,
  lastConfirmedDay = null,
  sheets = {},
  canAttachSheet = false,
}: {
  plans: FinancePlan[];
  summaries: Record<string, PlanSummary>;
  /** Each plan's timeline (real past + calibrated future), keyed by plan id. */
  timelines: Record<string, PlanTimeline>;
  /** The reader's calendar day — the chart's today boundary. */
  today: Date;
  /** The user's last own confirmation (YYYY-MM-DD): net worth's change is from there. */
  lastConfirmedDay?: string | null;
  /** The Google Sheet attached to a plan, keyed by plan id. */
  sheets?: Record<string, PlanSheetState>;
  /** Spreadsheet checks can run for whoever is looking: the row's menu offers attaching one. */
  canAttachSheet?: boolean;
}) {
  const [isPending, startTransition] = useTransition();
  // Deleting a row unmounts the menu that opened the dialog, so focus would
  // fall back to <body>; it lands on the list heading instead.
  const listHeadingRef = useRef<HTMLHeadingElement>(null);
  const deletedRef = useRef(false);
  const [pendingDelete, setPendingDelete] = useState<FinancePlan | null>(null);
  const [selected, setSelected] = useState<Set<string>>(
    new Set(plans.map((p) => p.id))
  );
  // A plan cloned or created after mount arrives through router.refresh(),
  // which reconciles rather than remounts — so it has to be added to the
  // selection here or the copy shows up unchecked, with no line on the chart.
  const [knownIds, setKnownIds] = useState<string[]>(() => plans.map((p) => p.id));
  const currentIds = plans.map((p) => p.id);
  if (
    currentIds.length !== knownIds.length ||
    currentIds.some((id, i) => id !== knownIds[i])
  ) {
    const known = new Set(knownIds);
    const added = currentIds.filter((id) => !known.has(id));
    setKnownIds(currentIds);
    if (added.length > 0) {
      setSelected((prev) => new Set([...prev, ...added]));
    }
  }
  const [range, setRange] = useState<string>(DEFAULT_RANGE);
  // The horizon runs ahead of today; the window also holds today's month and
  // the PAST_MONTHS before it.
  const months = Number(range) + PAST_MONTHS + 1;
  // Two sources of emphasis: pointing at a rail row (transient) and pinning one
  // via its colour swatch (sticky, and the only route on touch, where there is
  // no hover). A pin always wins over a hover.
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const focusedId = pinnedId ?? hoveredId;
  const focusedPlan = plans.find((p) => p.id === focusedId) ?? null;

  // Net worth today leads the page, as on the dashboard: the user's real
  // position (the same under every plan) against the last closed period.
  const hero = useMemo(() => {
    // No plan yet: the same page, at zero.
    if (plans.length === 0) return { netWorth: 0, sinceClose: null, since: null };
    const main = plans.find((p) => p.isMain);
    const timeline = main ? timelines[main.id] : undefined;
    const now = timeline?.points[timeline.todayIndex];
    if (!main || !timeline || !now) return null;
    const baseline = changeBaseline(
      timeline.points.slice(0, timeline.todayIndex).filter((p) => !p.skipped),
      (p) => checkpointLabels(p).time,
      (p) => checkpointLabels(p),
      lastConfirmedDay,
      today,
      main.confirmationDayOfMonth
    );
    return {
      netWorth: now.netWorth,
      sinceClose: baseline ? now.netWorth - baseline.point.netWorth : null,
      since: baseline?.since ?? null,
    };
  }, [plans, timelines, lastConfirmedDay, today]);

  // Each plan's net worth at the end of the chosen horizon — the last month
  // the chart draws — or at the plan's own end when it stops sooner.
  const atHorizon = useMemo(() => {
    const byPlan = new Map<string, { netWorth: number; date: Date }>();
    for (const plan of plans) {
      const timeline = timelines[plan.id];
      const point = timeline?.points[Math.min(timeline.points.length - 1, timeline.todayIndex + Number(range))];
      if (point) byPlan.set(plan.id, { netWorth: point.netWorth, date: point.date });
    }
    return byPlan;
  }, [plans, timelines, range]);

  const mainPlan = plans.find((p) => p.isMain);
  const mainEnd = mainPlan
    ? (atHorizon.get(mainPlan.id)?.netWorth ?? summaries[mainPlan.id]?.endingNetWorth ?? null)
    : null;

  const filtered = useMemo(
    () =>
      plans
        .filter((p) => selected.has(p.id) && timelines[p.id])
        .map((p) => ({ plan: p, timeline: timelines[p.id] })),
    [plans, timelines, selected]
  );

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // The actions revalidate the plans segment, so the new props arrive with
  // their response — no router.refresh() needed.
  const handleClone = (plan: FinancePlan) => {
    startTransition(async () => {
      await runAction(clonePlanAction(plan.id, `${plan.name} (copy)`), {
        success: "Plan cloned",
        failure: "Failed to clone plan",
      });
    });
  };

  const handleSetMain = (plan: FinancePlan) => {
    if (plan.isMain) return;
    startTransition(async () => {
      await runAction(setMainPlanAction(plan.id), {
        success: `${plan.name} is now your main plan`,
        failure: "Failed to set the main plan",
      });
    });
  };

  const handleDelete = () => {
    if (!pendingDelete) return;
    startTransition(async () => {
      const result = await runAction(deletePlanAction(pendingDelete.id), {
        success: "Plan deleted",
        failure: "Failed to delete plan",
      });
      if (result.ok) {
        deletedRef.current = true;
        setPendingDelete(null);
      }
    });
  };

  return (
    <>
      {/* Hero grid: chart fills 2/3 on desktop, the plan rail rides the right
          1/3 — a quarter squeezed plan names down to ~4 characters. Single
          column on mobile (chart first, then the rail). */}
      {/* min-w-0 on both grid children: grid items default to min-width:auto,
          so recharts' measured svg would inflate the column past the viewport
          on mobile instead of shrinking. The chart card sets the row height
          from xl and the rail fills it (see the rail card). */}
      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="min-w-0 xl:col-span-2">
          <CardHeader className="flex flex-wrap items-start justify-between gap-3">
            <CardTitle as="h2" className="sr-only">
              Projection comparison
            </CardTitle>
            <div className="flex min-w-0 flex-col gap-1">
              {/* Fixed height: the focused plan's badge is taller than the
                  eyebrow, and appearing on hover it pushed the figure down. */}
              <div className="flex h-5 min-w-0 items-center gap-2">
                <Eyebrow size="sm" as="div">
                  Net worth
                </Eyebrow>
                {focusedPlan && (
                  <Badge variant="outline" className="h-5 min-w-0 py-0 text-muted-foreground">
                    <span
                      className="size-2 shrink-0 rounded-full"
                      style={{ backgroundColor: focusedPlan.color }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{focusedPlan.name}</span>
                  </Badge>
                )}
              </div>
              {hero && (
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <Mono
                    className={cn(
                      "text-3xl font-semibold sm:text-4xl",
                      moneySign(hero.netWorth) !== 0 &&
                        statToneClass(moneySign(hero.netWorth) > 0 ? "positive" : "negative")
                    )}
                  >
                    <CountUpCurrency value={hero.netWorth} />
                  </Mono>
                  {hero.since && hero.sinceClose !== null && (
                    <DeltaChip delta={hero.sinceClose} since={hero.since} />
                  )}
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={range} onValueChange={setRange}>
                <SelectTrigger size="sm" className="w-38" aria-label="Horizon">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RANGES.map((r) => (
                    <SelectItem key={r.value} value={r.value}>
                      {r.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          {/* The Card default of px-6 costs 48 of a 375px screen before a
              single pixel of chart is drawn. Data ink wins on phones; desktop
              keeps the standard gutter. */}
          <CardContent className="px-3 sm:px-6">
            {filtered.length === 0 ? (
              <EmptyState
                icon={LineChart}
                title={plans.length === 0 ? "No plans yet" : "No plans in the chart"}
                description={
                  plans.length === 0
                    ? "Create a plan and its projection draws here."
                    : "Select at least one plan to chart."
                }
                className={cn("flex flex-col justify-center", CHART_HEIGHT)}
              />
            ) : (
              <ComparePlansChart
                series={filtered}
                today={today}
                heightClass={CHART_HEIGHT}
                focusedPlanId={focusedId}
                months={months}
                pastMonths={PAST_MONTHS}
                // The rail beside (or under) the chart already names and
                // colours every series; with many plans the legend wrapped
                // each name word by word under the plot.
                legendClassName="hidden"
              />
            )}
          </CardContent>
        </Card>

        {/* h-0 + min-h-full from xl (beside the app sidebar a 1024px screen left
            the rail 234px, its plan names cut to five letters): the rail takes the chart card's height
            instead of setting the row's — with many plans it stretched the
            chart card into a tall empty band under the plot. The list
            scrolls inside it instead. */}
        <Card className="min-w-0 xl:h-0 xl:min-h-full">
          <CardHeader>
            <Eyebrow asChild>
              <h2 ref={listHeadingRef} tabIndex={-1} className="outline-none">
                Your plans
              </h2>
            </Eyebrow>
            {/* With several plans the rows explain themselves: a tick box, a
                colour, a name. The sentence that said so was the loudest thing
                in the card. */}
            {plans.length === 1 && (
              <CardDescription>
                Open your plan to work on it. A second one lets you compare what a change would do.
              </CardDescription>
            )}
          </CardHeader>
          <CardContent className="xl:min-h-0 xl:overflow-y-auto">
            <ul className="grid gap-1 md:max-xl:grid-cols-2 md:max-xl:gap-x-6">
              {plans.length === 0 && (
                <li>
                  <Link
                    href="/portal/finance/plans/new"
                    className="flex items-center gap-2.5 rounded-lg border border-dashed p-2.5 text-sm text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground"
                  >
                    <Plus className="size-4" aria-hidden />
                    Create your first plan
                  </Link>
                </li>
              )}
              {plans.map((plan, row) => {
                const s = summaries[plan.id];
                const end = atHorizon.get(plan.id) ?? null;
                const inChart = selected.has(plan.id);
                const endNetWorth = end?.netWorth ?? s?.endingNetWorth ?? null;
                const endDate = end?.date ?? s?.endDate ?? null;
                // What choosing this plan over the main one is worth by then:
                // the reason two plans sit side by side.
                const gap =
                  !plan.isMain && mainEnd !== null && endNetWorth !== null
                    ? endNetWorth - mainEnd
                    : null;
                const debt = s ? summaryDebtFree(s) : null;
                // Whole percents, and never "100%" while a cent is still owed.
                const paidDown =
                  s?.debtPaidDown == null ? null : Math.min(s.debtPaidDown < 1 ? 99 : 100, Math.round(s.debtPaidDown * 100));
                return (
                  <li
                    key={plan.id}
                    onMouseEnter={() => setHoveredId(plan.id)}
                    onMouseLeave={() =>
                      setHoveredId((cur) => (cur === plan.id ? null : cur))
                    }
                    className={cn(
                      // The negative margin lets the hover surface reach past
                      // the text while the text stays on the card's gutter.
                      "relative -mx-2 flex min-w-0 items-start gap-3 rounded-lg px-2 py-3 transition-colors hover:bg-muted/40 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring/50",
                      focusedId === plan.id && "bg-muted/50"
                    )}
                  >
                    <Checkbox
                      checked={inChart}
                      onCheckedChange={() => toggle(plan.id)}
                      aria-label={`Toggle ${plan.name} in chart`}
                      // Above the row's stretched link, like the dot and the menu.
                      className="relative z-10 mt-0.5 pointer-coarse:after:absolute pointer-coarse:after:-inset-2.5"
                    />
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="relative z-10 flex shrink-0">
                          <PlanColorPicker plan={plan} pinned={pinnedId === plan.id} />
                        </span>
                        {/* A stretched link: the whole row opens the plan, and
                            the controls on it sit above the link. */}
                        <Link
                          href={`/portal/finance/plans/${plan.id}`}
                          className="truncate text-sm font-medium outline-none after:absolute after:inset-0 after:rounded-lg"
                          title={plan.name}
                        >
                          {plan.name}
                        </Link>
                        {sheets[plan.id] && <LinkedSheetMark sheet={sheets[plan.id]} />}
                        {plan.isMain && (
                          <>
                            <Star
                              className="size-3.5 shrink-0 fill-warning text-warning"
                              aria-hidden="true"
                            />
                            <span className="sr-only">(main plan)</span>
                          </>
                        )}
                      </div>
                      {endNetWorth !== null && (
                        <>
                          {/* The figure the plans are compared on leads the
                              row; colour is kept for what needs a look. */}
                          <div className="flex flex-wrap items-baseline gap-x-2">
                            <Mono
                              className={cn(
                                "text-base font-semibold",
                                moneySign(endNetWorth) < 0 && NEGATIVE
                              )}
                            >
                              {formatCurrency(endNetWorth)}
                            </Mono>
                            {gap !== null && moneySign(gap) !== 0 && (
                              <Mono
                                className={cn(
                                  "text-xs",
                                  statToneClass(gap > 0 ? "positive" : "negative")
                                )}
                              >
                                {formatSignedCurrency(gap)} vs main
                              </Mono>
                            )}
                          </div>
                          {/* Two lines, not one wrapping row: wrapped, the "·"
                              separator was left dangling at the end of line one. */}
                          <Text variant="small" as="div" className="flex flex-col gap-0.5">
                            {/* Dated: the horizon's last month, or the plan's
                                own end when it stops sooner. */}
                            {endDate && <span>Net worth by {END_LABEL.format(endDate)}</span>}
                            {debt && (
                              <span className={debt.kind === "beyond-horizon" ? NEGATIVE : undefined}>
                                {debt.kind === "beyond-horizon"
                                  ? "Debt beyond horizon"
                                  : formatDebtFree(debt)}
                              </span>
                            )}
                          </Text>
                          {debt && debt.kind !== "no-debt" && paidDown !== null && paidDown > 0 && (
                            // Each row's meter fills a beat after the one above it.
                            <div
                              className="mt-1 flex items-center gap-2"
                              style={{ "--chart-at": `${Math.min(row, 8) * STAGGER_MS}ms` } as React.CSSProperties}
                            >
                              <Progress
                                value={paidDown}
                                aria-label="Debt paid down"
                                // The row's link is stretched over it; the bar must not take its clicks.
                                className="pointer-events-none h-1 flex-1 bg-foreground/10"
                              />
                              <span className="shrink-0 text-2xs text-muted-foreground">
                                <Mono>{formatPercent(paidDown, 0)}</Mono> paid down
                              </span>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="relative z-10 -my-1 text-muted-foreground"
                          aria-label={`Actions for ${plan.name}`}
                        >
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {/* Pinning lives here rather than on the swatch (which
                            now opens the colour picker) so it stays reachable
                            on touch, where there is no hover to highlight. */}
                        <DropdownMenuItem
                          onSelect={() =>
                            setPinnedId((cur) =>
                              cur === plan.id ? null : plan.id
                            )
                          }
                        >
                          <Highlighter />
                          {pinnedId === plan.id
                            ? "Stop highlighting"
                            : "Highlight in chart"}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onSelect={() => handleSetMain(plan)}
                          disabled={plan.isMain}
                        >
                          <Star />
                          {plan.isMain ? "Main plan" : "Set as main"}
                        </DropdownMenuItem>
                        {(canAttachSheet || sheets[plan.id]) && (
                          <DropdownMenuItem asChild>
                            <Link href={`/portal/finance/plans/${plan.id}?tab=settings`}>
                              <GoogleSheetsMark muted />
                              {sheets[plan.id] ? "Google Sheet settings" : "Attach a Google Sheet"}
                            </Link>
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem onSelect={() => handleClone(plan)}>
                          <Copy />
                          Clone
                        </DropdownMenuItem>
                        {/* An account always keeps one plan. */}
                        <DropdownMenuItem
                          variant="destructive"
                          disabled={plans.length <= 1}
                          onSelect={() => setPendingDelete(plan)}
                        >
                          <Trash2 />
                          {plans.length <= 1 ? "Delete (your only plan)" : "Delete"}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      </div>

      <ConfirmAction
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        title="Delete this plan?"
        description={
          <>
            <strong>{pendingDelete?.name}</strong> and all its income, expense and debt rows will
            be permanently removed. This cannot be undone.
          </>
        }
        cancelLabel="Cancel"
        pending={isPending}
        onConfirm={handleDelete}
        onCloseAutoFocus={(e) => {
          if (!deletedRef.current) return;
          deletedRef.current = false;
          e.preventDefault();
          listHeadingRef.current?.focus();
        }}
      />
    </>
  );
}

/**
 * Says a plan follows a Google Sheet, and opens that sheet. Sits above the
 * row's stretched link; greyed with a warning when Google is not connected.
 */
function LinkedSheetMark({ sheet }: { sheet: PlanSheetState }): React.ReactElement {
  const name = sheet.title ? `“${sheet.title}”` : "a Google Sheet";
  const label = sheet.needsGoogle
    ? `Linked to ${name}, but Google is not connected. Reconnect it in the plan's settings.`
    : sheet.pendingCount > 0
      ? `Linked to ${name}: ${sheet.pendingCount} change${sheet.pendingCount === 1 ? "" : "s"} to review`
      : `Linked to ${name}. Open the spreadsheet`;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <a
          href={sheet.url}
          target="_blank"
          rel="noreferrer"
          aria-label={label}
          className="relative z-10 flex shrink-0 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <GoogleSheetsMark className="size-3.5" muted={sheet.needsGoogle} />
          {(sheet.needsGoogle || sheet.pendingCount > 0) && (
            <span
              aria-hidden="true"
              className={cn(
                "absolute -top-0.5 -right-0.5 size-1.5 rounded-full ring-1 ring-background",
                sheet.needsGoogle ? "bg-warning" : "bg-primary-fill"
              )}
            />
          )}
        </a>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
