"use client";

import { useRef, useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";

import {
  addTripContributionAction,
  deleteTripContributionAction,
  updateTripContributionAction,
} from "@/app/actions/travel";
import {
  CurrencyFields,
  initialMoneyChoice,
  moneyPayload,
  rateError,
} from "@/components/travel/currency-fields";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { DateField } from "@/components/ui/date-field";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { runAction } from "@/lib/actions/run";
import { localDayOf } from "@/lib/utils/date";
import type { TripContribution } from "@/types/travel";

import type { PaymentsTraveller } from "./trip-payments";

/**
 * One payment, whether it exists yet or not.
 *
 * Logging and correcting ask for the same four things, so they are the same
 * form — separate ones made the two look like different work, and the second
 * had to be kept in step with the first by hand.
 *
 * Who paid is fixed once a payment exists: moving it to another person
 * rewrites two balances at once and only one of them is on screen. Delete it
 * and log it again, where both changes are visible as what they are.
 */
export function PaymentDialog({
  tripId,
  contribution,
  currency,
  travellers,
  payerId,
  onClose,
  focusAfterDelete,
}: {
  tripId: string;
  /** Absent when logging a new one. */
  contribution?: TripContribution;
  currency: string;
  travellers: PaymentsTraveller[];
  /**
   * Fixed payer for a new payment — set when the card is already filtered to
   * one traveller. Its presence IS the decision, so the form does not ask.
   */
  payerId?: string;
  onClose: () => void;
  /**
   * The row that opened this dialog is gone once its payment is deleted, and
   * Radix would hand focus back to it — i.e. to nothing, dropping a keyboard
   * user at the top of the page.
   */
  focusAfterDelete?: React.RefObject<HTMLButtonElement | null>;
}): React.ReactElement {
  const removed = useRef(false);
  const [saving, startSave] = useTransition();
  const [deleting, startDelete] = useTransition();
  const [amount, setAmount] = useState(contribution?.amount ?? "");
  const [note, setNote] = useState(contribution?.note ?? "");
  const [paidOn, setPaidOn] = useState(
    // The local day, not the UTC one: `toISOString()` west of Greenwich in
    // the evening already reads as tomorrow, so a payment logged tonight was
    // dated for a day that has not happened.
    contribution?.paidOn ?? localDayOf(new Date())
  );
  const [memberId, setMemberId] = useState(
    contribution?.memberId ??
      payerId ??
      travellers.find((t) => t.isYou)?.id ??
      travellers[0]?.id ??
      ""
  );

  const [amountError, setAmountError] = useState<string | null>(null);
  const [money, setMoney] = useState(() => initialMoneyChoice(contribution, currency));
  const [moneyError, setMoneyError] = useState<string | null>(null);

  const busy = saving || deleting;
  const payer = travellers.find((t) => t.id === (contribution?.memberId ?? memberId));

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d+(\.\d{1,2})?$/.test(amount) || parseFloat(amount) <= 0) {
      setAmountError("Enter an amount above zero");
      return;
    }
    setAmountError(null);
    const badRate = rateError(money, currency);
    setMoneyError(badRate);
    if (badRate) return;
    if (!contribution && !memberId) {
      toast.error("Pick who paid");
      return;
    }
    startSave(async () => {
      const { ok } = await runAction(
        contribution
          ? updateTripContributionAction(tripId, {
              id: contribution.id,
              amount,
              ...moneyPayload(money, currency),
              note: note.trim() || null,
              paidOn: paidOn || null,
            })
          : addTripContributionAction(tripId, {
              memberId,
              amount,
              ...moneyPayload(money, currency),
              note: note.trim() || null,
              paidOn: paidOn || null,
            }),
        {
          success: contribution ? "Payment updated" : "Payment logged",
          failure: contribution ? "Could not update the payment" : "Could not log the payment",
        }
      );
      if (ok) onClose();
    });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="sm:max-w-sm"
        onCloseAutoFocus={(e) => {
          if (!removed.current || !focusAfterDelete?.current) return;
          e.preventDefault();
          focusAfterDelete.current.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>
            {contribution ? `Payment from ${payer?.name ?? "somebody"}` : "Log a payment"}
          </DialogTitle>
          <DialogDescription>
            {contribution
              ? "Change what it was for, how much, or when. To move it to somebody else, remove it and log it again."
              : "Money that has actually changed hands — not what is still owed."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSave} className="flex flex-col gap-4">
          {!contribution && !payerId && travellers.length > 1 && (
            <Field className="gap-1.5">
              <FieldLabel htmlFor="payment-payer" className="text-xs">
                Who paid
              </FieldLabel>
              <Select value={memberId} onValueChange={setMemberId}>
                <SelectTrigger id="payment-payer" className="w-full">
                  <SelectValue placeholder="Pick a traveller" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {travellers.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.isYou ? `${t.name} (you)` : t.name}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <Field className="gap-1.5" data-invalid={!!amountError}>
              <FieldLabel htmlFor="edit-amount" className="text-xs">Amount</FieldLabel>
              <MoneyInput
                id="edit-amount"
                value={amount}
                onChange={setAmount}
                currency={money.currency}
                placeholder="0.00"
                aria-invalid={!!amountError}
              />
              <FieldError>{amountError}</FieldError>
            </Field>
            <Field className="gap-1.5">
              <FieldLabel htmlFor="edit-date" className="text-xs">Paid on</FieldLabel>
              <DateField
                id="edit-date"
                value={paidOn}
                onChange={setPaidOn}
                placeholder="Not recorded"
                clearable
              />
            </Field>
          </div>
          <CurrencyFields
            id="payment"
            tripCurrency={currency}
            value={money}
            onChange={(next) => {
              setMoney(next);
              setMoneyError(null);
            }}
            error={moneyError}
          />
          <Field className="gap-1.5">
            <FieldLabel htmlFor="edit-note" className="text-xs">
              Note <span className="text-muted-foreground">(optional)</span>
            </FieldLabel>
            <Input
              id="edit-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Bank transfer"
            />
          </Field>

          <DialogFooter className="sm:justify-between">
            {contribution ? (
            <ConfirmAction
              title="Delete this payment?"
              description="It stops counting towards what has been paid for the trip. This cannot be undone."
              onConfirm={() =>
                startDelete(async () => {
                  const { ok } = await runAction(deleteTripContributionAction(tripId, contribution.id), {
                    success: "Payment removed",
                    failure: "Could not remove the payment",
                  });
                  if (!ok) return;
                  removed.current = true;
                  onClose();
                })
              }
            >
              <Button
                type="button"
                variant="ghost"
                className="text-destructive hover:text-destructive"
                disabled={busy}
              >
                {deleting ? <Spinner /> : <Trash2 />}
                {deleting ? "Removing…" : "Delete"}
              </Button>
            </ConfirmAction>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {saving && <Spinner />}
                {saving ? "Saving…" : contribution ? "Save" : "Log payment"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
