import { listCost, type PricedItem } from "./pricing";

export type SplitMember = {
  id: string;
  name: string;
  /** Share of anything not assigned to specific payers, 0–100. Null = take an
   *  equal share of whatever the explicit shares leave over. */
  sharePercent: number | null;
  /**
   * Taken off everything this person pays, 0–100: a staff rate, a child's
   * fare. It lowers their bill and the trip's total with it; nobody else
   * picks up the difference.
   */
  discountPercent?: number | null;
};

export type SplitItem = PricedItem & {
  id: string;
  title: string;
  /** Members covering THIS item. Empty means "however the trip splits". */
  payerIds: string[];
  /**
   * A discount on THIS item, by member id, 0–100. It wins over the member's
   * trip-wide one, the way an item's payers win over the trip's split, so 0
   * here means "full price on this one".
   */
  discounts?: Record<string, number>;
};

/**
 * One item's contribution to one person's bill, as a range.
 *
 * Both ends travel together on purpose. They were once a single `amount` that
 * carried the low end alone, and every reader downstream presented it as if it
 * were the answer — a $600–$800 flight showed up as a flat $600.
 */
export type ShareLine = {
  itemId: string;
  title: string;
  low: number;
  high: number;
  /** Present only when a discount applied: its rate and what it took off. */
  saved?: { percent: number; low: number; high: number };
};

export type MemberShare = {
  memberId: string;
  name: string;
  /** What this person owes across the whole trip, low and high. */
  owedLow: number;
  owedHigh: number;
  /** What their discounts took off, already out of `owed`. */
  savedLow: number;
  savedHigh: number;
  /** Per item, so the figure can be explained rather than asserted. */
  lines: ShareLine[];
};

/**
 * Is this traveller named in a per-item list?
 *
 * Empty means everybody, which is what an empty list has always meant here.
 * Used for attendees — who an item is FOR — and deliberately not for payers:
 * the festival is all four travellers' even though two of them cover it, so
 * filtering an itinerary on who pays hides it from the two being invited.
 */
export function itemConcerns(memberIds: string[], memberId: string): boolean {
  return memberIds.length === 0 || memberIds.includes(memberId);
}

/**
 * How the trip splits when an item names no payers.
 *
 * Members with an explicit percentage take it; the rest divide what is left
 * equally. That way "Ana pays 60%" needs one number rather than everybody
 * restating theirs, and the shares always total 100 even when nobody has set
 * any.
 */
export function defaultShares(members: SplitMember[]): Map<string, number> {
  const shares = new Map<string, number>();
  if (members.length === 0) return shares;

  const fixed = members.filter((m) => m.sharePercent !== null);
  const rest = members.filter((m) => m.sharePercent === null);
  const claimed = fixed.reduce((sum, m) => sum + (m.sharePercent ?? 0), 0);

  // Everybody fixed and the total short of 100: scale up so the whole trip is
  // still charged to somebody. 30/30 used to leave 40% owed by nobody.
  const scale = rest.length === 0 && claimed > 0 && claimed < 100 ? 100 / claimed : 1;
  for (const m of fixed) shares.set(m.id, ((m.sharePercent ?? 0) * scale) / 100);

  if (rest.length > 0) {
    // Never negative: if the fixed shares already exceed 100 the remainder is
    // zero, not a rebate for everybody else.
    const remainder = Math.max(0, 100 - claimed) / 100;
    const each = remainder / rest.length;
    for (const m of rest) shares.set(m.id, each);
  }

  return shares;
}

/**
 * What each member owes, item by item, as a range.
 *
 * An item's own payers win over the trip's split — that is the whole point of
 * naming them. Dividing the total by the number of travellers instead would be
 * wrong the moment one person covers the flights and another the hotel, which
 * is the normal case rather than the exception.
 *
 * `perPerson` prices are NOT divided: a $1,900 fare is $1,900 for each person
 * it applies to, so it is charged to each payer in full.
 */
