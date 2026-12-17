import { rateOf } from "./currency";
import type { TripPriceUnit } from "@/types/travel";

export type PricedItem = {
  price: string | null;
  priceMax: string | null;
  priceUnit: TripPriceUnit;
  /** Set when the price is in another currency than the trip's. */
  currency?: string | null;
  exchangeRate?: string | number | null;
  /** Still a maybe: it costs nothing until it is decided. */
  tentative?: boolean;
  scheduledOn: string | null;
  endsOn: string | null;
  /** Who is on it. Empty (or absent) means the whole party. */
  attendeeIds?: string[];
  /**
   * What the travellers' discounts take off this item, across everybody who
   * pays for it. Worked out by the split (`withSavings`), because a discount
   * is a share of one person's part and only the split knows the parts.
   */
  saved?: { low: number; high: number };
};

/**
 * Nights between check-in and check-out.
 *
 * Nights, not days: a stay from the 15th to the 17th is two nights, and
 * charging three would overstate every hotel by one night. A missing or
 * backwards range is one night rather than zero — an unpriced stay is a gap in
 * the plan, but a free one is a lie.
 */
export function nightsBetween(from: string | null, to: string | null): number {
  if (!from || !to) return 1;
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 1;
  const nights = Math.round((end - start) / 86_400_000);
  return nights > 0 ? nights : 1;
}

/**
 * How many times an item's unit price applies.
 *
 * A per-person price counts the people it is FOR, not everybody on the trip:
 * a fare for one traveller multiplied by four is three fares nobody is taking.
 */
export function multiplier(item: PricedItem, partySize: number): number {
  switch (item.priceUnit) {
    case "per_night":
      return nightsBetween(item.scheduledOn, item.endsOn);
    case "per_person":
      return Math.max(1, item.attendeeIds?.length || partySize);
    default:
      return 1;
  }
}

export type ItemCost = {
  /** Unit price as entered, in the item's own currency. */
  unitLow: number | null;
  unitHigh: number | null;
  /** What one unit of the item's currency is worth in the trip's. */
  rate: number;
  /** What it actually costs once the unit is applied, discounts taken off — in the trip's currency. */
  low: number;
  high: number;
  times: number;
  ranged: boolean;
  /** What the discounts took off; zero on an item without one. */
  saved: { low: number; high: number };
  /** What a maybe would cost if it went ahead; absent on anything decided. */
  maybe?: { low: number; high: number };
};

/** An item's cost with its discounts taken off: what the trip really pays. */
export function itemCost(item: PricedItem, partySize: number): ItemCost {
  const list = listCost(item, partySize);
  const off = item.saved;
  if (!off || (off.low <= 0 && off.high <= 0)) return list;
  const low = Math.max(0, list.low - off.low);
  const high = Math.max(low, list.high - off.high);
  return { ...list, low, high, ranged: high > low, saved: { low: list.low - low, high: list.high - high } };
}

/** An item's cost as priced, before anybody's discount. The split starts here. */
export function listCost(item: PricedItem, partySize: number): ItemCost {
  const unitLow = item.price === null ? null : Number(item.price);
  const unitHigh = item.priceMax === null ? null : Number(item.priceMax);
  const low = Number.isFinite(unitLow as number) ? (unitLow as number) : 0;
  // A missing upper bound means the price IS the estimate, not that the upper
  // bound is zero.
  const high =
    unitHigh !== null && Number.isFinite(unitHigh) && unitHigh > low ? unitHigh : low;
  const times = multiplier(item, partySize);
  const rate = rateOf(item);

  const cost: ItemCost = {
    unitLow: Number.isFinite(unitLow as number) ? unitLow : null,
    unitHigh: unitHigh !== null && Number.isFinite(unitHigh) ? unitHigh : null,
    rate,
    low: low * times * rate,
    high: high * times * rate,
    times,
    ranged: high > low,
    saved: { low: 0, high: 0 },
  };
  // Zero here, where every total, subtotal and share starts, so nothing that
  // adds costs up has to remember to leave a maybe out.
  return item.tentative
    ? { ...cost, low: 0, high: 0, ranged: false, maybe: { low: cost.low, high: cost.high } }
    : cost;
}

export type TripCost = {
  low: number;
  high: number;
  ranged: boolean;
  /** True when any figure depends on how many people are going. */
  perPerson: boolean;
};

export function tripCost(items: PricedItem[], partySize: number): TripCost {
  let low = 0;
  let high = 0;
  let perPerson = false;
  for (const item of items) {
    if (item.price === null) continue;
    const cost = itemCost(item, partySize);
    low += cost.low;
    high += cost.high;
    if (item.priceUnit === "per_person") perPerson = true;
  }
  return { low, high, ranged: high > low, perPerson };
}

/** "per night", "per person", or nothing at all for a plain total. */
export function unitSuffix(unit: TripPriceUnit): string {
  if (unit === "per_night") return "/ night";
  if (unit === "per_person") return "/ person";
  return "";
}
