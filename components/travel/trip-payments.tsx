"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { Check, Plus, Receipt, Trash2, Users } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/ui/confirm-action";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/ui/date-field";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { MoneyInput } from "@/components/ui/money-input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Mono, Text } from "@/components/ui/typography";
import { EmptyState } from "@/components/ui/empty-state";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import {
  addTripContributionAction,
  deleteTripContributionAction,
  updateTripContributionAction,
} from "@/app/actions/travel";
import type { TripContribution, TripWithRelations } from "@/types/travel";
import { formatTripMoney, moneyRange } from "@/lib/travel/format";
import { currencyOf, formatRate, isForeign, paidAmount } from "@/lib/travel/currency";
import {
  CurrencyFields,
  initialMoneyChoice,
  moneyPayload,
  rateError,
  useTripRates,
} from "@/components/travel/currency-fields";
import { isoDay } from "@/lib/travel/calendar";
import { formatDay } from "@/lib/utils/date";
import { initialsOf } from "@/lib/utils/format";
import { cn } from "@/lib/utils";
import {
  PendingBadge,
  pendingDelay,
  pendingRowClass,
  usePendingProposal,
  useSettledKeys,
  usePendingMark,
  usePendingTrip,
} from "./assistant/pending-preview";

export type PaymentsTraveller = {
  id: string;
  name: string;
  isYou: boolean;
  owedLow: number;
  owedHigh: number;
};

const contributionsOf = (trip: TripWithRelations): TripContribution[] => trip.contributions;
/** Not by who paid: a traveller the same proposal adds has a preview id too. */
const contributionSign = (c: TripContribution): string =>
  [c.amount, c.currency ?? "", c.paidOn ?? "", c.note ?? ""].join("\u0000");

/**
 * What has actually been handed over, against what is estimated.
 *
 * Deliberately two different kinds of number. What somebody owes is a range,
 * because the trip is still mostly quotes; what they have paid is exact,
 * because money either moved or it did not. Rendering the paid figure as a
 * range too would suggest the bank statement is also an estimate.
 *
 * Follows the traveller selected upstairs for the same reason the itinerary
 * does: one selection, one answer everywhere on the page.
 */
