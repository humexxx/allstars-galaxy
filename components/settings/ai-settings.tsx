"use client";

import { useRef, useState } from "react";
import { Check, ChevronDown, ChevronRight } from "lucide-react";
import { toast } from "sonner";

import { updateAiSettingsAction } from "@/app/actions/ai-settings";
import { SettingRow } from "@/components/settings/settings-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DateField } from "@/components/ui/date-field";
import { Progress } from "@/components/ui/progress";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Slider } from "@/components/ui/slider";
import { Spinner } from "@/components/ui/spinner";
import { Mono, Text } from "@/components/ui/typography";
import { daysUntil } from "@/lib/ai/key-expiry";
import { cn } from "@/lib/utils";
import {
  AI_EFFORTS,
  AI_FEATURES,
  AI_MODELS,
  aiModel,
  MONTHLY_AI_CREDIT_USD,
  type AiEffort,
  type AiFeature,
  type AiFeatureEfforts,
  type AiFeatureModels,
} from "@/lib/ai/models";
import { formatDay, formatMonthLong } from "@/lib/utils/date";
import { formatCurrency } from "@/lib/utils/format";
import type { AiSettings, AiUsageSummary } from "@/types/ai";

/** The picker's value for "no model of its own". */
const DEFAULT_CHOICE = "default";

/** The first day of the month after `today`'s, as YYYY-MM-DD. */
function nextMonth(today: string): string {
  const [y, m] = today.split("-").map(Number);
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
}

/** How close a month's spend is to the credit: a warning from 80%, past it once it is spent. */
export type CreditLevel = "within" | "near" | "over";

export function creditLevel(spent: number, credit: number): CreditLevel {
  // Exactly the credit is all of it, not past it.
  if (spent > credit) return "over";
  return spent >= credit * 0.8 ? "near" : "within";
}

const CREDIT_FILL: Record<CreditLevel, string> = {
  within: "bg-primary",
  near: "bg-warning",
  over: "bg-destructive",
};

/** A month's spend as a share of the credit, 0-100: the meter's value. */
export function creditShare(spent: number, credit: number): number {
  return Math.min(100, Math.max(0, (spent / credit) * 100));
}

/**
 * The app's AI, for admins: which model answers, what it has spent against
 * the plan's monthly credit, and when the API key runs out.
 *
 * Spend is the app's own count — each answer's tokens at list prices — since
 * an individual Console account cannot read its balance through the API.
 */
