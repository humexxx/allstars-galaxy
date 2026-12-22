"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Slider } from "@/components/ui/slider";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { Mono, Text } from "@/components/ui/typography";

import { createPlanAction, updatePlanAction } from "@/app/actions/finance-plans";
import { runAction } from "@/lib/actions/run";
import { cn } from "@/lib/utils";
import { formatRoi } from "@/components/portfolio/figures";
import { PLAN_COLORS } from "@/lib/finance/plan-colors";
import {
  createFinancePlanSchema,
  type CreateFinancePlanData,
} from "@/schemas/finance";
import type {
  DebtStrategy,
  FinancePlan,
  InvestmentMethodOption,
} from "@/types/finance";

type PlanFormProps = {
  plan?: FinancePlan;
  /** Where the (calibrated) plan stands today — what an existing plan's
   *  balance fields show. The stored opening balances may be long
   *  superseded by a confirmation, and showing them made "leave it" and
   *  "it is this again" the same input. */
  current?: { savings: number; investments: number };
  investmentMethods: InvestmentMethodOption[];
  /** The reader's calendar day (UTC midnight), resolved on the server in
   *  their zone: a new plan starts in THEIR month. `new Date()` read in UTC
   *  started an evening plan in Costa Rica a month late. */
  today?: Date;
  /** A new plan's colour: the first palette slot the user's plans leave free. */
  defaultColor?: string;
  /** Whether the plan has a debt: paying one down faster is a choice only then. */
  hasDebts?: boolean;
  /** The payoff-method comparison, drawn inside Debt acceleration. It saves
   *  on its own, so the method has one control rather than two. */
  debtStrategy?: React.ReactNode;
};

// The month input holds a "YYYY-MM" string; the schema's z.coerce.date()
// parses it as UTC month start on submit.
type PlanFormValues = z.input<typeof createFinancePlanSchema>;

