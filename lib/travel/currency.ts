/**
 * A trip has one currency its totals are kept in. An item or a payment made
 * in another one carries that currency and what one unit of it is worth in
 * the trip's (`exchangeRate`). One rate per currency per trip: an item priced
 * in euros and the payment that covers it convert alike, so paying exactly
 * what something costs leaves nothing owed, whatever the rate is.
 */
export type Converted = { currency?: string | null; exchangeRate?: string | number | null };

/** What one unit of the row's currency is worth in the trip's; 1 for the trip's own. */
export function rateOf(row: Converted): number {
  if (!row.currency) return 1;
  const rate = Number(row.exchangeRate);
  return Number.isFinite(rate) && rate > 0 ? rate : 1;
}

/** The currency a row's own figures are in. */
export function currencyOf(row: Converted, tripCurrency: string): string {
  return row.currency || tripCurrency;
}

/** Whether a row is in a currency other than the trip's. */
export function isForeign(row: Converted, tripCurrency: string): boolean {
  return Boolean(row.currency) && row.currency !== tripCurrency;
}

/** A payment's amount in the trip's currency. */
export function paidAmount(payment: Converted & { amount: string | null }): number {
  const amount = parseFloat(payment.amount ?? "0");
  return (Number.isFinite(amount) ? amount : 0) * rateOf(payment);
}

/** The rate each other currency already has on a trip, from its items and payments. */
export function tripRates(rows: Converted[]): Record<string, number> {
  const rates: Record<string, number> = {};
  for (const row of rows) {
    if (row.currency && !(row.currency in rates)) rates[row.currency] = rateOf(row);
  }
  return rates;
}

/** Offered first when picking a currency, ahead of the rest of the list. */
export const COMMON_CURRENCIES = ["USD", "EUR", "GBP", "CRC", "MXN", "CAD", "CHF", "JPY", "EGP", "COP"] as const;

/**
 * A rate as it is typed and saved: six significant figures, no trailing
 * zeros. By significance, not by decimals — one colón is 0.0021 dollars, and
 * four decimals of that is a rate a fifth off.
 */
export function formatRate(rate: number): string {
  return plainRate(Number(rate.toPrecision(6)));
}

/** A rate in plain digits, within the eight decimals a saved rate can have. */
export function plainRate(rate: number): string {
  return rate.toFixed(8).replace(/\.?0+$/, "");
}
