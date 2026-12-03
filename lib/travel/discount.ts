import type { TripPriceUnit } from "@/types/travel";

import { splitTrip } from "./split";

/**
 * A discount is stored as a percentage and often known as an amount: "it was
 * $230 and she paid $184". These two turn one into the other, so a form can
 * offer both boxes and keep them telling the same story.
 */

/** Six decimals: what the column keeps, and enough to give the cents back. */
const round6 = (n: number): number => Math.round(n * 1e6) / 1e6;

/** A typed percentage as a number in 0–100, or null for blank or nonsense. */
export function parsePercent(text: string): number | null {
  if (text.trim() === "") return null;
  const n = Number(text);
  if (!Number.isFinite(n)) return null;
  return Math.min(100, Math.max(0, n));
}

/**
 * The discount that turns `full` into `paid`. Paying the full price or more
 * is no discount, not a negative one.
 */
export function percentFromPaid(full: number, paid: number): number {
  if (!(full > 0) || !Number.isFinite(paid)) return 0;
  return round6(Math.min(100, Math.max(0, (1 - paid / full) * 100)));
}

/** What is left of `full` after `percent` off. */
export function paidFromPercent(full: number, percent: number): number {
  return full * (1 - Math.min(100, Math.max(0, percent)) / 100);
}

/** "20%", "12.5%", "33.33%": at most two decimals, none it does not need. */
export function formatDiscount(percent: number): string {
  return `${Number(percent.toFixed(2))}%`;
}

export type PayingTraveller = {
  id: string;
  name: string;
  /** Both read by the discounts: what each pays is a share of the price. */
  sharePercent?: number | null;
  discountPercent?: number | null;
};

/**
 * Who pays for an item as the form stands, and how much before any discount.
 * The real split over a one-item trip, so the figure a discount is measured
 * against is the one the bill will carry. Unpriced, it is whoever would pay.
 */
export function itemPayers<T extends PayingTraveller>(
  travellers: T[],
  form: {
    price: string;
    priceMax: string;
    priceUnit: TripPriceUnit;
    scheduledOn: string | null;
    endsOn: string | null;
    payerIds: string[];
    attendeeIds: string[];
  }
): (T & { full: { low: number; high: number } | null })[] {
  const amount = (text: string): string | null => (/^\d+(\.\d+)?$/.test(text.trim()) ? text.trim() : null);
  const draft = { ...form, id: "draft", title: "", price: amount(form.price), priceMax: amount(form.priceMax) };
  const lines = new Map(
    splitTrip(
      [draft],
      travellers.map((t) => ({ id: t.id, name: t.name, sharePercent: t.sharePercent ?? null }))
    ).map((share) => [share.memberId, share.lines[0] ?? null])
  );
  const named = form.payerIds.length > 0 ? form.payerIds : form.attendeeIds;
  return travellers
    .filter((t) => (draft.price === null ? named.length === 0 || named.includes(t.id) : lines.get(t.id)))
    .map((t) => ({ ...t, full: lines.get(t.id) ?? null }));
}

