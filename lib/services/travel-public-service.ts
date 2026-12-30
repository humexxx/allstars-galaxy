import "server-only";

import { cache } from "react";

import { and, asc, eq, isNotNull, isNull } from "drizzle-orm";

import { db } from "@/db";
import {
  trips,
  tripContributions,
  tripItems,
  tripItemAttendees,
  tripItemPayers,
  tripItemStops,
  tripMembers,
  tripPhotos,
  tripShares,
} from "@/db/schema";
import { paidAmount } from "@/lib/travel/currency";
import { itemCost } from "@/lib/travel/pricing";
import {
  itemConcerns,
  splitTrip,
  withSavings,
  type SplitItem,
  type SplitMember,
} from "@/lib/travel/split";
import type {
  PublicTripItem,
  PublicTripScope,
  PublicTripView,
  TripItemWithStops,
} from "@/types/travel";

import { attachItemRelations, loadItemDiscounts } from "./travel-service";

/**
 * Resolves a public share token to the trip view rendered on `/trips/{token}`.
 *
 * Returns null when:
 *   - the token doesn't exist
 *   - the share has been revoked
 *   - the share has expired
 *
 * No auth required — the token IS the credential. Callers should never expose
 * trip ownership data (userId) or other shares of the same trip back to the
 * public renderer.
 *
 * `React.cache()` so `generateMetadata` and the page body share one DB hit per
 * request — same reason `getTripWithRelations` is wrapped.
 */
export const getPublicTripByToken = cache(async function getPublicTripByToken(
  token: string
): Promise<PublicTripView | null> {
  const [found] = await db
    .select({ share: tripShares, trip: trips })
    .from(tripShares)
    .innerJoin(trips, eq(trips.id, tripShares.tripId))
    .where(and(eq(tripShares.token, token), isNull(tripShares.revokedAt)));
  if (!found) return null;
  const { share, trip } = found;
  if (share.expiresAt && share.expiresAt.getTime() < Date.now()) return null;

  const scopedTo = share.memberId;

  // Everything the page needs in one round of queries. The scope's members
  // and payments do not depend on the items or the photos, so awaiting them
  // afterwards would have cost a second round trip for no ordering reason —
  // and at ~86ms each that is the whole budget of a small page.
  const [items, photos, stops, payers, attendees, scopeRows, memberCount, discounts] = await Promise.all([
    db
      .select()
      .from(tripItems)
      .where(eq(tripItems.tripId, trip.id))
      .orderBy(asc(tripItems.scheduledOn), asc(tripItems.sortOrder), asc(tripItems.createdAt)),
    db
      .select()
      .from(tripPhotos)
      .where(eq(tripPhotos.tripId, trip.id))
      .orderBy(asc(tripPhotos.sortOrder), asc(tripPhotos.createdAt)),
    // A cruise's ports are half of what its row says, so a link that hides
    // them shows a booking rather than a journey. One query for the trip,
    // attached below — a query per item would be N+1.
    db
      .select({
        id: tripItemStops.id,
        itemId: tripItemStops.itemId,
        dayNumber: tripItemStops.dayNumber,
        stopOn: tripItemStops.stopOn,
        place: tripItemStops.place,
        note: tripItemStops.note,
      })
      .from(tripItemStops)
      .innerJoin(tripItems, eq(tripItemStops.itemId, tripItems.id))
      .where(eq(tripItems.tripId, trip.id))
      .orderBy(asc(tripItemStops.dayNumber)),
    // Who covers what, in one query for the trip. `splitTrip` has honoured
    // this since it was written; nothing ever loaded it, so every item was
    // divided among everybody.
    db
      .select({ itemId: tripItemPayers.itemId, memberId: tripItemPayers.memberId })
      .from(tripItemPayers)
      .innerJoin(tripItems, eq(tripItemPayers.itemId, tripItems.id))
      .where(eq(tripItems.tripId, trip.id)),
    // And who is on each item — what a scoped link narrows to.
    db
      .select({ itemId: tripItemAttendees.itemId, memberId: tripItemAttendees.memberId })
      .from(tripItemAttendees)
      .innerJoin(tripItems, eq(tripItemAttendees.itemId, tripItems.id))
      .where(eq(tripItems.tripId, trip.id)),
    // The scope is a bill, so a link without prices has none — and does not
    // read the payments it would only have to hide.
    scopedTo && share.showPrices ? loadScopeRows(trip.id, scopedTo) : null,
    // A whole-trip figure sizes a per-person fare by the party, as the
    // planner does. Only the count is read.
    !scopedTo && share.showPrices
      ? db.$count(tripMembers, eq(tripMembers.tripId, trip.id))
      : null,
    share.showPrices ? loadTripDiscounts(trip.id) : null,
  ]);

  const enriched = await discounted(
    trip.id,
    attachItemRelations(items, stops, photos, payers, attendees),
    discounts,
    scopeRows?.members
  );

  // A link made for one traveller shows that traveller's trip: Ana's flight
  // from Mexico is not a $0 line on Jafet's page, it is not on his page at
  // all. Narrowed on who is ON the item, not who pays for it — the festival
  // is all four travellers' even though two of them cover it. The split
  // still runs over every item, so the totals are unaffected.
  //
  // Built from the items already in hand rather than fetched again — and
  // from the enriched ones, or a scoped link would split a festival ticket
  // among people who are not going to it.
  const scoped = scopeRows && scopedTo ? buildScope(scopeRows, enriched, scopedTo) : null;
  const pricing: PublicPricing | null = !share.showPrices
    ? null
    : scoped
      ? { lines: scoped.lines }
      : // A scoped link whose traveller is gone falls back to the trip, and
        // its party is the members loaded for the split.
        { partySize: Math.max(1, memberCount ?? scopeRows?.members.length ?? 0) };
  const visible = (
    scopedTo
      ? enriched.filter((i) => itemConcerns(i.attendeeIds, scopedTo))
      : enriched
  ).map((item) => toPublicItem(item, pricing));

  return {
    trip,
    items: visible,
    photos: photos.filter((p) => !p.itemId),
    share,
    scope: scoped?.scope ?? null,
  };
});

