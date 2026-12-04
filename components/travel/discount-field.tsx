"use client";

import { useState } from "react";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { MoneyInput } from "@/components/ui/money-input";
import { formatDiscount, paidFromPercent, parsePercent, percentFromPaid } from "@/lib/travel/discount";
import { cn } from "@/lib/utils";

/**
 * A discount, typed either way: the percentage, or what was really paid.
 *
 * Two boxes that are one value. Whoever knows "20% off" types it and reads
 * the amount; whoever only has the receipt types the amount and the
 * percentage works itself out. No switch between modes: a mode is something
 * to get wrong, and both answers are worth seeing at once.
 *
 * The amount box needs a single full price to measure against, so it is left
 * out while the price is unknown or still a range.
 */
export function DiscountField({
  value,
  onChange,
  full,
  currency,
  who,
  placeholder = "0",
  className,
}: {
  /** The percentage as typed; empty for none. */
  value: string;
  onChange: (value: string) => void;
  /** What this person pays before the discount, when it is one figure. */
  full: number | null;
  currency: string;
  /** Names the boxes for a screen reader: "Ana". */
  who: string;
  /** Shown in an empty percentage box: an inherited discount, usually. */
  placeholder?: string;
  className?: string;
}): React.ReactElement {
  // The box being typed in shows the keystrokes; the other one follows. Once
  // focus leaves, both show the stored value again.
  const [typing, setTyping] = useState<{ box: "percent" | "paid"; text: string } | null>(null);
  const percent = parsePercent(value);

  const percentText =
    typing?.box === "percent" ? typing.text : percent === null ? "" : formatDiscount(percent).slice(0, -1);
  const paidText =
    typing?.box === "paid"
      ? typing.text
      : percent === null || full === null
        ? ""
        : paidFromPercent(full, percent).toFixed(2);

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <InputGroup className="w-24 shrink-0">
        <InputGroupInput
          aria-label={`Discount for ${who}, in percent`}
          inputMode="decimal"
          value={percentText}
          placeholder={placeholder}
          className="text-right tabular-nums"
          onFocus={() => setTyping({ box: "percent", text: percentText })}
          onBlur={() => setTyping(null)}
          onChange={(e) => {
            const text = e.target.value.replace(/[^\d.]/g, "");
            setTyping({ box: "percent", text });
            const typed = parsePercent(text);
            onChange(typed === null ? "" : String(typed));
          }}
        />
        <InputGroupAddon align="inline-end">
          <InputGroupText>%</InputGroupText>
        </InputGroupAddon>
      </InputGroup>
      {full !== null && (
        <>
          <span aria-hidden className="text-xs text-muted-foreground">
            pays
          </span>
          <MoneyInput
            aria-label={`What ${who} really pays`}
            className="min-w-0 flex-1"
            currency={currency}
            value={paidText}
            placeholder={full.toFixed(2)}
            onFocus={() => setTyping({ box: "paid", text: paidText })}
            onBlur={() => setTyping(null)}
            onChange={(text) => {
              setTyping({ box: "paid", text });
              onChange(text.trim() === "" ? "" : String(percentFromPaid(full, Number(text))));
            }}
          />
        </>
      )}
    </div>
  );
}
