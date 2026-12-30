import type { tripMembers } from "@/db/schema";
import { moneyRange } from "@/lib/travel/format";
import { spansDays } from "@/lib/travel/item-fields";
import { formatDayRange } from "@/lib/utils/date";
import type { TravelDaySpan } from "@/types/travel-assistant";
import type { Trip, TripContribution, TripItem, TripItemCategory } from "@/types/travel";

/** How the assistant's proposal card words each change: labels, details and before → after. */

export const CATEGORY_LABEL: Record<TripItemCategory, string> = {
  lodging: "Hotel",
  flight: "Flight",
  cruise: "Cruise",
  transport: "Transport",
  food: "Food",
  activity: "Activity",
  shopping: "Shopping",
  other: "Other",
};

const UNIT_SUFFIX = { total: "", per_night: " / night", per_person: " / person" } as const;

export function paymentDetail(p: TripContribution): string {
  return [p.paidOn ? formatDayRange(p.paidOn) : null, p.note].filter(Boolean).join(" · ");
}

export function memberDetail(m: Pick<typeof tripMembers.$inferSelect, "email" | "sharePercent">): string {
  return [m.email, m.sharePercent !== null ? `${Number(m.sharePercent)}% of the cost` : null]
    .filter(Boolean)
    .join(" · ");
}

export function tripSpan(t: Pick<Trip, "startDate" | "endDate">): TravelDaySpan {
  return { from: t.startDate, to: t.endDate ?? t.startDate };
}

/** What the item occupies on a calendar: a return flight is its day out. */
export function itemSpan(i: Pick<TripItem, "scheduledOn" | "endsOn" | "category">): TravelDaySpan | null {
  if (!i.scheduledOn) return null;
  const to = i.endsOn && spansDays(i.category) ? i.endsOn : i.scheduledOn;
  return { from: i.scheduledOn, to };
}

export function count(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? "" : "s"}`;
}

export function tripDetail(t: Pick<Trip, "startDate" | "endDate" | "destination">): string {
  const dates = formatDayRange(t.startDate, t.endDate);
  return t.destination ? `${dates} · ${t.destination}` : dates;
}

function itemPrice(
  i: Pick<TripItem, "price" | "priceMax" | "priceUnit"> & { currency?: string | null },
  tripCurrency: string
): string | null {
  const currency = i.currency || tripCurrency;
  if (i.price === null) return null;
  const low = Number(i.price);
  const high = i.priceMax === null ? low : Number(i.priceMax);
  return `${moneyRange(low, high, currency)}${UNIT_SUFFIX[i.priceUnit]}`;
}

function itemDates(i: Pick<TripItem, "scheduledOn" | "endsOn">): string {
  return i.scheduledOn ? formatDayRange(i.scheduledOn, i.endsOn) : "No date";
}

export function itemDetail(i: TripItem, currency: string): string {
  return [itemDates(i), itemPrice(i, currency)].filter(Boolean).join(" · ");
}

export function tripDiff(before: Trip, after: Trip): string {
  const parts: string[] = [];
  if (before.title !== after.title) parts.push(`Renamed from "${before.title}"`);
  if (before.startDate !== after.startDate || before.endDate !== after.endDate) {
    parts.push(`${formatDayRange(before.startDate, before.endDate)} → ${formatDayRange(after.startDate, after.endDate)}`);
  }
  if (before.destination !== after.destination) parts.push(`Destination ${after.destination ?? "cleared"}`);
  if (before.currency !== after.currency) parts.push(`Currency ${before.currency} → ${after.currency}`);
  if (before.description !== after.description) parts.push("Description");
  if (before.coverPhotoUrl !== after.coverPhotoUrl) parts.push(after.coverPhotoUrl ? "New cover photo" : "Cover photo removed");
  return parts.join(" · ") || "No visible change";
}

export function itemDiff(before: TripItem, after: TripItem, currency: string): string {
  const parts: string[] = [];
  if (before.title !== after.title) parts.push(`Was "${before.title}"`);
  if (before.category !== after.category) parts.push(`${CATEGORY_LABEL[before.category]} → ${CATEGORY_LABEL[after.category]}`);
  if (before.scheduledOn !== after.scheduledOn || before.endsOn !== after.endsOn) {
    parts.push(`${itemDates(before)} → ${itemDates(after)}`);
  }
  const was = itemPrice(before, currency);
  const now = itemPrice(after, currency);
  if (was !== now) parts.push(`${was ?? "No price"} → ${now ?? "no price"}`);
  if (before.fromCode !== after.fromCode || before.toCode !== after.toCode || before.roundTrip !== after.roundTrip) {
    parts.push("Route");
  }
  if (before.tentative !== after.tentative) parts.push(after.tentative ? "Now a maybe" : "Decided");
  if (before.notes !== after.notes) parts.push("Notes");
  if (before.link !== after.link) parts.push("Link");
  return parts.join(" · ") || "Travellers";
}