/**
 * How a link that shows money costs its items: the scoped traveller's share
 * of each (`lines`, from `buildScope`), or each item whole, sized by the
 * party the way the planner sizes it.
 */
type PublicPricing =
  | { lines: Map<string, { low: number; high: number }> }
  | { partySize: number };

/**
 * One item as a public link may carry it — see `PublicTripItem`.
 *
 * Field by field, so a column added to `trip_items` stays on the server until
 * somebody decides a link may show it. The member lists did their work in the
 * narrowing and the split; they never cross. A link without prices (`pricing`
 * null) loses the money and the notes here, not in the renderer:
 * `share.showPrices` only ever gated what was drawn, and View Source still
 * showed every figure.
 *
 * A whole item is costed exactly as the planner costs it, attendees over the
 * party, so a shared "trip total" is the planner's. The arithmetic travels as
 * numbers — the unit price, the unit and how many times it applies — and on a
 * scoped link not at all: that figure is a share, and the fare behind it is
 * everybody else's as well.
 */
function toPublicItem(
  item: TripItemWithStops,
  pricing: PublicPricing | null
): PublicTripItem {
  let cost: PublicTripItem["cost"] = null;
  let rate: PublicTripItem["rate"] = null;
  if (pricing && item.price !== null && !item.tentative) {
    if ("lines" in pricing) {
      cost = pricing.lines.get(item.id) ?? { low: 0, high: 0 };
    } else {
      const c = itemCost(item, pricing.partySize);
      cost = { low: c.low, high: c.high };
      if (item.priceUnit !== "total") {
        // A public page is in the trip's currency throughout.
        const low = (c.unitLow ?? 0) * c.rate;
        rate = {
          low,
          high: Math.max(low, (c.unitHigh ?? 0) * c.rate),
          unit: item.priceUnit,
          times: c.times,
        };
      }
    }
  }

  return {
    id: item.id,
    title: item.title,
    category: item.category,
    link: item.link,
    videoUrl: item.videoUrl,
    fromCode: item.fromCode,
    toCode: item.toCode,
    roundTrip: item.roundTrip,
    tentative: item.tentative,
    scheduledOn: item.scheduledOn,
    endsOn: item.endsOn,
    stops: item.stops,
    photos: item.photos,
    cost,
    rate,
    notes: pricing ? item.notes : null,
  };
}

/**
 * The rows a scoped link needs, fetched alongside everything else.
 *
 * Split from the arithmetic so the queries can join the page's one round of
 * IO instead of forming a second one behind it.
 */
type SplitMemberRow = {
  id: string;
  name: string;
  sharePercent: string | null;
  discountPercent: string | null;
};

type ScopeRows = {
  members: SplitMemberRow[];
  paidRows: { amount: string; currency: string | null; exchangeRate: string | null }[];
};