export function splitTrip(items: SplitItem[], members: SplitMember[]): MemberShare[] {
  const shares = defaultShares(members);
  const byMember = new Map<string, MemberShare>(
    members.map((m) => [
      m.id,
      { memberId: m.id, name: m.name, owedLow: 0, owedHigh: 0, savedLow: 0, savedHigh: 0, lines: [] },
    ])
  );
  const tripDiscount = new Map(members.map((m) => [m.id, m.discountPercent ?? 0]));

  const partySize = Math.max(1, members.length);

  const charge = (id: string, item: SplitItem, low: number, high: number) => {
    const share = byMember.get(id);
    if (!share) return;
    const percent = clampPercent(item.discounts?.[id] ?? tripDiscount.get(id) ?? 0);
    if (percent === 0) {
      share.owedLow += low;
      share.owedHigh += high;
      share.lines.push({ itemId: item.id, title: item.title, low, high });
      return;
    }
    const keep = 1 - percent / 100;
    const saved = { percent, low: low - low * keep, high: high - high * keep };
    share.owedLow += low * keep;
    share.owedHigh += high * keep;
    share.savedLow += saved.low;
    share.savedHigh += saved.high;
    share.lines.push({ itemId: item.id, title: item.title, low: low * keep, high: high * keep, saved });
  };

  for (const item of items) {
    if (item.price === null) continue;
    const cost = listCost(item, partySize);
    if (cost.high === 0) continue;

    // Naming nobody means whoever is ON it pays for it. Falling straight
    // through to the trip's own split instead billed the other three for a
    // flight the itinerary had just told them they were not taking — the
    // exact combination the form offers by default (a named attendee, payers
    // left on "Everyone").
    const named = item.payerIds.length > 0 ? item.payerIds : (item.attendeeIds ?? []);
    const payers = named.filter((id) => byMember.has(id));

    if (item.priceUnit === "per_person") {
      // A per-person price is already one person's cost. Whoever it applies to
      // owes the whole unit price, not a slice of the multiplied total.
      const low = (cost.unitLow ?? 0) * cost.rate;
      const high = cost.unitHigh !== null && cost.unitHigh * cost.rate > low ? cost.unitHigh * cost.rate : low;
      const targets = payers.length > 0 ? payers : members.map((m) => m.id);
      // Named payers covering more seats than their own: the item is priced
      // per attendee, so the payers split the attendees' total between them
      // or the other seats' fares vanish from every bill.
      const attendees = (item.attendeeIds ?? []).filter((id) => byMember.has(id));
      const factor =
        attendees.length > 0 && item.payerIds.length > 0 && payers.length > 0 && payers.length < attendees.length
          ? attendees.length / payers.length
          : 1;
      for (const id of targets) charge(id, item, low * factor, high * factor);
      continue;
    }

    if (payers.length > 0) {
      // Named payers divide it equally between themselves — a per-payer
      // percentage is a refinement nobody has asked for yet.
      for (const id of payers) {
        charge(id, item, cost.low / payers.length, cost.high / payers.length);
      }
      continue;
    }

    for (const m of members) {
      const fraction = shares.get(m.id) ?? 0;
      if (fraction === 0) continue;
      charge(m.id, item, cost.low * fraction, cost.high * fraction);
    }
  }

  return members.map((m) => byMember.get(m.id)!);
}

function clampPercent(value: number): number {
  return Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0;
}

/**
 * The same items, each carrying what the discounts take off it.
 *
 * Every total downstream — the banner, a day's subtotal, the calendar, a
 * shared link — reads an item through `itemCost`, which subtracts this. So
 * the discount is worked out once, here, and those figures cannot disagree
 * with the bills they add up to. With no discount anywhere the items come
 * back as they were.
 */
export function withSavings<T extends SplitItem>(items: T[], members: SplitMember[]): T[] {
  const any =
    members.some((m) => (m.discountPercent ?? 0) > 0) ||
    items.some((i) => i.discounts && Object.keys(i.discounts).length > 0);
  if (!any) return items;

  const saved = new Map<string, { low: number; high: number }>();
  for (const share of splitTrip(items, members)) {
    for (const line of share.lines) {
      if (!line.saved) continue;
      const sum = saved.get(line.itemId) ?? { low: 0, high: 0 };
      saved.set(line.itemId, { low: sum.low + line.saved.low, high: sum.high + line.saved.high });
    }
  }
  return items.map((item) => {
    const off = saved.get(item.id);
    return off ? { ...item, saved: off } : item;
  });
}
