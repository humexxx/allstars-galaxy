"use client";

import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { DateField } from "@/components/ui/date-field";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import {
  RadioGroup,
  RadioGroupItem,
} from "@/components/ui/radio-group";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Eyebrow, Text } from "@/components/ui/typography";
import { cn } from "@/lib/utils";
import type { LineKind, RecurrenceType } from "@/types/finance";

import {
  parseDayOfMonth,
  RecurrenceFields,
  useRecurrence,
  type RecurrenceValue,
} from "./recurrence-fields";

export type LineVariant = "income" | "expense";

export type LineFormValues = {
  name: string;
  monthlyAmount: string;
  kind: LineKind;
  dayOfMonth: number | null;
  date: string | null;
  startDate?: string | null;
  endDate?: string | null;
  // Income-only: someone paying back what they owe the user.
  owedToMe?: boolean;
  // Recurrence model. Defaults to monthly_day so existing flows behave
  // identically.
  recurrenceType: RecurrenceType;
  weekOfMonth: number | null;
  dayOfWeek: number | null;
  intervalMonths: number | null;
  recurrenceStart: string | null;
};

type LineFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  variant: LineVariant;
  initial?: Partial<LineFormValues> & { id?: string };
  // Pre-fill the date for one-time entries when opened from the calendar.
  defaultDate?: string;
  /** Rejects when the save failed; the caller has already said so, and the
   *  dialog stays open with the input intact. */
  onSubmit: (values: LineFormValues) => Promise<void>;
  onCloseAutoFocus?: (event: Event) => void;
};

/** Same rule as the server's `moneySchema`: non-negative, up to 2 decimals. */
const MONEY = /^\d+(\.\d{1,2})?$/;