function toSplitMember(m: SplitMemberRow): SplitMember {
  return {
    id: m.id,
    name: m.name,
    sharePercent: m.sharePercent === null ? null : Number(m.sharePercent),
    discountPercent: m.discountPercent === null ? null : Number(m.discountPercent),
  };
}

/** What the split reads of a trip's travellers, in their order. */
async function loadSplitMembers(tripId: string): Promise<SplitMemberRow[]> {
  return db
    .select({
      id: tripMembers.id,
      name: tripMembers.name,
      sharePercent: tripMembers.sharePercent,
      discountPercent: tripMembers.discountPercent,
    })
    .from(tripMembers)
    .where(eq(tripMembers.tripId, tripId))
    .orderBy(asc(tripMembers.sortOrder), asc(tripMembers.createdAt));
}

type TripDiscounts = {
  byItem: Map<string, Record<string, number>>;
  /** Whether any traveller has a trip-wide discount. */
  anyMember: boolean;
};

/**
 * A trip's discounts, read alongside everything else. Most trips have none,
 * and saying so here is what lets a whole-trip total go on reading only the
 * travellers' count.
 */
async function loadTripDiscounts(tripId: string): Promise<TripDiscounts> {
  const [byItem, members] = await Promise.all([
    loadItemDiscounts(db, tripId),
    db
      .select({ id: tripMembers.id })
      .from(tripMembers)
      .where(and(eq(tripMembers.tripId, tripId), isNotNull(tripMembers.discountPercent))),
  ]);
  return { byItem, anyMember: members.length > 0 };
}

/**
 * The items with what the discounts take off each (`withSavings`).
 *
 * Only a trip that has a discount reads its travellers here — their shares
 * decide how much a discount is worth — and none of them leaves the server.
 */
async function discounted<T extends Omit<SplitItem, "discounts">>(
  tripId: string,
  items: T[],
  discounts: TripDiscounts | null,
  members?: SplitMemberRow[]
): Promise<(T & Pick<SplitItem, "discounts"> & { saved?: { low: number; high: number } })[]> {
  if (!discounts || (discounts.byItem.size === 0 && !discounts.anyMember)) return items;
  const rows = members ?? (await loadSplitMembers(tripId));
  return withSavings(
    items.map((i) => ({ ...i, discounts: discounts.byItem.get(i.id) ?? {} })),
    rows.map(toSplitMember)
  );
}

async function loadScopeRows(
  tripId: string,
  memberId: string
): Promise<ScopeRows> {
  const [members, paidRows] = await Promise.all([
    loadSplitMembers(tripId),
    db
      .select({
        amount: tripContributions.amount,
        currency: tripContributions.currency,
        exchangeRate: tripContributions.exchangeRate,
      })
      .from(tripContributions)
      .where(
        and(
          eq(tripContributions.tripId, tripId),
          eq(tripContributions.memberId, memberId)
        )
      ),
  ]);
  return { members, paidRows };
}

/**
 * One traveller's own view of the trip, worked out here rather than in the
 * browser.
 *
 * Splitting the cost needs every member — their count sets the party size and
 * their percentages set the shares — but only the named traveller's figures
 * are returned. Sending the full member list to the page and filtering there
 * would put the other travellers' names and balances in the payload of a link
 * created specifically to hide them.
 *
 * `lines` is what each item costs this traveller, for `toPublicItem` to put
 * on the item in place of the item's own price.
 */
function buildScope(
  rows: ScopeRows,
  items: TripItemWithStops[],
  memberId: string
): { scope: PublicTripScope; lines: Map<string, { low: number; high: number }> } | null {
  const { members, paidRows } = rows;

  const me = members.find((m) => m.id === memberId);
  // The traveller was removed from the trip after the link went out. The
  // column is ON DELETE SET NULL so this is nearly unreachable, but a link
  // that silently reports somebody else's bill would be far worse than one
  // that falls back to the trip.
  if (!me) return null;

  const shares = splitTrip(items, members.map(toSplitMember));

  const mine = shares.find((sh) => sh.memberId === memberId);
  if (!mine) return null;

  return {
    scope: {
      memberName: me.name,
      owedLow: mine.owedLow,
      owedHigh: mine.owedHigh,
      paid: paidRows.reduce((sum, r) => sum + paidAmount(r), 0),
    },
    lines: new Map(mine.lines.map((l) => [l.itemId, { low: l.low, high: l.high }])),
  };
}
