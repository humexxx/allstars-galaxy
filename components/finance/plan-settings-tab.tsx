"use client";

import dynamic from "next/dynamic";
import { Suspense, type ComponentProps } from "react";

import { GitBranch, Star, Unlink, Zap } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Spinner } from "@/components/ui/spinner";
import { Mono, Text } from "@/components/ui/typography";
import { describeDebtFree, formatDebtFree } from "@/lib/finance/chart-series";
import type { ConfirmationPrefill } from "@/lib/finance/plan-period-figures";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/utils/format";
import type {
  DebtStrategy,
  FinancePlanWithLines,
  InvestmentMethodOption,
  StrategyComparison,
} from "@/types/finance";
import type { PlanSheetSetup } from "@/types/plan-sheet";

import { PlanFormSkeleton } from "./plan-form-skeleton";
import { PlanSheetCard } from "./sheet/plan-sheet-card";
import { settle, type PlanMutations } from "./use-plan-mutations";

// The Settings form carries zod, react-hook-form and the form itself, and the
// page opens on Overview.
export const loadPlanForm = (): Promise<typeof import("./plan-form")> => import("./plan-form");

function PlanFormFailed(): React.ReactElement {
  return (
    <Text role="alert" variant="small">
      Couldn&apos;t load the plan&apos;s settings. Reload the page and try again.
    </Text>
  );
}

// Drawn on the server too: coming back from Google opens the page on Settings.
const PlanForm = dynamic<ComponentProps<typeof import("./plan-form").PlanForm>>(() =>
  loadPlanForm().then((mod) => mod.PlanForm, () => PlanFormFailed)
);

type PlanSettingsTabProps = {
  plan: FinancePlanWithLines;
  /** The base plan's name when this plan is a scenario of one that loaded. */
  baseName: string | null;
  /** The balances the form opens on. */
  prefill: ConfirmationPrefill;
  comparison: StrategyComparison | null;
  investmentMethods: InvestmentMethodOption[];
  hadDebt: boolean;
  anchorDay: number;
  now: Date;
  sheetSetup: PlanSheetSetup | null;
  googleSignIn?: string;
  mutations: PlanMutations;
};

/** What the Settings tab holds, one card under another. */
export function PlanSettingsTab({
  plan,
  baseName,
  prefill,
  comparison,
  investmentMethods,
  hadDebt,
  anchorDay,
  now,
  sheetSetup,
  googleSignIn,
  mutations,
}: PlanSettingsTabProps): React.ReactElement {
  const { isPending } = mutations;
  // The payoff comparison is drawn inside the Settings form's Debt
  // acceleration card and saves on its own. Only meaningful when the plan has
  // debts.
  const currentStrategy: DebtStrategy = plan.debtStrategy;
  const debtComparison = plan.debts.length > 0 ? comparison : null;

  return (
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
                  {baseName
                    ? `Based on "${baseName}" — its projection shows as a reference line on this plan's chart.`
                    : "Linked to a base plan that could not be loaded."}
                </Text>
              </div>
            </div>
            <ConfirmAction
              title="Detach from the base plan?"
              description={
                baseName
                  ? `This plan stops being a scenario of “${baseName}”: its reference line leaves the chart and the comparison with it goes away. Both plans keep all their entries.`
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
      <Suspense fallback={<PlanFormSkeleton hasDebts={plan.debts.length > 0} />}>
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
                hadDebt={hadDebt}
                anchorDay={anchorDay}
                today={now}
              />
            )
          }
        />
      </Suspense>
    </>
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

const STRATEGY_LABEL: Record<DebtStrategy, string> = {
  avalanche: "Avalanche",
  snowball: "Snowball",
  none: "No acceleration",
};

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
}): React.ReactElement {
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
