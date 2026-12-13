"use client";

import { useState, useTransition } from "react";
import { ClipboardCheck } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { Mono, Text } from "@/components/ui/typography";

import { saveConfirmationAction } from "@/app/actions/finance-confirmations";
import { shownCash } from "@/lib/finance/cash";
import { runAction } from "@/lib/actions/run";
import { formatCurrency } from "@/lib/utils/format";
import { amountError, normalizeAmount } from "@/lib/finance/amount-input";
import type { FinancePlanDebt } from "@/types/finance";

type ConfirmationDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The reader chose "Skip for now", as opposed to the dialog just closing. */
  onSkip?: () => void;
  onSaved?: () => void;
  planId: string;
  planName: string;
  monthLabel: string;
  projected: {
    savings: number;
    investments: number;
    debts: Array<{ debtId: string; name: string; balance: number }>;
  };
  debts: FinancePlanDebt[];
};

export function ConfirmationDialog({
  open,
  onOpenChange,
  onSkip,
  onSaved,
  planId,
  planName,
  monthLabel,
  projected,
  debts,
}: ConfirmationDialogProps) {
  const [isPending, startTransition] = useTransition();

  const [savings, setSavings] = useState<string>(shownCash(projected.savings).toFixed(2));
  const [investments, setInvestments] = useState<string>(
    projected.investments.toFixed(2)
  );
  const [notes, setNotes] = useState<string>("");
  const [debtBalances, setDebtBalances] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const d of debts) {
      const projectedDebt = projected.debts.find((p) => p.debtId === d.id);
      map[d.id] = projectedDebt ? projectedDebt.balance.toFixed(2) : d.initialBalance;
    }
    return map;
  });

  // Shown after the first submit attempt, then live as the reader fixes them.
  const [attempted, setAttempted] = useState(false);
  const errors = {
    savings: amountError(savings, true),
    investments: amountError(investments, false),
    debts: Object.fromEntries(
      debts.map((d) => [d.id, amountError(debtBalances[d.id] ?? "", false)])
    ) as Record<string, string | null>,
  };
  const hasErrors =
    errors.savings !== null ||
    errors.investments !== null ||
    Object.values(errors.debts).some((e) => e !== null);
  const show = (e: string | null): string | null => (attempted ? e : null);

  const handleSubmit = () => {
    setAttempted(true);
    if (hasErrors) return;
    startTransition(async () => {
      // The action revalidates the plan and the dashboard, so the recalibrated
      // projection arrives with its response.
      const result = await runAction(
        saveConfirmationAction({
          planId,
          confirmedSavings: normalizeAmount(savings),
          confirmedInvestments: normalizeAmount(investments),
          notes: notes.trim() || null,
          debtBalances: debts.map((d) => ({
            debtId: d.id,
            confirmedBalance: normalizeAmount(debtBalances[d.id] ?? ""),
          })),
        }),
        {
          success: "Confirmation saved — the projection will recalibrate from here.",
          failure: "Failed to save the confirmation",
        }
      );
      if (result.ok) {
        onSaved?.();
        onOpenChange(false);
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-2xl"
        onInteractOutside={(e) => e.preventDefault()}
        // This dialog opens by itself, before anyone has read it. On a touch
        // screen, focusing its first field threw the keyboard over half the
        // sheet — and over all of a phone on its side, which is wider than
        // `sm`; there the dialog takes the focus, and a tap picks the field.
        onOpenAutoFocus={(e) => {
          if (window.matchMedia("(pointer: coarse)").matches) {
            e.preventDefault();
            (e.currentTarget as HTMLElement).focus();
          }
        }}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ClipboardCheck className="size-5 shrink-0" aria-hidden="true" />
            Confirm your {monthLabel} balances
          </DialogTitle>
          <DialogDescription>
            Plan <strong>{planName}</strong> — check your real account balances and
            adjust the numbers below. The projection will use these as the new
            baseline going forward.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field className="gap-2">
              <FieldLabel htmlFor="conf-savings">Cash</FieldLabel>
              <Input
                id="conf-savings"
                inputMode="decimal"
                value={savings}
                onChange={(e) => setSavings(e.target.value)}
                aria-invalid={show(errors.savings) !== null || undefined}
                aria-describedby="conf-savings-hint conf-savings-error"
              />
              <FieldDescription id="conf-savings-hint">
                Projected: <Mono>{formatCurrency(shownCash(projected.savings))}</Mono>
              </FieldDescription>
              <FieldError id="conf-savings-error">{show(errors.savings)}</FieldError>
            </Field>
            <Field className="gap-2">
              <FieldLabel htmlFor="conf-investments">Investments</FieldLabel>
              <Input
                id="conf-investments"
                inputMode="decimal"
                value={investments}
                onChange={(e) => setInvestments(e.target.value)}
                aria-invalid={show(errors.investments) !== null || undefined}
                aria-describedby="conf-investments-hint conf-investments-error"
              />
              <FieldDescription id="conf-investments-hint">
                Projected: <Mono>{formatCurrency(projected.investments)}</Mono>
              </FieldDescription>
              <FieldError id="conf-investments-error">
                {show(errors.investments)}
              </FieldError>
            </Field>
          </div>

          {debts.length > 0 && (
            <FieldSet className="gap-2">
              <FieldLegend variant="label" className="mb-2">
                Debt balances
              </FieldLegend>
              <div className="flex flex-col gap-3 rounded-lg border p-3">
                {debts.map((d) => {
                  const projectedDebt = projected.debts.find((p) => p.debtId === d.id);
                  const error = show(errors.debts[d.id] ?? null);
                  const errorId = `conf-debt-${d.id}-error`;
                  return (
                    <div key={d.id} className="grid items-center gap-2 sm:grid-cols-2 sm:gap-3">
                      <div className="min-w-0">
                        <Text variant="body" weight="medium" className="truncate">
                          {d.name}
                        </Text>
                        <Text variant="small">
                          Projected: <Mono>{formatCurrency(projectedDebt?.balance ?? 0)}</Mono>
                        </Text>
                      </div>
                      <div className="flex flex-col gap-1">
                        <Input
                          inputMode="decimal"
                          value={debtBalances[d.id] ?? ""}
                          onChange={(e) =>
                            setDebtBalances({ ...debtBalances, [d.id]: e.target.value })
                          }
                          aria-label={`Confirmed balance for ${d.name}`}
                          aria-invalid={error !== null || undefined}
                          aria-describedby={error ? errorId : undefined}
                        />
                        <FieldError id={errorId}>{error}</FieldError>
                      </div>
                    </div>
                  );
                })}
              </div>
            </FieldSet>
          )}

          <Field className="gap-2">
            <FieldLabel htmlFor="conf-notes">Notes (optional)</FieldLabel>
            <Textarea
              id="conf-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder="Anything unusual this month?"
            />
          </Field>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              onSkip?.();
              onOpenChange(false);
            }}
            disabled={isPending}
          >
            Skip for now
          </Button>
          <Button onClick={handleSubmit} disabled={isPending}>
            {isPending && <Spinner />}
            {isPending ? "Saving…" : "Save confirmation"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