export function AiSettingsPane({
  settings,
  usage,
  keyConfigured,
  today,
}: {
  settings: AiSettings;
  usage: AiUsageSummary;
  keyConfigured: boolean;
  /** The reader's day, YYYY-MM-DD. */
  today: string;
}) {
  const [model, setModel] = useState(settings.model);
  const [effort, setEffort] = useState<AiEffort>(settings.effort);
  // The slider moves `effort` as it is dragged; this is the one last saved.
  const savedEffort = useRef<AiEffort>(settings.effort);
  const effortNow = AI_EFFORTS.find((e) => e.id === effort) ?? AI_EFFORTS[0];
  const [expiresOn, setExpiresOn] = useState(settings.apiKeyExpiresOn ?? "");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [featuresOpen, setFeaturesOpen] = useState(false);
  const [featureModels, setFeatureModels] = useState<AiFeatureModels>(settings.featureModels);
  const [featureEfforts, setFeatureEfforts] = useState<AiFeatureEfforts>(settings.featureEfforts);
  const [saving, setSaving] = useState<"model" | "effort" | "feature" | "expiry" | null>(null);

  async function save(
    field: "model" | "effort" | "feature" | "expiry",
    patch: {
      model?: string;
      effort?: AiEffort;
      featureModel?: { feature: AiFeature; model: string | null };
      featureEffort?: { feature: AiFeature; effort: AiEffort | null };
      apiKeyExpiresOn?: string | null;
    },
    undo: () => void
  ): Promise<void> {
    setSaving(field);
    const result = await updateAiSettingsAction(patch).catch(() => ({
      success: false as const,
      error: "Failed to save the setting",
    }));
    setSaving(null);
    if (!result.success) {
      undo();
      toast.error(result.error);
    }
  }

  const own = AI_FEATURES.filter((f) => featureModels[f.id] || featureEfforts[f.id]);
  const ownModels = own
    .map((f) => {
      const itsModel = featureModels[f.id] ? aiModel(featureModels[f.id]).label : null;
      const itsEffort = AI_EFFORTS.find((e) => e.id === featureEfforts[f.id])?.label.toLowerCase();
      if (itsModel) return `${f.label} uses ${itsModel}${itsEffort ? ` at ${itsEffort} effort` : ""}.`;
      return `${f.label} runs at ${itsEffort} effort.`;
    })
    .join(" ");
  const [month, ...earlier] = usage.months;
  const spent = month.costUsd;
  const level = creditLevel(spent, MONTHLY_AI_CREDIT_USD);
  const daysLeft = expiresOn ? daysUntil(today, expiresOn) : null;

  return (
    <>
      <SettingRow
        label="Model"
        description={[aiModel(model).blurb, effortNow.blurb, ownModels].filter(Boolean).join(" ")}
        control={
          <div className="flex items-center gap-2">
            {saving !== null && saving !== "expiry" && <Spinner className="size-3.5 text-muted-foreground" />}
            <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  aria-label="Model and effort the assistants use"
                  className="w-56 justify-between font-normal"
                >
                  <span className="truncate">
                    {aiModel(model).label}
                    <span className="text-muted-foreground"> · {effortNow.label}</span>
                  </span>
                  <ChevronDown className="text-muted-foreground" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="flex w-80 flex-col gap-1 p-2">
                <div role="radiogroup" aria-label="Model" className="flex flex-col">
                  {AI_MODELS.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      role="radio"
                      aria-checked={m.id === model}
                      onClick={() => {
                        if (m.id === model) return;
                        const previous = model;
                        setModel(m.id);
                        void save("model", { model: m.id }, () => setModel(previous));
                      }}
                      className="flex items-center justify-between gap-3 rounded-md px-2 py-2 text-left outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/50"
                    >
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <Text weight="medium">{m.label}</Text>
                        <Text variant="small">{m.blurb}</Text>
                      </span>
                      {m.id === model && <Check className="size-4 shrink-0" aria-hidden="true" />}
                    </button>
                  ))}
                </div>
                <Separator />
                <div className="flex flex-col gap-3 px-2 pt-2 pb-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <Text weight="medium" id="ai-effort-label">
                      Effort
                    </Text>
                    <Text variant="small">{effortNow.label}</Text>
                  </div>
                  <Slider
                    aria-labelledby="ai-effort-label"
                    aria-valuetext={effortNow.label}
                    min={0}
                    max={AI_EFFORTS.length - 1}
                    step={1}
                    value={[AI_EFFORTS.findIndex((e) => e.id === effort)]}
                    onValueChange={([at]) => setEffort(AI_EFFORTS[at].id)}
                    onValueCommit={([at]) => {
                      const next = AI_EFFORTS[at].id;
                      if (next === savedEffort.current) return;
                      const previous = savedEffort.current;
                      savedEffort.current = next;
                      void save("effort", { effort: next }, () => {
                        savedEffort.current = previous;
                        setEffort(previous);
                      });
                    }}
                  />
                  <div className="flex justify-between" aria-hidden="true">
                    <Text variant="small">Faster</Text>
                    <Text variant="small">More careful</Text>
                  </div>
                </div>
                <Separator />
                <button
                  type="button"
                  onClick={() => {
                    setPickerOpen(false);
                    setFeaturesOpen(true);
                  }}
                  className="flex items-center justify-between gap-3 rounded-md px-2 py-2 text-left outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/50"
                >
                  <Text weight="medium">Models by feature</Text>
                  <span className="flex items-center gap-1 text-muted-foreground">
                    <Text variant="small">{own.length === 0 ? "All follow this" : `${own.length} on ${own.length === 1 ? "its" : "their"} own`}</Text>
                    <ChevronRight className="size-4" aria-hidden="true" />
                  </span>
                </button>
              </PopoverContent>
            </Popover>
          </div>
        }
      />

      <Dialog open={featuresOpen} onOpenChange={setFeaturesOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Models by feature</DialogTitle>
            <DialogDescription>
              A feature can answer with a model and an effort of its own. Default follows what is chosen for the
              app.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4 sm:gap-3">
            {AI_FEATURES.map((feature) => (
              <div
                key={feature.id}
                className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
              >
                <Text className="whitespace-nowrap">{feature.label}</Text>
                <div className="flex gap-2">
                  <Select
                    value={featureModels[feature.id] ?? DEFAULT_CHOICE}
                    onValueChange={(next) => {
                      const previous = featureModels;
                      const picked = next === DEFAULT_CHOICE ? null : next;
                      const after = { ...featureModels };
                      if (picked === null) delete after[feature.id];
                      else after[feature.id] = picked;
                      setFeatureModels(after);
                      void save("feature", { featureModel: { feature: feature.id, model: picked } }, () =>
                        setFeatureModels(previous)
                      );
                    }}
                  >
                    <SelectTrigger aria-label={`${feature.label} model`} className="min-w-0 flex-1 sm:w-60 sm:flex-none">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={DEFAULT_CHOICE}>Default ({aiModel(model).label})</SelectItem>
                      {AI_MODELS.map((m) => (
                        <SelectItem key={m.id} value={m.id}>
                          {m.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select
                    value={featureEfforts[feature.id] ?? DEFAULT_CHOICE}
                    onValueChange={(next) => {
                      const previous = featureEfforts;
                      const picked = AI_EFFORTS.find((e) => e.id === next)?.id ?? null;
                      const after = { ...featureEfforts };
                      if (picked === null) delete after[feature.id];
                      else after[feature.id] = picked;
                      setFeatureEfforts(after);
                      void save("feature", { featureEffort: { feature: feature.id, effort: picked } }, () =>
                        setFeatureEfforts(previous)
                      );
                    }}
                  >
                    <SelectTrigger aria-label={`${feature.label} effort`} className="w-36 shrink-0">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={DEFAULT_CHOICE}>Default ({effortNow.label})</SelectItem>
                      {AI_EFFORTS.map((e) => (
                        <SelectItem key={e.id} value={e.id}>
                          {e.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      <SettingRow
        label={formatMonthLong(`${month.month}-01`)}
        description="Estimated from each answer's tokens at list prices, by calendar month. Your exact balance is in Claude Console."
      >
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <Mono className="text-xl font-semibold sm:text-2xl">{formatCurrency(spent)}</Mono>
            <Text variant="small" className={cn("tabular-nums", level === "over" && "text-destructive")}>
              of {formatCurrency(MONTHLY_AI_CREDIT_USD)} ·{" "}
              {level === "over"
                ? `${formatCurrency(spent - MONTHLY_AI_CREDIT_USD)} over`
                : `${formatCurrency(MONTHLY_AI_CREDIT_USD - spent)} left`}
            </Text>
          </div>
          <Progress
            value={creditShare(spent, MONTHLY_AI_CREDIT_USD)}
            aria-label="Share of the monthly credit spent"
            indicatorClassName={CREDIT_FILL[level]}
          />
          <Text variant="small" className="tabular-nums">
            Today {formatCurrency(usage.today.costUsd)} · {month.requests} calls this month · renews{" "}
            {formatDay(nextMonth(today))}
          </Text>
        </div>
      </SettingRow>

      {earlier.length > 0 && (
        <SettingRow label="Earlier months">
          <ul className="flex flex-col gap-1">
            {earlier.map((m) => (
              <li key={m.month} className="flex flex-col gap-1">
                <div className="flex justify-between gap-3 text-sm">
                  <span>{formatMonthLong(`${m.month}-01`)}</span>
                  <Mono className="text-muted-foreground">
                    {formatCurrency(m.costUsd)} · {m.requests} calls
                  </Mono>
                </div>
                {/* On this month's scale, so the months compare at a glance. */}
                <Progress
                  value={creditShare(m.costUsd, MONTHLY_AI_CREDIT_USD)}
                  aria-label={`Share of the ${formatMonthLong(`${m.month}-01`)} credit spent`}
                  className="h-1"
                  indicatorClassName={
                    creditLevel(m.costUsd, MONTHLY_AI_CREDIT_USD) === "over" ? "bg-destructive" : "bg-muted-foreground/40"
                  }
                />
              </li>
            ))}
          </ul>
        </SettingRow>
      )}

      <SettingRow
        label="API key"
        description={
          keyConfigured
            ? "ANTHROPIC_API_KEY is set on this server."
            : "ANTHROPIC_API_KEY is not set on this server, so the assistant is off."
        }
        control={
          keyConfigured ? <Badge variant="success">Set</Badge> : <Badge variant="warning">Missing</Badge>
        }
      />

      <SettingRow
        label="Key expires"
        description="The date Claude Console showed when you created the key. Admins are reminded 30, 20 and 10 days before, then every day."
        control={
          <div className="flex items-center gap-2">
            {saving === "expiry" && <Spinner className="size-3.5 text-muted-foreground" />}
            <DateField
              aria-label="API key expiry date"
              value={expiresOn}
              clearable
              placeholder="Never"
              onChange={(day) => {
                const previous = expiresOn;
                setExpiresOn(day);
                void save("expiry", { apiKeyExpiresOn: day || null }, () => setExpiresOn(previous));
              }}
              className="w-44"
            />
          </div>
        }
      >
        {daysLeft !== null && (
          <Badge variant={daysLeft < 0 ? "destructive" : daysLeft <= 30 ? "warning" : "secondary"}>
            {daysLeft < 0
              ? `Expired ${-daysLeft} day${daysLeft === -1 ? "" : "s"} ago`
              : daysLeft === 0
                ? "Expires today"
                : `${daysLeft} day${daysLeft === 1 ? "" : "s"} left`}
          </Badge>
        )}
      </SettingRow>
    </>
  );
}