function toMonthInputValue(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

const COLORS = PLAN_COLORS;

// 60% is the recommended starting point for new plans — aggressive enough to
// meaningfully shorten the debt timeline without starving savings.
const DEFAULT_NEW_SURPLUS = 60;

function percentLabel(pct: number): string {
  if (pct === 0) return "Off";
  if (pct < 40) return "Conservative";
  if (pct < 60) return "Balanced";
  if (pct < 80) return "Aggressive";
  return "Very aggressive";
}

/** A balance as the money inputs hold it (2 decimals). */
function moneyValue(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return (rounded === 0 ? 0 : rounded).toFixed(2);
}

export function PlanForm({
  plan,
  current,
  investmentMethods,
  today,
  defaultColor,
  hasDebts = false,
  debtStrategy,
}: PlanFormProps): React.ReactElement {
  const router = useRouter();
  // No longer a choice on screen (2026-11-08): a plan keeps what it has, and
  // a new one counts the portfolio.
  const includePortfolio = plan?.includePortfolio ?? true;
  const [color, setColor] = useState<string>(plan?.color ?? defaultColor ?? COLORS[0]);

  // Surplus acceleration: stored as numeric string 0..1 in the DB. We convert to
  // an integer 0..100 for the slider UX.
  const initialSurplusPct = plan
    ? Math.round(parseFloat(plan.surplusToDebtsPercent) * 100)
    : DEFAULT_NEW_SURPLUS;
  const [accelerate, setAccelerate] = useState<boolean>(initialSurplusPct > 0);
  const [surplusPct, setSurplusPct] = useState<number>(
    initialSurplusPct > 0 ? initialSurplusPct : DEFAULT_NEW_SURPLUS
  );
  // Chosen in the payoff comparison, which saves on its own; the form only carries it.
  const strategy: DebtStrategy = plan?.debtStrategy ?? "avalanche";

  // Auto-invest after the surplus → debts step. Same UX pattern as the
  // acceleration switch: off snaps surplusPercent to 0 in the payload, on uses
  // the slider value.
  const initialInvestPct = plan
    ? Math.round(parseFloat(plan.autoInvestPercent) * 100)
    : 0;
  const [autoInvest, setAutoInvest] = useState<boolean>(initialInvestPct > 0);
  const [investPct, setInvestPct] = useState<number>(
    initialInvestPct > 0 ? initialInvestPct : 50
  );
  const [investMethodId, setInvestMethodId] = useState<string>(
    plan?.autoInvestMethodId ?? investmentMethods[0]?.id ?? ""
  );
  // Where the invested remainder grows: a portfolio method's ROI, or a
  // monthly return the user sets (typed as a percentage, stored as a decimal).
  const [investTarget, setInvestTarget] = useState<"method" | "custom">(
    plan?.autoInvestCustomRate != null ? "custom" : "method"
  );
  const [customRatePct, setCustomRatePct] = useState<string>(
    plan?.autoInvestCustomRate != null
      ? String(Math.round(parseFloat(plan.autoInvestCustomRate) * 1_000_000) / 10_000)
      : ""
  );
  const customRate = Number(customRatePct);
  const customRateValid =
    customRatePct.trim() !== "" && Number.isFinite(customRate) && customRate >= 0 && customRate <= 100;
  const investReady = investTarget === "custom" ? customRateValid : !!investMethodId;

  // What the cash earns a month: typed as a percentage, stored as a decimal.
  const [savingsRatePct, setSavingsRatePct] = useState<string>(
    plan ? String(Math.round(parseFloat(plan.monthlySavingsRate) * 1_000_000) / 10_000) : "0"
  );
  const savingsRate = savingsRatePct.trim() === "" ? 0 : Number(savingsRatePct);
  const savingsRateValid = Number.isFinite(savingsRate) && savingsRate >= 0 && savingsRate <= 100;

  // The monthly confirmation: stored as its day, 0 for none.
  const storedConfirmationDay = plan?.confirmationDayOfMonth ?? 1;
  const [confirmMonthly, setConfirmMonthly] = useState<boolean>(storedConfirmationDay > 0);
  const [confirmationDay, setConfirmationDay] = useState<string>(
    String(storedConfirmationDay > 0 ? storedConfirmationDay : 1)
  );
  const confirmationDayNumber = Number(confirmationDay);
  const confirmationDayValid =
    Number.isInteger(confirmationDayNumber) && confirmationDayNumber >= 1 && confirmationDayNumber <= 28;

  // An existing plan's balance fields hold where it stands TODAY. Frozen at
  // mount, like the form's own defaults: a figure is an edit when it differs
  // from what its field was given, even if `current` moves on meanwhile (a
  // revalidation, midnight) — else an untouched field would go out stale.
  const [{ shownSavings, shownInvestments }] = useState(() => ({
    shownSavings: plan ? moneyValue(current?.savings ?? parseFloat(plan.initialSavings)) : "0",
    shownInvestments: plan
      ? moneyValue(Math.max(0, current?.investments ?? parseFloat(plan.initialInvestments)))
      : "0",
  }));

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<PlanFormValues, unknown, CreateFinancePlanData>({
    resolver: zodResolver(createFinancePlanSchema),
    defaultValues: {
      name: plan?.name ?? "",
      description: plan?.description ?? "",
      startMonth: toMonthInputValue(plan?.startMonth ?? today ?? new Date()),
      // Default 120 (10 years) for new plans matches the schema default and lets the
      // chart densifier kick in (first 12 months monthly, then year-ends after).
      monthsAhead: plan?.monthsAhead ?? 120,
      initialSavings: shownSavings,
      monthlySavingsRate: plan?.monthlySavingsRate ?? "0",
      initialInvestments: shownInvestments,
      // Monthly confirmation prompt: 0 disables, 1..28 sets the trigger day.
      confirmationDayOfMonth: plan?.confirmationDayOfMonth ?? 1,
    },
  });

  const onSubmit = async (data: CreateFinancePlanData): Promise<void> => {
    if (!savingsRateValid || (confirmMonthly && !confirmationDayValid)) return;
    const surplusValue = accelerate ? (surplusPct / 100).toFixed(4) : "0";
    if (autoInvest && investTarget === "custom" && !customRateValid) {
      toast.error("Enter a monthly return between 0 and 100%.");
      return;
    }
    const investing = autoInvest && investReady;
    const investValue = investing ? (investPct / 100).toFixed(4) : "0";
    const payload = {
      ...data,
      name: data.name.trim(),
      description: data.description?.trim() || null,
      monthlySavingsRate: (savingsRate / 100).toFixed(6),
      confirmationDayOfMonth: confirmMonthly ? confirmationDayNumber : 0,
      includePortfolio,
      surplusToDebtsPercent: surplusValue,
      debtStrategy: strategy,
      autoInvestPercent: investValue,
      autoInvestMethodId: investing && investTarget === "method" ? investMethodId : null,
      autoInvestCustomRate:
        investing && investTarget === "custom" ? (customRate / 100).toFixed(6) : null,
      color,
    };

    // An edit sends a balance only when the user changed it: every figure it
    // sends restates the opening balances as of today, and one left alone
    // must keep rolling forward rather than be re-stated as what it showed.
    const { initialSavings, initialInvestments, ...rest } = payload;
    const result = await runAction(
      plan
        ? updatePlanAction({
            id: plan.id,
            ...rest,
            ...(initialSavings !== shownSavings ? { initialSavings } : {}),
            ...(initialInvestments !== shownInvestments ? { initialInvestments } : {}),
          })
        : createPlanAction(payload),
      {
        success: plan ? "Plan saved" : "Plan created",
        failure: plan ? "Could not save the plan" : "Could not create the plan",
      }
    );
    // The action revalidated the plans segment; the push alone lands on
    // fresh data.
    if (result.ok && result.data) router.push(`/portal/finance/plans/${result.data.id}`);
  };

  /** Wires one registered field to its error the way screen readers expect. */
  const invalid = (message: string | undefined, id: string) =>
    message
      ? { "aria-invalid": true, "aria-describedby": `${id}-error` }
      : {};

  return (
    <div className="flex w-full max-w-3xl flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle as="h2">{plan ? "Plan settings" : "Basics"}</CardTitle>
        </CardHeader>
        <CardContent>
          {/* noValidate: the browser's own bubbles stopped at the first empty
              field and hid the schema's messages for every other one. */}
          <form
            onSubmit={handleSubmit(onSubmit)}
            id="plan-form"
            noValidate
            className="flex flex-col gap-4"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field className="gap-2 sm:col-span-2" data-invalid={!!errors.name || undefined}>
                <FieldLabel htmlFor="plan-name">Name</FieldLabel>
                <Input
                  id="plan-name"
                  placeholder="Base scenario"
                  required
                  {...invalid(errors.name?.message, "plan-name")}
                  {...register("name")}
                />
                <FieldError id="plan-name-error" errors={[errors.name]} />
              </Field>
              <Field
                className="gap-2 sm:col-span-2"
                data-invalid={!!errors.description || undefined}
              >
                <FieldLabel htmlFor="plan-description">Description</FieldLabel>
                <Textarea
                  id="plan-description"
                  placeholder="Notes about this scenario"
                  rows={2}
                  {...invalid(errors.description?.message, "plan-description")}
                  {...register("description")}
                />
                <FieldError id="plan-description-error" errors={[errors.description]} />
              </Field>
              <Field className="gap-2" data-invalid={!!errors.startMonth || undefined}>
                <FieldLabel htmlFor="plan-start">Start month</FieldLabel>
                <Input
                  id="plan-start"
                  type="month"
                  required
                  {...invalid(errors.startMonth?.message, "plan-start")}
                  {...register("startMonth")}
                />
                <FieldError id="plan-start-error" errors={[errors.startMonth]} />
              </Field>
              <Field className="gap-2" data-invalid={!!errors.monthsAhead || undefined}>
                <FieldLabel htmlFor="plan-months">Months ahead</FieldLabel>
                <Input
                  id="plan-months"
                  type="number"
                  inputMode="numeric"
                  min={12}
                  max={120}
                  step={1}
                  required
                  {...invalid(errors.monthsAhead?.message, "plan-months")}
                  {...register("monthsAhead", { valueAsNumber: true })}
                />
                <FieldError id="plan-months-error" errors={[errors.monthsAhead]} />
                <FieldDescription>
                  Minimum 12 months · default 120 (10 years).
                </FieldDescription>
              </Field>
              <Field className="gap-2" data-invalid={!!errors.initialSavings || undefined}>
                <FieldLabel htmlFor="plan-savings">
                  {plan ? "Cash today" : "Initial cash"}
                </FieldLabel>
                <Input
                  id="plan-savings"
                  inputMode="decimal"
                  {...invalid(errors.initialSavings?.message, "plan-savings")}
                  {...register("initialSavings", {
                    setValueAs: (v: string) => (v === "" ? "0" : v),
                  })}
                />
                <FieldError id="plan-savings-error" errors={[errors.initialSavings]} />
                <FieldDescription>
                  {plan
                    ? "Where the plan has your savings today. Change it to what you hold to restate the plan's opening balances as of today; figures you leave alone keep rolling forward, and nothing already paid in or out is counted again."
                    : "Your balance on the day you create the plan — anything already paid in or out this period is in it, so it isn't counted again."}
                </FieldDescription>
              </Field>
              <Field className="gap-2" data-invalid={!savingsRateValid || undefined}>
                <FieldLabel htmlFor="plan-rate">Interest on cash</FieldLabel>
                <InputGroup>
                  <InputGroupInput
                    id="plan-rate"
                    inputMode="decimal"
                    placeholder="0"
                    value={savingsRatePct}
                    onChange={(e) => setSavingsRatePct(e.target.value)}
                    aria-invalid={!savingsRateValid || undefined}
                    aria-describedby={savingsRateValid ? undefined : "plan-rate-error"}
                  />
                  <InputGroupAddon align="inline-end">
                    <InputGroupText>%/mo</InputGroupText>
                  </InputGroupAddon>
                </InputGroup>
                {!savingsRateValid && (
                  <FieldError id="plan-rate-error">Enter a monthly rate between 0 and 100%.</FieldError>
                )}
                <FieldDescription>
                  What your cash earns a month: 0.7 means 0.70%. Leave it at 0 if it earns nothing.
                </FieldDescription>
              </Field>
              <Field className="gap-2 sm:col-span-2">
                <FieldTitle id="plan-color-label">Chart color</FieldTitle>
                <ToggleGroup
                  type="single"
                  variant="outline"
                  value={color}
                  onValueChange={(v) => v && setColor(v)}
                  aria-labelledby="plan-color-label"
                  className="gap-2"
                >
                  {COLORS.map((c, i) => (
                    <ToggleGroupItem
                      key={c}
                      value={c}
                      aria-label={`Colour ${i + 1}`}
                      className="size-9 min-w-0 flex-none rounded-full border-2 border-transparent p-0 shadow-none data-[state=on]:border-foreground sm:size-7"
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </ToggleGroup>
              </Field>
              <div className="flex flex-col gap-3 rounded-lg border p-3 sm:col-span-2">
                <Field orientation="horizontal" className="justify-between">
                  <FieldContent>
                    <FieldLabel htmlFor="plan-confirm-monthly" className="cursor-pointer">
                      Confirm my balances every month
                    </FieldLabel>
                    <FieldDescription>
                      Once a month you are asked what you really hold, and the plan carries on from
                      there instead of from its own estimate.
                    </FieldDescription>
                  </FieldContent>
                  <Switch
                    id="plan-confirm-monthly"
                    checked={confirmMonthly}
                    onCheckedChange={setConfirmMonthly}
                  />
                </Field>
                {confirmMonthly && (
                  <Field
                    className="gap-2 sm:max-w-48"
                    data-invalid={!confirmationDayValid || undefined}
                  >
                    <FieldLabel htmlFor="plan-confirmation-day">Day of the month</FieldLabel>
                    <Input
                      id="plan-confirmation-day"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={28}
                      step={1}
                      value={confirmationDay}
                      onChange={(e) => setConfirmationDay(e.target.value)}
                      aria-invalid={!confirmationDayValid || undefined}
                      aria-describedby={confirmationDayValid ? undefined : "plan-confirmation-day-error"}
                    />
                    {!confirmationDayValid && (
                      <FieldError id="plan-confirmation-day-error">Pick a day from 1 to 28.</FieldError>
                    )}
                  </Field>
                )}
              </div>
            </div>
          </form>
        </CardContent>
      </Card>

      {plan && !hasDebts && (
        <Card>
          <CardHeader>
            <CardTitle as="h2">Debt acceleration</CardTitle>
            <CardDescription>
              This plan has no debts. Add one in Setup, and here you choose how fast to pay it
              down and in which order.
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      {plan && hasDebts && (
        <Card>
          <CardHeader>
            <CardTitle as="h2">Debt acceleration</CardTitle>
            <CardDescription>
              When a month leaves money over, part of it can go to your debts on top of
              their minimums. Avalanche almost always pays less interest; snowball is
              easier to stick with.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-6">
            <Field orientation="horizontal" className="justify-between rounded-lg border p-3">
              <FieldContent>
                <FieldLabel htmlFor="plan-accelerate" className="cursor-pointer">
                  Apply surplus to debts
                </FieldLabel>
                <FieldDescription>
                  When on, part of what a month leaves over pays your debts down faster; the rest stays as savings.
                </FieldDescription>
              </FieldContent>
              <Switch
                id="plan-accelerate"
                checked={accelerate}
                onCheckedChange={setAccelerate}
              />
            </Field>

            {/* `inert` rather than pointer-events: a dimmed section must also be
                out of the tab order, or the keyboard can still drive it. */}
            <div
              inert={!accelerate}
              className={cn("flex flex-col gap-6", !accelerate && "opacity-50")}
            >
              <div className="flex flex-col gap-3">
                <div className="flex items-end justify-between">
                  <FieldTitle>Share of the surplus to debts</FieldTitle>
                  <div className="flex items-baseline gap-2">
                    <Mono className="text-base font-semibold tabular-nums sm:text-lg">
                      {surplusPct}%
                    </Mono>
                    <Text variant="small" as="span">{percentLabel(surplusPct)}</Text>
                  </div>
                </div>
                <Slider
                  value={[surplusPct]}
                  min={30}
                  max={100}
                  step={5}
                  onValueChange={(v) => setSurplusPct(v[0])}
                  aria-label="Surplus to debts percentage"
                />
                <div className="flex justify-between">
                  <Text variant="small" as="span">30% · keeps savings growing</Text>
                  <Text variant="small" as="span">100% · all-in on debt</Text>
                </div>
                <Text variant="small">
                  Recommended starting point: <strong>60%</strong>.
                </Text>
              </div>

            </div>

            {debtStrategy && (
              <div className="flex flex-col gap-3">
                <FieldTitle id="debt-strategy-heading">Payoff method</FieldTitle>
                {debtStrategy}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {plan && (
        <Card>
          <CardHeader>
            <CardTitle as="h2">Auto-invest</CardTitle>
            <CardDescription>
              Once your debts have taken their share, part of what is left can be invested instead of sitting as cash. It grows every month, at a portfolio method&apos;s rate or one you set, and counts in your net worth (on the dashboard, inside Portfolio).
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-6">
            <Field orientation="horizontal" className="justify-between rounded-lg border p-3">
              <FieldContent>
                <FieldLabel htmlFor="plan-autoinvest" className="cursor-pointer">
                  Auto-invest the remainder
                </FieldLabel>
                <FieldDescription>
                  When on, the slider sets how much of it is invested; the rest stays as savings.
                </FieldDescription>
              </FieldContent>
              <Switch
                id="plan-autoinvest"
                checked={autoInvest}
                onCheckedChange={setAutoInvest}
              />
            </Field>

            <div
              inert={!autoInvest}
              className={cn("flex flex-col gap-6", !autoInvest && "opacity-50")}
            >
              <div className="flex flex-col gap-3">
                <div className="flex items-end justify-between">
                  <FieldTitle>Share invested</FieldTitle>
                  <Mono className="text-base font-semibold tabular-nums sm:text-lg">
                    {investPct}%
                  </Mono>
                </div>
                <Slider
                  value={[investPct]}
                  min={10}
                  max={100}
                  step={5}
                  onValueChange={(v) => setInvestPct(v[0])}
                  aria-label="Auto-invest percentage"
                />
                <div className="flex justify-between">
                  <Text variant="small" as="span">10% · most stays as savings</Text>
                  <Text variant="small" as="span">100% · all remainder invested</Text>
                </div>
              </div>

              <FieldSet className="gap-3">
                <FieldLegend variant="label" className="mb-3">
                  Invest into
                </FieldLegend>
                <RadioGroup
                  value={investTarget}
                  onValueChange={(v) => setInvestTarget(v as "method" | "custom")}
                  className="grid gap-2 sm:grid-cols-2"
                >
                  <label
                    htmlFor="invest-target-method"
                    className="flex cursor-pointer items-start gap-3 rounded-lg border p-3"
                  >
                    <RadioGroupItem id="invest-target-method" value="method" className="mt-0.5" />
                    <div>
                      <Text variant="body" weight="medium">Portfolio method</Text>
                      <Text variant="small">Grows at the method&apos;s monthly ROI.</Text>
                    </div>
                  </label>
                  <label
                    htmlFor="invest-target-custom"
                    className="flex cursor-pointer items-start gap-3 rounded-lg border p-3"
                  >
                    <RadioGroupItem id="invest-target-custom" value="custom" className="mt-0.5" />
                    <div>
                      <Text variant="body" weight="medium">Custom return</Text>
                      <Text variant="small">Any other investment, at a monthly return you set.</Text>
                    </div>
                  </label>
                </RadioGroup>
              </FieldSet>

              {investTarget === "custom" ? (
                <Field className="gap-2" data-invalid={(autoInvest && !customRateValid) || undefined}>
                  <FieldLabel htmlFor="plan-invest-custom-rate">Monthly return</FieldLabel>
                  <InputGroup>
                    <InputGroupInput
                      id="plan-invest-custom-rate"
                      inputMode="decimal"
                      placeholder="1"
                      value={customRatePct}
                      onChange={(e) => setCustomRatePct(e.target.value)}
                      aria-invalid={(autoInvest && !customRateValid) || undefined}
                    />
                    <InputGroupAddon align="inline-end">
                      <InputGroupText>%/mo</InputGroupText>
                    </InputGroupAddon>
                  </InputGroup>
                  <FieldDescription>
                    1 means 1% a month (about 12.7% a year), compounded on the bucket.
                  </FieldDescription>
                </Field>
              ) : (
              <Field className="gap-2">
                <FieldLabel htmlFor="plan-invest-method">Investment method</FieldLabel>
                <Select value={investMethodId} onValueChange={setInvestMethodId}>
                  <SelectTrigger id="plan-invest-method">
                    <SelectValue placeholder="Pick a method" />
                  </SelectTrigger>
                  <SelectContent>
                    {investmentMethods.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {/* The name gives way, not the badge: in a phone's
                            trigger the badge was cut to "Disa". */}
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="truncate">
                            {m.name} · {formatRoi(parseFloat(m.monthlyRoi))}/mo
                          </span>
                          {!m.enabled && (
                            <Badge variant="outline" className="shrink-0 text-2xs">
                              Disabled in portfolio
                            </Badge>
                          )}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldDescription>
                  Disabled methods can be used here as hypothetical scenarios. They are
                  hidden from your real portfolio.
                </FieldDescription>
              </Field>
              )}

              <Field
                className="gap-2"
                data-invalid={!!errors.initialInvestments || undefined}
              >
                <FieldLabel htmlFor="plan-init-investments">
                  {plan ? "Investments today" : "Initial investments balance"}
                </FieldLabel>
                <Input
                  id="plan-init-investments"
                  inputMode="decimal"
                  {...invalid(errors.initialInvestments?.message, "plan-init-investments")}
                  {...register("initialInvestments", {
                    setValueAs: (v: string) => (v === "" ? "0" : v),
                  })}
                />
                <FieldError
                  id="plan-init-investments-error"
                  errors={[errors.initialInvestments]}
                />
                <FieldDescription>
                  {plan
                    ? "Where the plan has the investments bucket today. Changing it restates the opening balances as of today, like Cash today."
                    : "What the investments bucket holds on the day you create the plan."}
                </FieldDescription>
              </Field>
            </div>
          </CardContent>
        </Card>
      )}

      {!plan && (
        <Text variant="small">
          Paying debts down faster and investing what is left over are in the plan&apos;s Settings,
          once it has its income, expenses and debts.
        </Text>
      )}

      {/* On a phone the three cards above are a long scroll: Save stays in
          reach over them, clear of the dock and the plan's tab switcher. */}
      <div className="flex justify-end gap-2 max-sm:sticky max-sm:bottom-safe-20 max-sm:z-10 max-sm:rounded-2xl max-sm:bg-background/90 max-sm:p-2 max-sm:shadow-lg max-sm:ring-1 max-sm:ring-foreground/10 max-sm:backdrop-blur-xl max-sm:*:flex-1">
        <Button type="button" variant="outline" onClick={() => router.back()}>
          Cancel
        </Button>
        <Button type="submit" form="plan-form" disabled={isSubmitting}>
          {isSubmitting && <Spinner />}
          {isSubmitting ? "Saving…" : plan ? "Save changes" : "Create plan"}
        </Button>
      </div>
    </div>
  );
}
