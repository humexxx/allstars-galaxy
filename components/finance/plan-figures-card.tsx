"use client";

import { useEffect, useState } from "react";

import { RotateCcw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Eyebrow, Mono, Text } from "@/components/ui/typography";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import type {
  BreakdownItem,
  CurrentPeriodFigures,
  PeriodFigures,
} from "@/lib/finance/plan-period-figures";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/utils/format";
import type { FinancePlanWithLines } from "@/types/finance";

import { dashboardSeries, type DashboardSeries } from "./dashboard-finance-series";
import { FinancialHealthDonut } from "./financial-health-donut";
import { SeriesSwatch } from "./series-swatch";

type PlanFiguresCardProps = {
  plan: Pick<FinancePlanWithLines, "incomes" | "expenses" | "debts">;
  /** Today's period. */
  figures: CurrentPeriodFigures;
  /** The period picked on the chart, whose figures the card shows instead. */
  preview: PeriodFigures | null;
  onBackToToday: () => void;
  onSetUp: () => void;
};

/** The sidebar's first card: the health gauge over the cycle figures as rows. */
export function PlanFiguresCard({
  plan,
  figures,
  preview,
  onBackToToday,
  onSetUp,
}: PlanFiguresCardProps): React.ReactElement {
  const {
    isPeriodMode,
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
  } = figures;
  const dIncome = preview?.income ?? income;
  const dLivingExpenses = preview?.livingExpenses ?? livingExpenses;
  const dMinDebtPayments = preview?.minDebtPayments ?? minDebtPayments;
  const dFixedOutflow = dLivingExpenses + dMinDebtPayments;
  const dTotalDebt = preview?.totalDebt ?? totalDebt;

  // The row is living expenses PLUS debt minimums (the gauge numerator), so it
  // must not be called "Living expenses": the Surplus breakdown uses that name
  // for the expenses alone, and the two showed different figures.
  // One name in both modes: "Period expenses & debt" is wider than the 188px
  // this rail has at 1280 and broke onto two lines beside its figure. The
  // eyebrow over the rows already says which span they cover.
  const expensesLabel = "Expenses & debt";

  // A plan with no lines projects a flat balance: three zeros say nothing,
  // the next step does.
  const isBlank =
    plan.incomes.length === 0 && plan.expenses.length === 0 && plan.debts.length === 0;

  // The preview chip straddles the card's top edge, and `Card` clips its
  // children (`overflow-hidden`) — so it has to be a SIBLING of the card, not a
  // child, or it renders sliced in half. The wrapper is what it positions
  // against. No min-h-0 there: the column may grow past the main panel rather
  // than clip this card (the fixed-height column cut off Total debt once the
  // strategy card grew).
  return (
    <div className="relative flex flex-col md:row-span-2 xl:flex-1">
      {preview && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-2.5 left-1/2 z-10 -translate-x-1/2 rounded-full border bg-popover px-2.5 py-0.5 text-2xs font-medium shadow-sm"
        >
          {preview.label}
        </div>
      )}
      <Card
        className={cn(
          // xl:flex-1 — fills the sidebar column so its bottom edge
          // tracks the main panel's fixed height (see ProjectionPanel's
          // grid). Below xl the cards sit top-aligned, unstretched.
          "transition-[background-color,box-shadow] duration-200 xl:flex-1",
          // Card already draws the ring; the preview only darkens it.
          preview && "bg-muted/40 ring-foreground/10"
        )}
      >
        <CardContent className="flex flex-col gap-3">
          {isBlank ? (
            <PlanSetupPrompt onSetUp={onSetUp} />
          ) : (
            <>
              <div className="relative flex flex-col items-center gap-1.5">
                {preview && (
                  <Button
                    variant="outline"
                    size="xs"
                    className="absolute top-0 right-0"
                    onClick={onBackToToday}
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
  );
}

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
