"use client";

import { sheetFooter } from "@/components/ui/dialog";
import { useState, useTransition } from "react";
import { Percent, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";
import { DiscountField } from "@/components/travel/discount-field";
import { formatDiscount, paidFromPercent, parsePercent } from "@/lib/travel/discount";
import { moneyRange } from "@/lib/travel/format";
import { cn } from "@/lib/utils";
import { formatPercent } from "@/lib/utils/format";
import { setTripMembersAction } from "@/app/actions/travel";

export type MemberDraft = {
  id?: string;
  name: string;
  email: string;
  sharePercent: string;
  /** Off everything they pay, in percent; empty for none. */
  discountPercent: string;
  /**
   * What they pay before that discount, for the items it applies to — the
   * figure "what they really paid" is measured against. Absent on a traveller
   * not saved yet.
   */
  discountable?: { low: number; high: number };
};

/** A draft plus a stable React key: index keys moved typed text and focus
 *  onto the next row whenever one above it was removed. */
type Row = MemberDraft & { key: string };

const blankRow = (): Row => ({
  key: crypto.randomUUID(),
  name: "",
  email: "",
  sharePercent: "",
  discountPercent: "",
});

/**
 * Who is going.
 *
 * A share left blank means "an equal cut of whatever the fixed shares leave
 * over", which is what most trips want and what nobody should have to type.
 * Email is optional and goes nowhere yet — it is here so the list is complete
 * when sending does arrive.
 *
 * A panel, not a dialog of its own: it is the Travellers tab of the trip's
 * Edit dialog, with everything else that changes the trip.
 */
export function MembersForm({
  tripId,
  members,
  currency,
  onClose,
}: {
  tripId: string;
  members: MemberDraft[];
  currency: string;
  onClose: () => void;
}): React.ReactElement {
  const [isPending, startTransition] = useTransition();
  const [rows, setRows] = useState<Row[]>(() =>
    members.length > 0
      ? members.map((m) => ({ ...m, key: m.id ?? crypto.randomUUID() }))
      : [blankRow()]
  );

  const update = (i: number, patch: Partial<MemberDraft>) =>
    setRows((prev) => prev.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const save = () => {
    const filled = rows.filter((r) => r.name.trim());
    startTransition(async () => {
      const res = await setTripMembersAction(tripId, {
        members: filled.map((r) => ({
          id: r.id,
          name: r.name.trim(),
          email: r.email.trim() || null,
          sharePercent: r.sharePercent.trim() === "" ? null : Number(r.sharePercent),
          discountPercent: parsePercent(r.discountPercent) || null,
        })),
      });
      if (res.success) {
        toast.success("Travellers saved");
        onClose();
      } else {
        toast.error(res.error);
      }
    });
  };

  const fixedTotal = rows.reduce(
    (sum, r) => sum + (r.sharePercent.trim() === "" ? 0 : Number(r.sharePercent) || 0),
    0
  );

  /**
   * What a blank share works out to, shown as its placeholder.
   *
   * "Leave a share blank to split the rest equally" asked the reader to do
   * the division; a dash in the box gave no hint of the answer. Mirrors
   * `defaultShares`: whatever the fixed shares leave, divided among the named
   * travellers without one.
   */
  const flexible = rows.filter((r) => r.name.trim() && r.sharePercent.trim() === "").length;
  const equalCut = flexible > 0 ? Math.max(0, 100 - fixedTotal) / flexible : null;
  const equalCutLabel =
    equalCut === null ? "—" : String(Math.round(equalCut * 10) / 10);

  return (
    <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-3">
          <Text variant="small">
            Who is going. Leave a share blank to split the rest equally; a discount comes off
            everything that person pays.
          </Text>
          <div className="hidden gap-2 sm:grid sm:grid-cols-[1fr_1fr_6rem_6rem_2.5rem]">
            {/* Column headings, not field labels: a Label with no control
                to point at announces as a label for nothing. */}
            <Text variant="small" weight="medium">Name</Text>
            <Text variant="small" weight="medium">Email (optional)</Text>
            <Text variant="small" weight="medium">Share</Text>
            <Text variant="small" weight="medium">Discount</Text>
            <span />
          </div>

          {/* On a phone a traveller is two lines — name and remove, then
              email and share — instead of three full-width boxes and a bin on
              a fourth, with the column headings gone and nothing left to say
              which box was which. The placeholders carry the names there. */}
          {rows.map((row, i) => (
            <div
              key={row.key}
              className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2.5rem] gap-2 border-b pb-3 last:border-b-0 last:pb-0 sm:grid-cols-[1fr_1fr_6rem_6rem_2.5rem] sm:border-b-0 sm:pb-0"
            >
              <Input
                aria-label={`Name of traveller ${i + 1}`}
                name={`traveller-${i + 1}-name`}
                autoComplete="off"
                value={row.name}
                onChange={(e) => update(i, { name: e.target.value })}
                placeholder="Name"
                className="col-span-2 sm:col-span-1"
              />
              <Input
                aria-label={`Email of traveller ${i + 1}`}
                name={`traveller-${i + 1}-email`}
                type="email"
                autoComplete="off"
                spellCheck={false}
                value={row.email}
                onChange={(e) => update(i, { email: e.target.value })}
                placeholder="Email (optional)"
                className="col-span-3 row-start-2 sm:col-span-1 sm:col-start-2 sm:row-start-1"
              />
              <InputGroup className="col-start-1 row-start-3 sm:col-start-3 sm:row-start-1">
                {/* The phone has no column headings, so the box names itself. */}
                <InputGroupAddon className="sm:hidden">
                  <InputGroupText>Share</InputGroupText>
                </InputGroupAddon>
                <InputGroupInput
                  aria-label={`Share for traveller ${i + 1}, in percent`}
                  inputMode="decimal"
                  value={row.sharePercent}
                  onChange={(e) => update(i, { sharePercent: e.target.value })}
                  placeholder={row.name.trim() ? equalCutLabel : "—"}
                  className="text-right tabular-nums"
                />
                <InputGroupAddon align="inline-end">
                  <InputGroupText>%</InputGroupText>
                </InputGroupAddon>
              </InputGroup>
              <TripDiscount
                row={row}
                index={i}
                currency={currency}
                onChange={(discountPercent) => update(i, { discountPercent })}
              />
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="col-start-3 row-start-1 self-center text-destructive sm:col-start-5"
                aria-label={`Remove ${row.name.trim() || `traveller ${i + 1}`}`}
                disabled={rows.length === 1}
                onClick={() => setRows((prev) => prev.filter((r) => r.key !== row.key))}
              >
                <Trash2 />
              </Button>
            </div>
          ))}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() =>
                setRows((prev) => [...prev, blankRow()])
              }
            >
              <Plus /> Add traveller
            </Button>
            {fixedTotal > 0 && (
              <Text
                role="status"
                className={cn(
                  "text-2xs",
                  fixedTotal > 100 ? "text-destructive" : "text-muted-foreground"
                )}
              >
                Fixed shares total {formatPercent(fixedTotal, 0)}
                {fixedTotal > 100 && " — that is more than the whole trip"}
              </Text>
            )}
          </div>

          <Text className="text-2xs text-muted-foreground">
            Removing somebody also removes them as a payer on any activity they
            were covering. A discount on one item is set on that item.
          </Text>
        </div>

        <div className={cn("flex justify-end gap-2", sheetFooter)}>
          <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button type="button" onClick={save} disabled={isPending || fixedTotal > 100}>
            {isPending && <Spinner />}
            {isPending ? "Saving…" : "Save travellers"}
          </Button>
        </div>
    </div>
  );
}

