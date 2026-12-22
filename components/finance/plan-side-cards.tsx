"use client";

import Link from "next/link";
import { ArrowRight, GitBranch } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Eyebrow, Mono, Text } from "@/components/ui/typography";
import { describeDebtFree, formatDebtFree } from "@/lib/finance/chart-series";
import { horizonMonthsLabel } from "@/lib/finance/plan-period-figures";
import { compareScenario } from "@/lib/finance/scenario";
import { cn } from "@/lib/utils";
import { UTC_MONTH_YEAR } from "@/lib/utils/date";
import { formatCurrency, formatSignedCurrency, moneySign } from "@/lib/utils/format";
import type { Projection } from "@/types/finance";

import { dashboardSeries } from "./dashboard-finance-series";
import { SeriesSwatch } from "./series-swatch";

/** The portfolio's two parts, as each counts in net worth. */
export type PortfolioAmounts = { managed: number; own: number };

const total = (a: PortfolioAmounts, managedCounts: boolean): number =>
  a.own + (managedCounts ? a.managed : 0);

/**
 * A card figure that explains itself on hover or focus: a dotted underline
 * says there is more, the tooltip holds it. Keeps the small print off the
 * card.
 */
function FigureWithTip({
  className,
  tip,
  children,
}: {
  className?: string;
  tip: React.ReactNode;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          tabIndex={0}
          className={cn(
            "cursor-help rounded-sm font-mono tabular-nums underline decoration-muted-foreground/40 decoration-dotted underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
            className
          )}
        >
          {children}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">{tip}</TooltipContent>
    </Tooltip>
  );
}

// A horizon estimate that does not fit beside its label ("In 12 months" and a
// six-figure sum in a 148px rail) drops under it whole, instead of the label
// breaking in two and "≈" parting from its figure.
const HORIZON_ROW_CLASS = "flex flex-wrap items-baseline justify-between gap-x-3";
const HORIZON_FIGURE_CLASS = "ml-auto whitespace-nowrap text-sm text-muted-foreground";

/**
 * The portfolio: the plan's own investments (what the surplus invests) plus
 * the margin on the money managed for others — the positions their money
 * bought less what is owed to them. Both always count, as the chart's
 * portfolio line does; the two sides of the margin stay off the card, for
 * room (the dashboard's note and the Portfolio page carry them).
 */