export function TripPayments({
  tripId,
  currency,
  travellers,
  contributions,
  selected,
  onSelect,
  onManageTravellers,
}: {
  tripId: string;
  currency: string;
  travellers: PaymentsTraveller[];
  contributions: TripContribution[];
  /** Traveller in focus, or null for everybody. */
  selected: string | null;
  /** Puts one traveller in focus, here and across the page. */
  onSelect?: (memberId: string | null) => void;
  /** Opens the travellers' list: the way out of a trip with nobody on it. */
  onManageTravellers?: () => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  /** Where focus goes when the payment it was on is deleted out from under it. */
  const logButtonRef = useRef<HTMLButtonElement>(null);

  const byMember = useMemo(() => {
    const paid = new Map<string, number>();
    for (const c of contributions) {
      paid.set(c.memberId, (paid.get(c.memberId) ?? 0) + paidAmount(c));
    }
    return paid;
  }, [contributions]);

  const shown = selected
    ? contributions.filter((c) => c.memberId === selected)
    : contributions;
  const keyOf = useSettledKeys(contributions, contributionsOf, contributionSign);
  // Payments a previewed proposal removes: listed, crossed out, not counted.
  const removed = usePendingTrip()?.removed.payments ?? [];
  const ghosts = selected ? removed.filter((c) => c.memberId === selected) : removed;

  const focus = travellers.find((t) => t.id === selected) ?? null;

  const paid = focus
    ? (byMember.get(focus.id) ?? 0)
    : [...byMember.values()].reduce((a, b) => a + b, 0);
  const owedLow = focus
    ? focus.owedLow
    : travellers.reduce((sum, t) => sum + t.owedLow, 0);
  const owedHigh = focus
    ? focus.owedHigh
    : travellers.reduce((sum, t) => sum + t.owedHigh, 0);

  // Against the low estimate: it is the figure that can actually be settled,
  // and measuring progress against the high one would leave a fully-paid trip
  // reading as short.
  const pct = owedLow > 0 ? Math.min(100, (paid / owedLow) * 100) : 0;
  const left = Math.max(0, owedLow - paid);

  const open = contributions.find((c) => c.id === openId) ?? null;
  const rates = Object.entries(useTripRates());
  // Who is behind and who is square, while nobody is singled out. Somebody
  // who owes nothing and paid nothing has no line to read.
  // It stays while one of them is in focus: the row pressed must not vanish
  // from under the finger, and pressing it again is the way back.
  const standing = travellers
    .map((t) => ({ ...t, paid: byMember.get(t.id) ?? 0 }))
    .filter((t) => t.owedHigh > 0 || t.paid > 0);

  const nameOf = (memberId: string) =>
    travellers.find((t) => t.id === memberId)?.name ?? "Someone";

  return (
    <Card>
      <CardHeader>
        {/* Same as the itinerary's badge: under the heading on a phone, where
            the row has Log payment at the other end and nothing to spare. */}
        <CardTitle
          as="h2"
          className="flex flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-2"
        >
          <span>Payments</span>
          {focus && (
            <Badge variant="outline" className="text-2xs font-normal">
              {focus.isYou ? "you" : focus.name}
            </Badge>
          )}
        </CardTitle>
        {/* CardAction, not a flex override on the header: CardHeader is a grid
            that grows a second column when it finds one. */}
        {travellers.length > 0 && (
          <CardAction>
            <Button
              ref={logButtonRef}
              size="sm"
              variant="outline"
              onClick={() => setAdding(true)}
              aria-label="Log payment"
            >
              {/* Icon only between `lg` and `xl`: there the sidebar leaves
                  this column ~240px, and "Payments" plus the labelled button
                  ran the button past the card's padding. */}
              <Plus /> <span className="lg:max-xl:hidden">Log payment</span>
            </Button>
          </CardAction>
        )}
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        {travellers.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No travellers yet"
            description="A payment has to come from somebody — add the people going first."
            action={
              onManageTravellers && (
                <Button variant="outline" size="sm" onClick={onManageTravellers}>
                  Add travellers
                </Button>
              )
            }
          />
        ) : (
          <>
            <div className="flex flex-col gap-1.5">
              {/* Wraps: in the narrow aside at 1024px the "of $8,747 ~ $9,977"
                  beside the paid figure ran off the card's edge and was cut. */}
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                <Mono className="text-xl font-semibold tabular-nums sm:text-2xl">
                  {formatTripMoney(paid, currency)}
                </Mono>
                <Mono className="shrink-0 text-xs text-muted-foreground">
                  of {moneyRange(owedLow, owedHigh, currency)}
                </Mono>
              </div>
              <Progress value={pct} aria-label="Paid so far" />
              <Text className="text-pretty text-2xs text-muted-foreground">
                {left > 0 ? (
                  <>
                    {formatTripMoney(left, currency)} still to go
                    {owedHigh > owedLow && (
                      <> — up to {formatTripMoney(owedHigh - paid, currency)} if
                        every estimate lands high</>
                    )}
                  </>
                ) : (
                  "Covered against the low estimate."
                )}
              </Text>
            </div>

            {standing.length > 1 && (
              <ul className="-mx-2 flex flex-col" aria-label="Paid by traveller">
                {standing.map((t) => {
                  const settled = t.owedLow > 0 && t.paid >= t.owedLow - 0.005;
                  return (
                    <li key={t.id}>
                      <button
                        type="button"
                        onClick={() => onSelect?.(t.id === selected ? null : t.id)}
                        aria-pressed={t.id === selected}
                        aria-label={`${t.name}: paid ${formatTripMoney(t.paid, currency)} of ${formatTripMoney(t.owedLow, currency)}. Show only ${t.isYou ? "your" : "their"} part`}
                        className={cn(
                          "grid w-full cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2.5 gap-y-1.5 rounded-md px-2 py-2 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          t.id === selected && "bg-muted/60"
                        )}
                      >
                        <span
                          aria-hidden
                          className={cn(
                            "row-span-2 grid size-8 place-items-center rounded-full text-2xs font-semibold uppercase",
                            settled ? "bg-success/10 text-success dark:bg-success/20" : "bg-muted text-muted-foreground"
                          )}
                        >
                          {settled ? <Check className="size-4" /> : initialsOf(t.name)}
                        </span>
                        {/* Wraps: in the narrow aside the figures took the
                            row and left the name one letter. */}
                        <span className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2">
                          <Text weight="medium" className="truncate">
                            {t.isYou ? `${t.name} (you)` : t.name}
                          </Text>
                          <Mono className="text-xs tabular-nums">
                            {formatTripMoney(t.paid, currency)}
                            <span className="text-muted-foreground"> / {formatTripMoney(t.owedLow, currency)}</span>
                          </Mono>
                        </span>
                        <Progress
                          value={t.owedLow > 0 ? Math.min(100, (t.paid / t.owedLow) * 100) : 0}
                          aria-hidden
                          className="col-start-2 h-1"
                        />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            {rates.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {rates.map(([code, rate]) => (
                  <Badge key={code} variant="outline" className="font-mono text-2xs font-normal tabular-nums">
                    1 {code} = {formatRate(rate)} {currency}
                  </Badge>
                ))}
              </div>
            )}

            {shown.length + ghosts.length === 0 ? (
              <EmptyState
                icon={Receipt}
                title={
                  focus
                    ? `Nothing from ${focus.isYou ? "you" : focus.name} yet`
                    : "No payments logged yet"
                }
              />
            ) : (
              <ul className="-mx-2 divide-y" aria-label="Payments">
                {[...shown, ...ghosts].map((c, i) => (
                  <PaymentRow
                    key={keyOf(c.id)}
                    index={i}
                    contribution={c}
                    currency={currency}
                    // Hidden when the list is already one person's: repeating
                    // the name on every line says nothing.
                    who={focus ? null : nameOf(c.memberId)}
                    onOpen={() => setOpenId(c.id)}
                  />
                ))}
              </ul>
            )}
          </>
        )}
      </CardContent>

      {/* One dialog, two jobs. Logging a payment and correcting one ask for
          the same four things, and giving them separate forms made them look
          like different work. */}
      {open && (
        <PaymentDialog
          tripId={tripId}
          contribution={open}
          currency={currency}
          travellers={travellers}
          onClose={() => setOpenId(null)}
          focusAfterDelete={logButtonRef}
        />
      )}
      {adding && (
        <PaymentDialog
          tripId={tripId}
          currency={currency}
          travellers={travellers}
          payerId={focus?.id}
          onClose={() => setAdding(false)}
        />
      )}
    </Card>
  );
}

/**
 * A payment is a record, not a row of controls.
 *
 * The delete button used to sit at the right on hover, which meant every
 * amount was pushed a button's width off the edge to hold space for something
 * usually invisible. Tapping the record opens a dialog instead: the whole row
 * is the target, and the amount runs to the card's edge where the other
 * figures on this card are.
 */
function PaymentRow({
  index,
  contribution,
  currency,
  who,
  onOpen,
}: {
  index: number;
  contribution: TripContribution;
  currency: string;
  who: string | null;
  onOpen: () => void;
}) {
  const pending = usePendingMark(contribution.id);
  const settling = usePendingProposal()?.settling ?? false;
  return (
    // The line between payments is the item's, so it is the item that closes up.
    <li data-pending-box>
      <button
        type="button"
        onClick={onOpen}
        style={pending ? pendingDelay(index, settling) : undefined}
        data-pending-row={pending?.mark}
        className={cn(
          "flex w-full cursor-pointer flex-col gap-0.5 rounded-md px-2 py-2.5 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          pendingRowClass(pending?.mark),
          pending?.mark === "remove" && "line-through opacity-70"
        )}
      >
        <span className="flex w-full items-baseline justify-between gap-2">
          <Text weight="medium" className="flex min-w-0 items-center gap-2">
            <span className="truncate">{who ?? contribution.note ?? "Payment"}</span>
            {pending && <PendingBadge mark={pending.mark} />}
          </Text>
          <Mono className="shrink-0 whitespace-nowrap text-sm font-medium tabular-nums">
            {formatTripMoney(parseFloat(contribution.amount), currencyOf(contribution, currency))}
          </Mono>
        </span>
        <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          {contribution.paidOn && (
            <Mono className="text-2xs">
              {formatDay(contribution.paidOn)}
            </Mono>
          )}
          {who && contribution.note && <span className="truncate">{contribution.note}</span>}
          {isForeign(contribution, currency) && (
            <Mono className="ml-auto shrink-0 text-2xs">
              ≈ {formatTripMoney(paidAmount(contribution), currency)}
            </Mono>
          )}
        </span>
      </button>
    </li>
  );
}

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
function PaymentDialog({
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
}) {
  const removed = useRef(false);
  const [saving, startSave] = useTransition();
  const [deleting, startDelete] = useTransition();
  const [amount, setAmount] = useState(contribution?.amount ?? "");
  const [note, setNote] = useState(contribution?.note ?? "");
  const [paidOn, setPaidOn] = useState(
    // The local day, not the UTC one: `toISOString()` west of Greenwich in
    // the evening already reads as tomorrow, so a payment logged tonight was
    // dated for a day that has not happened.
    contribution?.paidOn ?? isoDay(new Date())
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
      const res = contribution
        ? await updateTripContributionAction(tripId, {
            id: contribution.id,
            amount,
            ...moneyPayload(money, currency),
            note: note.trim() || null,
            paidOn: paidOn || null,
          })
        : await addTripContributionAction(tripId, {
            memberId,
            amount,
            ...moneyPayload(money, currency),
            note: note.trim() || null,
            paidOn: paidOn || null,
          });
      if (res.success) {
        toast.success(contribution ? "Payment updated" : "Payment logged");
        onClose();
      } else {
        toast.error(res.error);
      }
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
                  const res = await deleteTripContributionAction(tripId, contribution.id);
                  if (res.success) {
                    toast.success("Payment removed");
                    removed.current = true;
                    onClose();
                  } else {
                    toast.error(res.error);
                  }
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