/**
 * One traveller's discount on the whole trip: a button that says what it is,
 * opening the two boxes that set it.
 *
 * Behind a button because the row is already four fields wide, and because
 * the amount box needs a sentence beside it — what the figure is measured
 * against — that a table cell has no room for.
 */
function TripDiscount({
  row,
  index,
  currency,
  onChange,
}: {
  row: Row;
  index: number;
  currency: string;
  onChange: (value: string) => void;
}): React.ReactElement {
  const who = row.name.trim() || `traveller ${index + 1}`;
  const percent = parsePercent(row.discountPercent);
  const base = row.discountable;
  // One figure to measure against, or the amount box has nothing to say.
  const full = base && base.low > 0 && base.high === base.low ? base.low : null;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          aria-label={
            percent ? `Discount for ${who}: ${formatDiscount(percent)}` : `Add a discount for ${who}`
          }
          className={cn(
            "col-start-2 row-start-3 justify-between px-3 font-normal tabular-nums sm:col-start-4 sm:row-start-1",
            !percent && "text-muted-foreground"
          )}
        >
          <span className="sm:hidden">Discount</span>
          {percent ? formatDiscount(percent) : <Percent />}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="flex w-80 flex-col gap-3">
        <div className="flex flex-col gap-1">
          <Text weight="medium">Discount for {who}</Text>
          <Text variant="small">
            Off everything they pay on this trip. Type the percentage
            {full !== null && ", or what they really pay and it works itself out"}.
          </Text>
        </div>
        <DiscountField value={row.discountPercent} onChange={onChange} full={full} currency={currency} who={who} />
        {base && base.high > 0 && (
          <Text variant="small" role="status">
            {percent
              ? `${moneyRange(paidFromPercent(base.low, percent), paidFromPercent(base.high, percent), currency)} instead of ${moneyRange(base.low, base.high, currency)}.`
              : `${moneyRange(base.low, base.high, currency)} without a discount.`}
          </Text>
        )}
        {percent !== null && (
          <Button type="button" size="sm" variant="ghost" className="self-start" onClick={() => onChange("")}>
            Remove discount
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}