export function PortfolioCard({
  enabled,
  managesMoney,
  today,
  horizonLabel,
  atHorizon,
}: {
  /** The plan counts the managed money (`includePortfolio`). */
  enabled: boolean;
  /** The account runs methods. A client's "positions" are its own holdings,
   *  so it gets no managed breakdown at all. */
  managesMoney: boolean;
  today: PortfolioAmounts;
  /** Where the chart's horizon ends ("In 12 months", or "By May ’36" when the
   *  plan ends first), and what each part is there. */
  horizonLabel: string;
  atHorizon: PortfolioAmounts | null;
}): React.ReactElement {
  const row = (label: string, value: number): React.ReactElement => (
    <div className="flex items-center justify-between gap-4">
      <span>{label}</span>
      <Mono>{formatCurrency(value)}</Mono>
    </div>
  );
  return (
    <Card className="gap-3">
      <CardHeader className="flex items-center justify-between gap-2">
        <Eyebrow asChild>
          <h2 className="flex items-center gap-1.5">
            <SeriesSwatch series={dashboardSeries("investments")} />
            Portfolio
          </h2>
        </Eyebrow>
        <Button variant="ghost" size="xs" asChild>
          <Link href="/portal/finance/portfolio">
            Open
            <ArrowRight />
          </Link>
        </Button>
      </CardHeader>
      <CardContent className="flex flex-col gap-1">
        <div className="flex items-baseline justify-between gap-3">
          <Text variant="small" as="span">
            Today
          </Text>
          {/* What it is made of rides in a tooltip, off the card. */}
          {managesMoney ? (
            <FigureWithTip
              className="text-sm font-semibold"
              tip={
                <div className="flex flex-col gap-1">
                  {row("Our own", today.own)}
                  {enabled && row("Managed margin", today.managed)}
                </div>
              }
            >
              {formatCurrency(total(today, enabled))}
            </FigureWithTip>
          ) : (
            <Mono className="text-sm font-semibold">{formatCurrency(total(today, enabled))}</Mono>
          )}
        </div>
        {atHorizon !== null && (
          <div className={HORIZON_ROW_CLASS}>
            <Text variant="small" as="span">
              {horizonLabel}
            </Text>
            {/* An estimate, at the expected rate: "≈" says so before the figure. */}
            <Mono className={HORIZON_FIGURE_CLASS}>
              ≈ {formatCurrency(total(atHorizon, enabled))}
            </Mono>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * The trading journal in the plan: its balance today and where it is heading,
 * grown at the average return of its last complete months (none yet: held
 * flat), with a way into the journal.
 */
export function TradingCard({
  today,
  atHorizon,
  horizonMonths,
}: {
  today: number;
  atHorizon: number | null;
  horizonMonths: number;
}): React.ReactElement {
  return (
    <Card className="gap-3">
      <CardHeader className="flex items-center justify-between gap-2">
        <Eyebrow asChild>
          <h2 className="flex items-center gap-1.5">
            <SeriesSwatch series={dashboardSeries("trading")} />
            Trading
          </h2>
        </Eyebrow>
        <Button variant="ghost" size="xs" asChild>
          <Link href="/portal/finance/trading">
            Journal
            <ArrowRight />
          </Link>
        </Button>
      </CardHeader>
      <CardContent className="flex flex-col gap-1">
        <div className="flex items-baseline justify-between gap-3">
          <Text variant="small" as="span">
            Today
          </Text>
          <Mono className="text-sm font-semibold">{formatCurrency(today)}</Mono>
        </div>
        {atHorizon !== null && (
          <div className={HORIZON_ROW_CLASS}>
            <Text variant="small" as="span">
              {horizonMonthsLabel(horizonMonths)}
            </Text>
            <Mono className={HORIZON_FIGURE_CLASS}>≈ {formatCurrency(atHorizon)}</Mono>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * Sidebar card for scenario plans: scenario vs base on ONE footing — both
 * calibrated from the user's confirmations, compared at the same period (the
 * earlier end date), debt-free compared as dates. Green when the scenario wins.
 */
export function ScenarioDeltaCard({
  ghost,
  scenario,
  anchorDay,
  today,
}: {
  /** The base plan: its name and its projection on the scenario's footing. */
  ghost: { name: string; projection: Projection };
  scenario: Projection;
  anchorDay: number;
  today: Date;
}): React.ReactElement {
  const cmp = compareScenario(scenario, ghost.projection, anchorDay);
  const netWorthDelta = cmp.netWorthDelta;
  const debtFreeDelta = cmp.debtFreeDeltaMonths;
  const atLabel = cmp.at ? UTC_MONTH_YEAR.format(cmp.at) : null;
  const scenarioDebtFree = formatDebtFree(describeDebtFree(scenario, anchorDay, today));
  return (
    <Card>
      <CardHeader>
        <Eyebrow asChild>
          <h2>Scenario vs base</h2>
        </Eyebrow>
      </CardHeader>
      <CardContent className="flex flex-col gap-1">
        <Text variant="small" as="p" className="flex items-center gap-1.5 pb-1">
          <GitBranch className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{ghost.name}</span>
        </Text>
        {netWorthDelta !== null && (
          <div className="flex items-center justify-between gap-3 border-t py-2">
            <Text variant="small" as="span">
              Net worth{atLabel ? ` · ${atLabel}` : ""}
            </Text>
            <Mono
              className={cn(
                "text-sm font-semibold",
                moneySign(netWorthDelta) >= 0 ? "text-success" : "text-destructive"
              )}
            >
              {moneySign(netWorthDelta) === 0 ? "same" : formatSignedCurrency(netWorthDelta)}
            </Mono>
          </div>
        )}
        {debtFreeDelta !== null && (
          <div className="flex items-center justify-between gap-3 border-t py-2">
            <Text variant="small" as="span">
              Debt-free
            </Text>
            <Mono
              className={cn(
                "text-sm font-semibold",
                debtFreeDelta <= 0 ? "text-success" : "text-destructive"
              )}
            >
              {debtFreeDelta === 0
                ? "same month"
                : `${Math.abs(debtFreeDelta)} mo ${debtFreeDelta < 0 ? "sooner" : "later"}`}
              <span className="sr-only">, {scenarioDebtFree}</span>
            </Mono>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
