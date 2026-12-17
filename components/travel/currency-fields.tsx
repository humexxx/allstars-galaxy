"use client";

import { createContext, useContext, useState, useTransition } from "react";

import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Mono } from "@/components/ui/typography";
import { suggestExchangeRateAction } from "@/app/actions/travel";
import { COMMON_CURRENCIES, formatRate } from "@/lib/travel/currency";

/** The rate each other currency already has on the open trip. */
const TripRatesContext = createContext<Record<string, number>>({});

export function TripRatesProvider({
  rates,
  children,
}: {
  rates: Record<string, number>;
  children: React.ReactNode;
}): React.ReactElement {
  return <TripRatesContext.Provider value={rates}>{children}</TripRatesContext.Provider>;
}

export function useTripRates(): Record<string, number> {
  return useContext(TripRatesContext);
}

export type MoneyChoice = {
  /** The currency the figures are typed in; the trip's own when they are plain. */
  currency: string;
  /** What one unit of it is worth in the trip's currency, as typed. */
  rate: string;
};

export function initialMoneyChoice(
  row: { currency?: string | null; exchangeRate?: string | null } | undefined,
  tripCurrency: string
): MoneyChoice {
  return row?.currency
    ? { currency: row.currency, rate: formatRate(Number(row.exchangeRate ?? 1)) }
    : { currency: tripCurrency, rate: "" };
}

const RATE = /^\d{1,9}(\.\d{1,8})?$/;

/** What is wrong with the rate, or null. A choice in the trip's currency needs none. */
export function rateError(choice: MoneyChoice, tripCurrency: string): string | null {
  if (choice.currency === tripCurrency) return null;
  return RATE.test(choice.rate) && parseFloat(choice.rate) > 0 ? null : "Enter a rate like 1.17";
}

/** The two fields an action takes: both null for the trip's own currency. */
export function moneyPayload(
  choice: MoneyChoice,
  tripCurrency: string
): { currency: string | null; exchangeRate: string | null } {
  return choice.currency === tripCurrency
    ? { currency: null, exchangeRate: null }
    : { currency: choice.currency, exchangeRate: choice.rate };
}

/**
 * Which currency a price or a payment is in, and what it is worth in the
 * trip's. The rate starts from the one the trip already uses for that
 * currency, or from today's when it is the first.
 */
export function CurrencyFields({
  id,
  tripCurrency,
  value,
  onChange,
  error,
  className,
}: {
  id: string;
  tripCurrency: string;
  value: MoneyChoice;
  onChange: (next: MoneyChoice) => void;
  error?: string | null;
  className?: string;
}): React.ReactElement {
  const known = useContext(TripRatesContext);
  const [looking, startLookup] = useTransition();
  const [typed, setTyped] = useState(false);
  const foreign = value.currency !== tripCurrency;
  const options = [...new Set([tripCurrency, value.currency, ...Object.keys(known), ...COMMON_CURRENCIES])];

  const pick = (currency: string): void => {
    if (currency === tripCurrency) return onChange({ currency, rate: "" });
    if (known[currency]) return onChange({ currency, rate: formatRate(known[currency]) });
    onChange({ currency, rate: "" });
    setTyped(false);
    startLookup(async () => {
      const res = await suggestExchangeRateAction(currency, tripCurrency);
      if (res.success && res.data.rate) onChange({ currency, rate: formatRate(res.data.rate) });
    });
  };

  return (
    <div className={className}>
      <div className="grid grid-cols-2 gap-2.5">
        <Field className="gap-1">
          <FieldLabel htmlFor={`${id}-currency`} className="text-xs">
            Currency
          </FieldLabel>
          <Select value={value.currency} onValueChange={pick}>
            <SelectTrigger id={`${id}-currency`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {options.map((code) => (
                  <SelectItem key={code} value={code}>
                    {code}
                    {code === tripCurrency && <span className="text-muted-foreground"> · trip</span>}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
        {foreign && (
          <Field className="gap-1" data-invalid={!!error}>
            <FieldLabel htmlFor={`${id}-rate`} className="text-xs">
              <Mono>1 {value.currency}</Mono> in {tripCurrency}
            </FieldLabel>
            <div className="relative">
              <Input
                id={`${id}-rate`}
                inputMode="decimal"
                value={value.rate}
                onChange={(e) => {
                  setTyped(true);
                  onChange({ currency: value.currency, rate: e.target.value.trim() });
                }}
                placeholder={looking ? "" : "1.00"}
                className="font-mono tabular-nums"
                aria-invalid={!!error}
              />
              {looking && <Spinner className="absolute left-3 top-1/2 -translate-y-1/2" />}
            </div>
            <FieldError>{error}</FieldError>
          </Field>
        )}
      </div>
      {foreign && (
        <p className="mt-1.5 text-pretty text-2xs text-muted-foreground">
          {known[value.currency] && !typed
            ? `The rate this trip already uses for ${value.currency}.`
            : `One rate per currency on a trip: saving this one moves everything else in ${value.currency} to it.`}
        </p>
      )}
    </div>
  );
}
