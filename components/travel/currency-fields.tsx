"use client";

import { createContext, useContext, useMemo, useRef, useState, useTransition } from "react";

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
import { COMMON_CURRENCIES, formatRate, plainRate } from "@/lib/travel/currency";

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
    ? // The stored rate itself: reopening a row must not round what saving it writes to every other.
      { currency: row.currency, rate: plainRate(Number(row.exchangeRate ?? 1)) }
    : { currency: tripCurrency, rate: "" };
}

/** Every currency the browser knows, for the ones past the common few. */
function everyCurrency(): string[] {
  try {
    return Intl.supportedValuesOf("currency");
  } catch {
    return [];
  }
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
  // What the form shows right now: a suggestion that lands after the user
  // picked something else, or typed a rate, has nothing left to answer.
  const current = useRef({ currency: value.currency, typed: false });
  const options = useMemo(
    () => [
      ...new Set([tripCurrency, value.currency, ...Object.keys(known), ...COMMON_CURRENCIES, ...everyCurrency()]),
    ],
    [tripCurrency, value.currency, known]
  );

  const pick = (currency: string): void => {
    current.current = { currency, typed: false };
    setTyped(false);
    if (currency === tripCurrency) return onChange({ currency, rate: "" });
    if (known[currency]) return onChange({ currency, rate: plainRate(known[currency]) });
    onChange({ currency, rate: "" });
    startLookup(async () => {
      const res = await suggestExchangeRateAction(currency, tripCurrency);
      const now = current.current;
      if (res.success && res.data.rate && now.currency === currency && !now.typed) {
        onChange({ currency, rate: formatRate(res.data.rate) });
      }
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
                name="exchange-rate"
                autoComplete="off"
                inputMode="decimal"
                value={value.rate}
                aria-describedby={`${id}-rate-hint`}
                onChange={(e) => {
                  current.current = { currency: value.currency, typed: true };
                  setTyped(true);
                  // A comma-decimal keypad has no period to offer.
                  onChange({ currency: value.currency, rate: e.target.value.trim().replace(",", ".") });
                }}
                placeholder={looking ? "" : "1.00"}
                className="font-mono tabular-nums"
                aria-invalid={!!error}
              />
              {looking && <Spinner className="absolute right-3 top-1/2 -translate-y-1/2" />}
            </div>
            <FieldError>{error}</FieldError>
          </Field>
        )}
      </div>
      {foreign && (
        <p id={`${id}-rate-hint`} className="mt-1.5 text-pretty text-2xs text-muted-foreground">
          {known[value.currency] && !typed
            ? `The rate this trip already uses for ${value.currency}.`
            : `One rate per currency on a trip: saving this one moves everything else in ${value.currency} to it.`}
        </p>
      )}
    </div>
  );
}