export function LineFormDialog({
  open,
  onOpenChange,
  variant,
  initial,
  defaultDate,
  onSubmit,
  onCloseAutoFocus,
}: LineFormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" onCloseAutoFocus={onCloseAutoFocus}>
        {/* Mount/unmount the form when the dialog opens so its state always
            starts fresh from `initial` — avoids the setState-in-effect pattern
            and keeps the form predictable across open/close cycles. */}
        {open && (
          <LineForm
            variant={variant}
            initial={initial}
            defaultDate={defaultDate}
            onSubmit={onSubmit}
            onCancel={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

type LineFormProps = {
  variant: LineVariant;
  initial?: Partial<LineFormValues> & { id?: string };
  defaultDate?: string;
  onSubmit: (values: LineFormValues) => Promise<void>;
  onCancel: () => void;
};

function LineForm({
  variant,
  initial,
  defaultDate,
  onSubmit,
  onCancel,
}: LineFormProps) {
  const isEdit = Boolean(initial?.id);
  const noun = variant === "income" ? "income" : "expense";
  const nameInputId = useId();
  const amountInputId = useId();
  const amountErrorId = useId();
  const domInputId = useId();
  const owedInputId = useId();
  const owedErrorId = useId();

  const [name, setName] = useState(initial?.name ?? "");
  const [amount, setAmount] = useState(initial?.monthlyAmount ?? "");
  const [kind, setKind] = useState<LineKind>(
    initial?.kind ?? (defaultDate ? "one_time" : "recurring")
  );
  const [date, setDate] = useState<string | null>(
    initial?.date ?? defaultDate ?? null
  );
  const [startDate, setStartDate] = useState<string | null>(
    initial?.startDate ?? null
  );
  const [endDate, setEndDate] = useState<string | null>(
    initial?.endDate ?? null
  );
  const { value: recurrence, set: setRecurrence } = useRecurrence(initial);
  const [owedToMe, setOwedToMe] = useState(initial?.owedToMe ?? false);
  const [submitting, setSubmitting] = useState(false);

  // The server rejects anything else as "Invalid input" with no hint of which
  // field; saying so here, next to the field, is the useful version.
  const amountInvalid = amount.trim().length > 0 && !MONEY.test(amount.trim());
  // Same rule as the schema: an open-ended repayment would be owed forever.
  const owedNeedsEnd =
    variant === "income" && owedToMe && kind === "recurring" && !endDate;

  const canSubmit =
    name.trim().length > 0 &&
    amount.trim().length > 0 &&
    !amountInvalid &&
    !owedNeedsEnd &&
    (kind === "recurring" || (kind === "one_time" && !!date));

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      const { dayOfMonth, ...rule } = recurrence;
      await onSubmit({
        name: name.trim(),
        monthlyAmount: amount.trim() || "0",
        kind,
        dayOfMonth: kind === "recurring" ? parseDayOfMonth(dayOfMonth) : null,
        date: kind === "one_time" ? date : null,
        // Only persist start/end for incomes — expenses ignore these.
        ...(variant === "income"
          ? {
              startDate: kind === "recurring" ? startDate : null,
              endDate: kind === "recurring" ? endDate : null,
              owedToMe,
            }
          : {}),
        ...rule,
      });
      onCancel();
    } catch {
      // Already reported by the caller; stay open so nothing typed is lost.
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {isEdit ? `Edit ${noun}` : `Add ${noun}`}
        </DialogTitle>
        <DialogDescription>
          {variant === "income"
            ? "Money coming in. Recurring incomes can have a start/end window."
            : "Money going out. Recurring or a one-time payment."}
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-col gap-4">
        <Field className="gap-2">
          <FieldLabel htmlFor={nameInputId}>Name</FieldLabel>
          <Input
            id={nameInputId}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={variant === "income" ? "Main job" : "Rent"}
          />
        </Field>

        <Field className="gap-2" data-invalid={amountInvalid || undefined}>
          <FieldLabel htmlFor={amountInputId}>Amount</FieldLabel>
          <Input
            id={amountInputId}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="decimal"
            placeholder="0.00"
            aria-invalid={amountInvalid || undefined}
            aria-describedby={amountInvalid ? amountErrorId : undefined}
          />
          {amountInvalid && (
            <FieldError id={amountErrorId}>
              Use a positive number with up to 2 decimals.
            </FieldError>
          )}
        </Field>

        <ScheduleSection
          kind={kind}
          setKind={setKind}
          date={date}
          setDate={setDate}
          startDate={startDate}
          setStartDate={setStartDate}
          endDate={endDate}
          setEndDate={setEndDate}
          recurrence={recurrence}
          onRecurrenceChange={setRecurrence}
          domInputId={domInputId}
          noun={noun}
          showWindow={variant === "income"}
        />

        {variant === "income" && (
          <Field
            orientation="horizontal"
            className="justify-between rounded-lg border p-3"
            data-invalid={owedNeedsEnd || undefined}
          >
            <FieldContent>
              <FieldLabel htmlFor={owedInputId} className="cursor-pointer">
                Owed to you
              </FieldLabel>
              <FieldDescription>
                Someone is paying you back. It counts in your net worth until it arrives.
              </FieldDescription>
              {owedNeedsEnd && (
                <FieldError id={owedErrorId}>
                  Set an end date under Schedule → Advanced: the month of the last repayment.
                </FieldError>
              )}
            </FieldContent>
            <Switch
              id={owedInputId}
              checked={owedToMe}
              onCheckedChange={setOwedToMe}
              aria-describedby={owedNeedsEnd ? owedErrorId : undefined}
            />
          </Field>
        )}
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={onCancel} disabled={submitting}>
          Cancel
        </Button>
        <Button onClick={handleSubmit} disabled={!canSubmit || submitting}>
          {submitting && <Spinner />}
          {submitting ? "Saving…" : isEdit ? "Save" : "Add"}
        </Button>
      </DialogFooter>
    </>
  );
}

type ScheduleSectionProps = {
  kind: LineKind;
  setKind: (k: LineKind) => void;
  date: string | null;
  setDate: (v: string | null) => void;
  startDate: string | null;
  setStartDate: (v: string | null) => void;
  endDate: string | null;
  setEndDate: (v: string | null) => void;
  recurrence: RecurrenceValue;
  onRecurrenceChange: (patch: Partial<RecurrenceValue>) => void;
  domInputId: string;
  noun: string;
  showWindow: boolean; // only incomes expose start/end window
};

// Groups every "when does this hit?" field into a single visual block so users
// don't have to scan the dialog to figure out the schedule. Start/end window
// lives behind an Advanced collapsible since most users won't touch it.
function ScheduleSection({
  kind,
  setKind,
  date,
  setDate,
  startDate,
  setStartDate,
  endDate,
  setEndDate,
  recurrence,
  onRecurrenceChange,
  domInputId,
  noun,
  showWindow,
}: ScheduleSectionProps): React.ReactElement {
  const [advancedOpen, setAdvancedOpen] = useState(
    // Auto-expand if there's already data in there so users see what they have.
    Boolean(startDate || endDate)
  );
  const dateId = useId();
  const startId = useId();
  const endId = useId();

  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-muted/20 p-3">
      <Eyebrow as="div">Schedule</Eyebrow>

      <FieldSet>
        <FieldLegend variant="label" className="mb-2">
          Type
        </FieldLegend>
        <RadioGroup
          value={kind}
          onValueChange={(v) => setKind(v as LineKind)}
          className="flex gap-4"
        >
          <label className="flex items-center gap-2 text-sm">
            <RadioGroupItem value="recurring" />
            Recurring
          </label>
          <label className="flex items-center gap-2 text-sm">
            <RadioGroupItem value="one_time" />
            One-time
          </label>
        </RadioGroup>
      </FieldSet>

      {kind === "recurring" ? (
        <RecurrenceFields
          value={recurrence}
          onChange={onRecurrenceChange}
          domInputId={domInputId}
          noun={noun}
        />
      ) : (
        <Field className="gap-2">
          <FieldLabel htmlFor={dateId}>Date</FieldLabel>
          <DateField
            id={dateId}
            value={date ?? ""}
            onChange={(d) => setDate(d || null)}
            placeholder="Pick a date"
          />
        </Field>
      )}

      {showWindow && kind === "recurring" && (
        <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen}>
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="flex w-full items-center justify-between rounded px-1 py-1 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              <span>Advanced</span>
              <ChevronDown
                aria-hidden="true"
                className={cn(
                  "size-3.5 transition-transform duration-200",
                  advancedOpen && "rotate-180"
                )}
              />
            </button>
          </CollapsibleTrigger>
          <CollapsibleContent className="pt-2">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field className="gap-2">
                <FieldLabel htmlFor={startId}>Start date</FieldLabel>
                <DateField
                  id={startId}
                  value={startDate ?? ""}
                  onChange={(d) => setStartDate(d || null)}
                  placeholder="Plan start"
                  clearable
                />
              </Field>
              <Field className="gap-2">
                <FieldLabel htmlFor={endId}>End date</FieldLabel>
                <DateField
                  id={endId}
                  value={endDate ?? ""}
                  onChange={(d) => setEndDate(d || null)}
                  placeholder="No end"
                  clearable
                />
              </Field>
            </div>
            <Text variant="small" className="pt-1.5">
              Limit when this income is active. Leave both empty to run from
              plan start to end.
            </Text>
          </CollapsibleContent>
        </Collapsible>
      )}
    </div>
  );
}
