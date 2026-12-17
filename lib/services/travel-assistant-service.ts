import "server-only";

import { and, asc, eq, inArray, isNull, max, sql } from "drizzle-orm";
import type { z } from "zod";

import { db } from "@/db";
import {
  tripContributions,
  tripItemAttendees,
  tripItemDiscounts,
  tripItemPayers,
  tripItems,
  tripItemStops,
  tripMembers,
  tripPhotos,
  trips,
  tripShares,
  tripVisits,
} from "@/db/schema";
import { readUndo, signUndo } from "@/lib/travel/assistant/undo-token";
import { dayGroupLabel, moneyRange } from "@/lib/travel/format";
import { allowsPriceUnit, deriveTitle, itemFields, spansDays } from "@/lib/travel/item-fields";
import { nextTripColor } from "@/lib/travel/trip-colors";
import { formatDayRange } from "@/lib/utils/date";
import {
  createTripSchema,
  logVisitSchema,
  tripContributionSchema,
  tripItemSchema,
  tripPhotoSchema,
  updateTripItemSchema,
  updateTripSchema,
  type TripItemData,
} from "@/schemas/travel";
import type { TravelChangeSetData } from "@/schemas/travel-assistant";
import type {
  AppliedTravelChanges,
  TravelChangeLine,
  TravelDaySpan,
  TripPreview,
} from "@/types/travel-assistant";
import type { TripItemCategory, VisitPlace } from "@/types/travel";

import {
  getTripWithRelations,
  ensureCurrencyCanChange,
  itemRowValues,
  nextItemOrder,
  loadTripWithRelations,
  listUserTrips,
  setItemMembers,
  TRAVELLER_NOT_ON_TRIP,
  setItemOrder,
  tripRowValues,
  type Tx,
} from "./travel-service";
import { findVisitPlaces, placeVisit } from "./travel-map-service";

/**
 * The travel assistant's side of the database.
 *
 * Everything it writes goes through `runChanges`, once to preview a proposal
 * (inside a transaction that is then rolled back) and once to apply it. The
 * card the user approves is therefore what the database actually said, not a
 * guess at it — a bad date or someone else's trip fails at preview time.
 *
 * Only the caller's own trips are reachable: every read and write is scoped to
 * `userId`, exactly as the forms are.
 */

/** A refusal the model or the user should read — never a crash. */
export class TravelChangeError extends Error {}

type TripRow = typeof trips.$inferSelect;
type ItemRow = typeof tripItems.$inferSelect;
type MemberRow = typeof tripMembers.$inferSelect;
type PhotoRow = typeof tripPhotos.$inferSelect;
type ShareRow = typeof tripShares.$inferSelect;
type ContributionRow = typeof tripContributions.$inferSelect;
type VisitRow = typeof tripVisits.$inferSelect;
type MemberLinkRow = typeof tripItemPayers.$inferSelect;
type AttendeeRow = typeof tripItemAttendees.$inferSelect;
/** Optional wherever it is kept: a receipt signed before discounts existed has none. */
type DiscountRow = typeof tripItemDiscounts.$inferSelect;

type ItemSnapshot = {
  item: ItemRow;
  stops: (typeof tripItemStops.$inferSelect)[];
  attendees: AttendeeRow[];
  payers: MemberLinkRow[];
  discounts?: DiscountRow[];
  photos: (typeof tripPhotos.$inferSelect)[];
};

type TripSnapshot = {
  trip: TripRow;
  members: (typeof tripMembers.$inferSelect)[];
  items: ItemRow[];
  stops: (typeof tripItemStops.$inferSelect)[];
  attendees: AttendeeRow[];
  payers: MemberLinkRow[];
  discounts?: DiscountRow[];
  photos: (typeof tripPhotos.$inferSelect)[];
  shares: (typeof tripShares.$inferSelect)[];
  contributions: (typeof tripContributions.$inferSelect)[];
};

/**
 * The inverse of one applied change, run newest first by `undoTravelChanges`.
 *
 * A restore carries what the Apply left the row as (`appliedAt`, or the
 * `applied` fields where the table has no `updatedAt`), and is refused once
 * the row has moved on: the receipt lives a day, and replaying it silently
 * overwrote every edit made since.
 */
type UndoOp =
  | { kind: "delete_trip"; tripId: string }
  | { kind: "restore_trip"; trip: TripRow; appliedAt?: string }
  | { kind: "reinsert_trip"; snapshot: TripSnapshot }
  | { kind: "delete_item"; tripId: string; itemId: string }
  | {
      kind: "restore_item";
      item: ItemRow;
      payers: MemberLinkRow[];
      attendees: AttendeeRow[];
      appliedAt?: string;
    }
  | { kind: "reinsert_item"; snapshot: ItemSnapshot }
  | { kind: "restore_order"; tripId: string; places: { id: string; sortOrder: number }[] }
  | { kind: "delete_member"; tripId: string; memberId: string }
  | { kind: "restore_member"; member: MemberRow; applied?: MemberFields }
  | {
      kind: "reinsert_member";
      member: MemberRow;
      attendees: AttendeeRow[];
      payers: MemberLinkRow[];
      discounts?: DiscountRow[];
      contributions: ContributionRow[];
      /** Links scoped to them, as they were before removing them revoked them. */
      shares: Pick<ShareRow, "id" | "revokedAt">[];
    }
  | { kind: "delete_photo"; tripId: string; photoId: string }
  | { kind: "reinsert_photo"; photo: PhotoRow }
  | { kind: "delete_payment"; tripId: string; paymentId: string }
  | { kind: "restore_payment"; payment: ContributionRow; applied?: PaymentFields }
  | { kind: "reinsert_payment"; payment: ContributionRow }
  | { kind: "delete_visit"; visitId: string }
  | { kind: "reinsert_visit"; visit: VisitRow };

type MemberFields = Pick<MemberRow, "name" | "email" | "sharePercent">;
type PaymentFields = Pick<ContributionRow, "amount" | "note" | "paidOn">;

type RunResult = { lines: TravelChangeLine[]; undo: UndoOp[] };

const CATEGORY_LABEL: Record<TripItemCategory, string> = {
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

// ---------- reads for the model ----------

export type AssistantTripSummary = Pick<
  TripRow,
  "id" | "title" | "destination" | "startDate" | "endDate" | "currency"
>;

export async function listAssistantTrips(userId: string): Promise<AssistantTripSummary[]> {
  const rows = await listUserTrips(userId);
  return rows.map(({ id, title, destination, startDate, endDate, currency }) => ({
    id,
    title,
    destination,
    startDate,
    endDate,
    currency,
  }));
}

export type AssistantVisit = Pick<VisitRow, "id" | "place" | "startedOn" | "endedOn" | "note">;

/** The places the user logged as already visited, outside any trip. */
export async function listAssistantVisits(userId: string): Promise<AssistantVisit[]> {
  return db
    .select({
      id: tripVisits.id,
      place: tripVisits.place,
      startedOn: tripVisits.startedOn,
      endedOn: tripVisits.endedOn,
      note: tripVisits.note,
    })
    .from(tripVisits)
    .where(eq(tripVisits.userId, userId))
    .orderBy(sql`${tripVisits.startedOn} asc nulls last`, asc(tripVisits.createdAt));
}

/** One trip as the model reads it: what it needs to edit, and no more. */
export async function getAssistantTrip(userId: string, tripId: string): Promise<object | null> {
  const trip = await getTripWithRelations(tripId, userId);
  if (!trip) return null;
  return {
    id: trip.id,
    title: trip.title,
    destination: trip.destination,
    description: trip.description,
    startDate: trip.startDate,
    endDate: trip.endDate,
    currency: trip.currency,
    coverPhotoUrl: trip.coverPhotoUrl,
    members: trip.members.map((m) => ({
      id: m.id,
      name: m.name,
      email: m.email,
      sharePercent: m.sharePercent,
    })),
    photos: trip.photos.map((p) => ({ id: p.id, url: p.url, caption: p.caption, itemId: p.itemId })),
    payments: trip.contributions.map((c) => ({
      id: c.id,
      memberId: c.memberId,
      amount: c.amount,
      ...(c.currency ? { currency: c.currency, exchangeRate: c.exchangeRate } : {}),
      paidOn: c.paidOn,
      note: c.note,
    })),
    items: trip.items.map((i) => ({
      id: i.id,
      title: i.title,
      category: i.category,
      scheduledOn: i.scheduledOn,
      endsOn: i.endsOn,
      fromCode: i.fromCode,
      toCode: i.toCode,
      roundTrip: i.roundTrip,
      ...(i.tentative ? { tentative: true } : {}),
      price: i.price,
      priceMax: i.priceMax,
      priceUnit: i.priceUnit,
      ...(i.currency ? { currency: i.currency, exchangeRate: i.exchangeRate } : {}),
      link: i.link,
      notes: i.notes,
      attendeeIds: i.attendeeIds,
      payerIds: i.payerIds,
      ports: i.stops.map((s) => ({ day: s.dayNumber, on: s.stopOn, place: s.place })),
    })),
  };
}

// ---------- preview / apply / undo ----------

export type TravelChangePreview = { lines: TravelChangeLine[]; previews: TripPreview[] };

/** Thrown to roll a preview back while carrying its result out. */
class PreviewRollback extends Error {
  constructor(readonly result: TravelChangePreview) {
    super("preview");
  }
}

/**
 * What a proposal would do, without doing it: the card's lines, and each
 * touched trip as it would look — read inside the same transaction, before
 * it is rolled back, so the page draws what the database actually said.
 * Ids minted in here never exist; they only key the preview.
 */
export async function previewTravelChanges(
  userId: string,
  set: TravelChangeSetData,
  /** The reader's today as YYYY-MM-DD (`getRequestTodayIso`). */
  today: string
): Promise<TravelChangePreview> {
  try {
    await db.transaction(async (tx) => {
      const existing = [...new Set(set.changes.flatMap((c) => ("tripId" in c && c.tripId ? [c.tripId] : [])))];
      const before = new Map<string, NonNullable<Awaited<ReturnType<typeof loadTripWithRelations>>>>();
      for (const id of existing) {
        const trip = await loadTripWithRelations(tx, id, userId);
        if (trip) before.set(id, trip);
      }

      const { lines } = await runChanges(tx, userId, set, today);

      const created = lines.filter((l) => l.subject === "trip" && l.action === "add").map((l) => l.entityId!);
      const previews: TripPreview[] = [];
      for (const tripId of [...existing, ...created]) {
        const after = await loadTripWithRelations(tx, tripId, userId);
        previews.push(previewOf(tripId, before.get(tripId) ?? null, after, lines));
      }
      throw new PreviewRollback({ lines, previews });
    });
  } catch (err) {
    if (err instanceof PreviewRollback) return err.result;
    throw err;
  }
  throw new Error("unreachable");
}

function previewOf(
  tripId: string,
  before: TripPreview["before"],
  after: TripPreview["trip"],
  lines: TravelChangeLine[]
): TripPreview {
  const own = lines.filter((l) => l.tripId === tripId || l.entityId === tripId);
  const marks: TripPreview["marks"] = {};
  const fields: TripPreview["fields"] = {};
  for (const line of own) {
    if (!line.entityId) continue;
    marks[line.entityId] = line.action;
    if (line.fields) fields[line.entityId] = line.fields;
  }
  // After the rows' own marks: a row both edited and moved is a change that
  // also moved, and one only moved is marked for that alone.
  for (const line of own) {
    for (const row of line.order ?? []) {
      if (!row.moved || marks[row.id] === "add" || marks[row.id] === "remove") continue;
      marks[row.id] = "change";
      fields[row.id] = [...(fields[row.id] ?? []), "order"];
    }
  }
  const gone = (id: string): boolean => marks[id] === "remove";
  const changed = (id: string): boolean => marks[id] === "change";
  return {
    tripId,
    trip: after,
    isNew: before === null && after !== null,
    marks,
    fields,
    itemsBefore: Object.fromEntries((before?.items ?? []).filter((i) => changed(i.id)).map((i) => [i.id, i])),
    removed: {
      items: (before?.items ?? []).filter((i) => gone(i.id)),
      members: (before?.members ?? []).filter((m) => gone(m.id)),
      photos: [...(before?.photos ?? []), ...(before?.items ?? []).flatMap((i) => i.photos)].filter((p) => gone(p.id)),
      payments: (before?.contributions ?? []).filter((c) => gone(c.id)),
    },
    before,
  };
}

export async function applyTravelChanges(
  userId: string,
  set: TravelChangeSetData,
  /** The reader's today as YYYY-MM-DD (`getRequestTodayIso`). */
  today: string
): Promise<AppliedTravelChanges> {
  const { lines, undo } = await db.transaction((tx) => runChanges(tx, userId, set, today));
  return { lines, undoToken: signUndo(userId, undo.reverse()) };
}

/** Puts back what one Apply did. All or nothing, like the Apply was. */
export async function undoTravelChanges(userId: string, token: string): Promise<void> {
  const ops = readUndo<UndoOp[]>(token, userId);
  if (!ops) throw new TravelChangeError("This change can no longer be undone");
  await db.transaction(async (tx) => {
    for (const op of ops) await runUndo(tx, userId, op);
  });
}

// ---------- the one write path ----------

async function runChanges(
  tx: Tx,
  userId: string,
  set: TravelChangeSetData,
  today: string
): Promise<RunResult> {
  const lines: TravelChangeLine[] = [];
  const undo: UndoOp[] = [];
  const refs = new Map<string, string>();
  const usedColors = (await tx.select({ color: trips.color }).from(trips).where(eq(trips.userId, userId))).map(
    (r) => r.color
  );

  for (const [index, change] of set.changes.entries()) {
    const where = `Change ${index + 1} (${change.op})`;
    switch (change.op) {
      case "create_trip": {
        const color = nextTripColor(usedColors);
        usedColors.push(color);
        const data = valid(createTripSchema, { ...change.trip, color }, where);
        const [trip] = await tx.insert(trips).values({ userId, ...tripRowValues(data) }).returning();
        refs.set(change.ref, trip.id);
        undo.push({ kind: "delete_trip", tripId: trip.id });
        lines.push({
          action: "add",
          subject: "trip",
          tripTitle: trip.title,
          title: trip.title,
          detail: tripDetail(trip),
          tripId: trip.id,
          entityId: trip.id,
          after: tripSpan(trip),
        });
        break;
      }

      case "update_trip": {
        const current = await ownedTrip(tx, userId, change.tripId, where);
        const data = valid(updateTripSchema, { ...tripInput(current), ...change.changes, id: current.id }, where);
        await ensureCurrencyCanChange(tx, current.id, data.currency);
        const [trip] = await tx
          .update(trips)
          .set({ ...tripRowValues(data), updatedAt: new Date() })
          .where(and(eq(trips.id, current.id), eq(trips.userId, userId)))
          .returning();
        undo.push({ kind: "restore_trip", trip: current, appliedAt: trip.updatedAt.toISOString() });
        lines.push({
          action: "change",
          subject: "trip",
          tripTitle: trip.title,
          title: trip.title,
          detail: tripDiff(current, trip),
          tripId: trip.id,
          entityId: trip.id,
          fields: changedFields(current, trip),
          before: tripSpan(current),
          after: tripSpan(trip),
          imageUrl: trip.coverPhotoUrl !== current.coverPhotoUrl ? (trip.coverPhotoUrl ?? undefined) : undefined,
        });
        break;
      }

      case "delete_trip": {
        const snapshot = await snapshotTrip(tx, userId, change.tripId, where);
        await tx.delete(trips).where(and(eq(trips.id, change.tripId), eq(trips.userId, userId)));
        undo.push({ kind: "reinsert_trip", snapshot });
        lines.push({
          action: "remove",
          subject: "trip",
          tripTitle: snapshot.trip.title,
          title: snapshot.trip.title,
          detail: `${tripDetail(snapshot.trip)} · ${count(snapshot.items.length, "item")}`,
          entityId: snapshot.trip.id,
          before: tripSpan(snapshot.trip),
        });
        break;
      }

      case "add_item": {
        const tripId = change.tripId ?? refs.get(change.tripRef ?? "");
        if (!tripId) throw new TravelChangeError(`${where}: no trip to add it to`);
        const trip = await ownedTrip(tx, userId, tripId, where);
        const item0 = await withNamedTravellers(tx, tripId, change.item, where);
        const data = itemData(valid(tripItemSchema, item0, where), where, true);
        const [item] = await tx
          .insert(tripItems)
          .values({ tripId, ...itemRowValues(data), sortOrder: nextItemOrder(tripId) })
          .returning();
        await memberLists(tx, tripId, item.id, data, where);
        undo.push({ kind: "delete_item", tripId, itemId: item.id });
        lines.push({
          action: "add",
          subject: "item",
          tripTitle: trip.title,
          tripSpan: tripSpan(trip),
          title: item.title,
          category: item.category,
          detail: itemDetail(item, trip.currency),
          tripId,
          entityId: item.id,
          after: itemSpan(item),
        });
        break;
      }

      case "update_item": {
        const trip = await ownedTrip(tx, userId, change.tripId, where);
        const current = await tripItem(tx, trip.id, change.itemId, where);
        const [payers, attendees] = await itemLinks(tx, current.id);
        const merged = valid(
          updateTripItemSchema,
          {
            ...itemInput(current),
            payerIds: payers.map((p) => p.memberId),
            attendeeIds: attendees.map((a) => a.memberId),
            ...(await withNamedTravellers(tx, trip.id, change.changes, where)),
            id: current.id,
          },
          where
        );
        const touchedUnit = "priceUnit" in change.changes || "category" in change.changes;
        const data = itemData(merged, where, touchedUnit);
        const [item] = await tx
          .update(tripItems)
          .set({ ...itemRowValues(data), updatedAt: new Date() })
          .where(and(eq(tripItems.id, current.id), eq(tripItems.tripId, trip.id)))
          .returning();
        try {
          await setItemMembers(tripItemPayers, tx, trip.id, item.id, data.payerIds ?? []);
          await setItemMembers(tripItemAttendees, tx, trip.id, item.id, data.attendeeIds ?? []);
        } catch (err) {
          throw notOnTrip(err, where);
        }
        undo.push({
          kind: "restore_item",
          item: current,
          payers,
          attendees,
          appliedAt: item.updatedAt.toISOString(),
        });
        lines.push({
          action: "change",
          subject: "item",
          tripTitle: trip.title,
          tripSpan: tripSpan(trip),
          title: item.title,
          category: item.category,
          detail: itemDiff(current, item, trip.currency),
          tripId: trip.id,
          entityId: item.id,
          fields: changedFields(current, item),
          before: itemSpan(current),
          after: itemSpan(item),
        });
        break;
      }

      case "delete_item": {
        const trip = await ownedTrip(tx, userId, change.tripId, where);
        const snapshot = await snapshotItem(tx, trip.id, change.itemId, where);
        await tx
          .delete(tripItems)
          .where(and(eq(tripItems.id, change.itemId), eq(tripItems.tripId, trip.id)));
        undo.push({ kind: "reinsert_item", snapshot });
        lines.push({
          action: "remove",
          subject: "item",
          tripTitle: trip.title,
          tripSpan: tripSpan(trip),
          title: snapshot.item.title,
          category: snapshot.item.category,
          detail: itemDetail(snapshot.item, trip.currency),
          tripId: trip.id,
          entityId: snapshot.item.id,
          before: itemSpan(snapshot.item),
        });
        break;
      }

      case "reorder_day": {
        const trip = await ownedTrip(tx, userId, change.tripId, where);
        const named = await tx
          .select({ id: tripItems.id, scheduledOn: tripItems.scheduledOn })
          .from(tripItems)
          .where(and(eq(tripItems.tripId, trip.id), inArray(tripItems.id, change.itemIds)));
        if (named.length !== change.itemIds.length) {
          throw new TravelChangeError(`${where}: an item is not on this trip`);
        }
        const dayOf = named[0].scheduledOn;
        if (named.some((i) => i.scheduledOn !== dayOf)) {
          throw new TravelChangeError(`${where}: the items are on different days; reorder one day at a time`);
        }
        // The whole day as it reads now. The model may name only the rows it
        // is moving: those are re-dealt into the places they held between them.
        const day = await tx
          .select()
          .from(tripItems)
          .where(
            and(
              eq(tripItems.tripId, trip.id),
              dayOf === null ? isNull(tripItems.scheduledOn) : eq(tripItems.scheduledOn, dayOf)
            )
          )
          .orderBy(asc(tripItems.sortOrder), asc(tripItems.createdAt));
        const listed = new Set(change.itemIds);
        let slot = 0;
        const byId = new Map(day.map((i) => [i.id, i]));
        const next = day.map((i) => (listed.has(i.id) ? byId.get(change.itemIds[slot++])! : i));
        if (next.every((item, i) => item.id === day[i].id)) {
          throw new TravelChangeError(`${where}: the day is already in that order`);
        }
        await setItemOrder(tx, trip.id, next.map((i) => i.id));
        undo.push({
          kind: "restore_order",
          tripId: trip.id,
          places: day.map((i) => ({ id: i.id, sortOrder: i.sortOrder })),
        });
        lines.push({
          action: "change",
          subject: "order",
          tripTitle: trip.title,
          title: dayOf ? dayGroupLabel(dayOf, null) : "Unscheduled",
          detail: "New order",
          tripId: trip.id,
          order: next.map((item, i) => ({
            id: item.id,
            title: item.title,
            category: item.category,
            moved: item.id !== day[i].id,
          })),
        });
        break;
      }

      case "add_member": {
        const tripId = change.tripId ?? refs.get(change.tripRef ?? "");
        if (!tripId) throw new TravelChangeError(`${where}: no trip to add them to`);
        const trip = await ownedTrip(tx, userId, tripId, where);
        await checkShares(tx, tripId, change.member.sharePercent ?? null, null, where);
        const [{ last }] = await tx
          .select({ last: max(tripMembers.sortOrder) })
          .from(tripMembers)
          .where(eq(tripMembers.tripId, tripId));
        const [member] = await tx
          .insert(tripMembers)
          .values({
            tripId,
            name: change.member.name,
            email: change.member.email ?? null,
            sharePercent: shareValue(change.member.sharePercent),
            sortOrder: (last ?? -1) + 1,
          })
          .returning();
        undo.push({ kind: "delete_member", tripId, memberId: member.id });
        lines.push({
          action: "add",
          subject: "member",
          tripTitle: trip.title,
          tripSpan: tripSpan(trip),
          title: member.name,
          detail: memberDetail(member) || "Joins the trip",
          tripId,
          entityId: member.id,
        });
        break;
      }

      case "update_member": {
        const trip = await ownedTrip(tx, userId, change.tripId, where);
        const current = await tripMember(tx, trip.id, change.memberId, where);
        const next = { ...current, ...change.changes };
        if ("sharePercent" in change.changes) {
          await checkShares(tx, trip.id, change.changes.sharePercent ?? null, current.id, where);
        }
        const [member] = await tx
          .update(tripMembers)
          .set({
            name: next.name,
            email: next.email ?? null,
            sharePercent:
              "sharePercent" in change.changes ? shareValue(change.changes.sharePercent) : current.sharePercent,
          })
          .where(and(eq(tripMembers.id, current.id), eq(tripMembers.tripId, trip.id)))
          .returning();
        undo.push({
          kind: "restore_member",
          member: current,
          applied: { name: member.name, email: member.email, sharePercent: member.sharePercent },
        });
        lines.push({
          action: "change",
          subject: "member",
          tripTitle: trip.title,
          tripSpan: tripSpan(trip),
          title: member.name,
          detail:
            current.name !== member.name
              ? `Was "${current.name}"`
              : memberDetail(member) || "Details",
          tripId: trip.id,
          entityId: member.id,
        });
        break;
      }

      case "remove_member": {
        const trip = await ownedTrip(tx, userId, change.tripId, where);
        const member = await tripMember(tx, trip.id, change.memberId, where);
        const [attendees, payers, contributions, shares, discounts] = await Promise.all([
          tx.select().from(tripItemAttendees).where(eq(tripItemAttendees.memberId, member.id)),
          tx.select().from(tripItemPayers).where(eq(tripItemPayers.memberId, member.id)),
          tx.select().from(tripContributions).where(eq(tripContributions.memberId, member.id)),
          tx
            .select({ id: tripShares.id, revokedAt: tripShares.revokedAt })
            .from(tripShares)
            .where(eq(tripShares.memberId, member.id)),
          tx.select().from(tripItemDiscounts).where(eq(tripItemDiscounts.memberId, member.id)),
        ]);
        // As setTripMembers does: the FK nulls a link's member, and a null
        // scope is the WHOLE trip. A link made to show one person their bill
        // must not start publishing everyone's.
        await tx
          .update(tripShares)
          .set({ revokedAt: new Date() })
          .where(and(eq(tripShares.memberId, member.id), isNull(tripShares.revokedAt)));
        await tx.delete(tripMembers).where(and(eq(tripMembers.id, member.id), eq(tripMembers.tripId, trip.id)));
        undo.push({ kind: "reinsert_member", member, attendees, payers, discounts, contributions, shares });
        lines.push({
          action: "remove",
          subject: "member",
          tripTitle: trip.title,
          tripSpan: tripSpan(trip),
          title: member.name,
          detail: contributions.length
            ? `Leaves the trip, with ${count(contributions.length, "payment")} they made`
            : "Leaves the trip",
          tripId: trip.id,
          entityId: member.id,
        });
        break;
      }

      case "add_photo": {
        const tripId = change.tripId ?? refs.get(change.tripRef ?? "");
        if (!tripId) throw new TravelChangeError(`${where}: no trip to add it to`);
        const trip = await ownedTrip(tx, userId, tripId, where);
        const item = change.photo.itemId ? await tripItem(tx, tripId, change.photo.itemId, where) : null;
        const data = valid(
          tripPhotoSchema,
          { ...change.photo, source: change.photo.storagePath ? "upload" : "url" },
          where
        );
        const [{ last }] = await tx
          .select({ last: max(tripPhotos.sortOrder) })
          .from(tripPhotos)
          .where(eq(tripPhotos.tripId, tripId));
        const [photo] = await tx
          .insert(tripPhotos)
          .values({
            tripId,
            itemId: item?.id ?? null,
            url: data.url,
            storagePath: data.storagePath ?? null,
            source: data.source,
            caption: data.caption ?? null,
            sortOrder: (last ?? -1) + 1,
          })
          .returning();
        undo.push({ kind: "delete_photo", tripId, photoId: photo.id });
        lines.push({
          action: "add",
          subject: "photo",
          tripTitle: trip.title,
          tripSpan: tripSpan(trip),
          title: photo.caption || (item ? `Photo of ${item.title}` : "Photo"),
          detail: item ? `On ${item.title}` : "On the banner",
          imageUrl: photo.url,
          tripId,
          entityId: photo.id,
        });
        break;
      }

      case "add_payment": {
        const tripId = change.tripId ?? refs.get(change.tripRef ?? "");
        if (!tripId) throw new TravelChangeError(`${where}: no trip to log it on`);
        const trip = await ownedTrip(tx, userId, tripId, where);
        const memberId = change.payment.memberId
          ? (await tripMember(tx, tripId, change.payment.memberId, where)).id
          : idByName(await tripMemberNames(tx, tripId), change.payment.memberName ?? "", where);
        const data = valid(tripContributionSchema, { ...change.payment, memberId }, where);
        const [payment] = await tx
          .insert(tripContributions)
          .values({
            tripId,
            memberId,
            amount: data.amount,
            note: data.note ?? null,
            paidOn: data.paidOn ?? today,
          })
          .returning();
        undo.push({ kind: "delete_payment", tripId, paymentId: payment.id });
        lines.push({
          action: "add",
          subject: "payment",
          tripTitle: trip.title,
          tripSpan: tripSpan(trip),
          title: await paymentTitle(tx, payment, trip.currency),
          detail: paymentDetail(payment),
          tripId,
          entityId: payment.id,
        });
        break;
      }

      case "update_payment": {
        const trip = await ownedTrip(tx, userId, change.tripId, where);
        const current = await tripPayment(tx, trip.id, change.paymentId, where);
        const data = valid(
          tripContributionSchema,
          {
            memberId: current.memberId,
            amount: current.amount,
            note: current.note,
            paidOn: current.paidOn,
            ...change.changes,
          },
          where
        );
        const [payment] = await tx
          .update(tripContributions)
          .set({ amount: data.amount, note: data.note ?? null, paidOn: data.paidOn ?? current.paidOn })
          .where(and(eq(tripContributions.id, current.id), eq(tripContributions.tripId, trip.id)))
          .returning();
        undo.push({
          kind: "restore_payment",
          payment: current,
          applied: { amount: payment.amount, note: payment.note, paidOn: payment.paidOn },
        });
        lines.push({
          action: "change",
          subject: "payment",
          tripTitle: trip.title,
          tripSpan: tripSpan(trip),
          title: await paymentTitle(tx, payment, trip.currency),
          detail:
            current.amount !== payment.amount
              ? `Was ${moneyRange(Number(current.amount), Number(current.amount), current.currency || trip.currency)}`
              : paymentDetail(payment),
          tripId: trip.id,
          entityId: payment.id,
          fields: changedFields(current, payment),
        });
        break;
      }

      case "remove_payment": {
        const trip = await ownedTrip(tx, userId, change.tripId, where);
        const payment = await tripPayment(tx, trip.id, change.paymentId, where);
        const title = await paymentTitle(tx, payment, trip.currency);
        await tx.delete(tripContributions).where(eq(tripContributions.id, payment.id));
        undo.push({ kind: "reinsert_payment", payment });
        lines.push({
          action: "remove",
          subject: "payment",
          tripTitle: trip.title,
          tripSpan: tripSpan(trip),
          title,
          detail: paymentDetail(payment),
          tripId: trip.id,
          entityId: payment.id,
        });
        break;
      }

      case "remove_photo": {
        const trip = await ownedTrip(tx, userId, change.tripId, where);
        const [photo] = await tx
          .select()
          .from(tripPhotos)
          .where(and(eq(tripPhotos.id, change.photoId), eq(tripPhotos.tripId, trip.id)));
        if (!photo) throw new TravelChangeError(`${where}: photo not found on this trip`);
        // The row only: the uploaded file stays, so Undo has something to
        // point back at.
        await tx.delete(tripPhotos).where(eq(tripPhotos.id, photo.id));
        undo.push({ kind: "reinsert_photo", photo });
        lines.push({
          action: "remove",
          subject: "photo",
          tripTitle: trip.title,
          tripSpan: tripSpan(trip),
          title: photo.caption || "Photo",
          detail: "From the trip",
          imageUrl: photo.url,
          tripId: trip.id,
          entityId: photo.id,
        });
        break;
      }

      case "log_visit": {
        const data = valid(logVisitSchema, change.visit, where);
        // A day ahead of UTC's today is still today somewhere; past that it has not happened.
        const latest = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
        if ((data.startedOn && data.startedOn > latest) || (data.endedOn && data.endedOn > latest)) {
          throw new TravelChangeError(`${where}: that is still ahead. Plan it as a trip (create_trip) instead`);
        }
        const places = await findVisitPlaces(data.place);
        if (places.length === 0) {
          throw new TravelChangeError(
            `${where}: the map knows no place called "${data.place}". Name a city or region with its country, or a larger place nearby`
          );
        }
        const [visit] = await tx.insert(tripVisits).values({ userId, ...data }).returning();
        undo.push({ kind: "delete_visit", visitId: visit.id });
        lines.push({
          action: "add",
          subject: "visit",
          tripTitle: VISIT_GROUP,
          title: visit.place,
          detail: visitDetail(visit, places),
          entityId: visit.id,
          places: await placeVisit(visit.place),
        });
        break;
      }

      case "remove_visit": {
        const [visit] = await tx
          .select()
          .from(tripVisits)
          .where(and(eq(tripVisits.id, change.visitId), eq(tripVisits.userId, userId)));
        if (!visit) throw new TravelChangeError(`${where}: no logged visit has that id`);
        await tx.delete(tripVisits).where(eq(tripVisits.id, visit.id));
        undo.push({ kind: "reinsert_visit", visit });
        lines.push({
          action: "remove",
          subject: "visit",
          tripTitle: VISIT_GROUP,
          title: visit.place,
          detail: visitDetail(visit, []),
          entityId: visit.id,
          places: await placeVisit(visit.place),
        });
        break;
      }
    }
  }
  return { lines, undo };
}

async function runUndo(tx: Tx, userId: string, op: UndoOp): Promise<void> {
  switch (op.kind) {
    case "delete_trip":
      await tx.delete(trips).where(and(eq(trips.id, op.tripId), eq(trips.userId, userId)));
      return;

    case "restore_trip": {
      const before = revive(op.trip);
      if (!op.appliedAt) throw changedSince(`"${op.trip.title}"`);
      // Rows in another currency added since carry rates into the currency
      // the trip has now; it cannot go back under them.
      await ensureCurrencyCanChange(tx, before.id, before.currency);
      const [row] = await tx
        .update(trips)
        .set({
          title: before.title,
          destination: before.destination,
          description: before.description,
          startDate: before.startDate,
          endDate: before.endDate,
          coverPhotoUrl: before.coverPhotoUrl,
          currency: before.currency,
          color: before.color,
          updatedAt: before.updatedAt,
        })
        .where(
          and(
            eq(trips.id, before.id),
            eq(trips.userId, userId),
            eq(trips.updatedAt, new Date(op.appliedAt))
          )
        )
        .returning({ id: trips.id });
      if (!row) {
        const [still] = await tx
          .select({ id: trips.id })
          .from(trips)
          .where(and(eq(trips.id, before.id), eq(trips.userId, userId)));
        throw still ? changedSince(`"${op.trip.title}"`) : new TravelChangeError(`"${op.trip.title}" no longer exists`);
      }
      return;
    }

    case "reinsert_trip": {
      const s = op.snapshot;
      if (s.trip.userId !== userId) throw new TravelChangeError("This change can no longer be undone");
      // Parents before children: members before anything that names one,
      // items before their stops, links and photos.
      await tx.insert(trips).values(revive(s.trip));
      await insertAll(tx, tripMembers, s.members);
      await insertAll(tx, tripItems, s.items);
      await insertAll(tx, tripItemStops, s.stops);
      await insertAll(tx, tripItemAttendees, s.attendees);
      await insertAll(tx, tripItemPayers, s.payers);
      await insertAll(tx, tripItemDiscounts, s.discounts ?? []);
      await insertAll(tx, tripPhotos, s.photos);
      await insertAll(tx, tripShares, s.shares);
      await insertAll(tx, tripContributions, s.contributions);
      return;
    }

    case "delete_item": {
      // Gone with its trip already is as undone as it gets.
      const [trip] = await tx
        .select({ id: trips.id })
        .from(trips)
        .where(and(eq(trips.id, op.tripId), eq(trips.userId, userId)));
      if (!trip) return;
      await tx.delete(tripItems).where(and(eq(tripItems.id, op.itemId), eq(tripItems.tripId, trip.id)));
      return;
    }

    case "restore_item": {
      await ownedTrip(tx, userId, op.item.tripId, "Undo");
      if (!op.appliedAt) throw changedSince(`"${op.item.title}"`);
      const before = revive(op.item);
      const { id, tripId } = before;
      const [row] = await tx
        .update(tripItems)
        .set({
          title: before.title,
          category: before.category,
          link: before.link,
          videoUrl: before.videoUrl,
          fromCode: before.fromCode,
          toCode: before.toCode,
          roundTrip: before.roundTrip,
          tentative: before.tentative,
          price: before.price,
          priceMax: before.priceMax,
          priceUnit: before.priceUnit,
          currency: before.currency,
          exchangeRate: before.exchangeRate,
          scheduledOn: before.scheduledOn,
          endsOn: before.endsOn,
          notes: before.notes,
          sortOrder: before.sortOrder,
          updatedAt: before.updatedAt,
        })
        .where(
          and(
            eq(tripItems.id, id),
            eq(tripItems.tripId, tripId),
            eq(tripItems.updatedAt, new Date(op.appliedAt))
          )
        )
        .returning({ id: tripItems.id });
      if (!row) {
        const [still] = await tx
          .select({ id: tripItems.id })
          .from(tripItems)
          .where(and(eq(tripItems.id, id), eq(tripItems.tripId, tripId)));
        throw still ? changedSince(`"${op.item.title}"`) : new TravelChangeError(`"${op.item.title}" no longer exists`);
      }
      await tx.delete(tripItemPayers).where(eq(tripItemPayers.itemId, id));
      await tx.delete(tripItemAttendees).where(eq(tripItemAttendees.itemId, id));
      await insertAll(tx, tripItemPayers, op.payers);
      await insertAll(tx, tripItemAttendees, op.attendees);
      return;
    }

    case "restore_order": {
      // Gone with its trip already is as undone as it gets; an item deleted
      // since simply matches nothing.
      const [trip] = await tx
        .select({ id: trips.id })
        .from(trips)
        .where(and(eq(trips.id, op.tripId), eq(trips.userId, userId)));
      if (!trip || op.places.length === 0) return;
      const places = sql.join(
        op.places.map((p) => sql`when ${tripItems.id} = ${p.id} then ${p.sortOrder}::real`),
        sql` `
      );
      await tx
        .update(tripItems)
        .set({ sortOrder: sql`case ${places} else ${tripItems.sortOrder} end` })
        .where(and(eq(tripItems.tripId, trip.id), inArray(tripItems.id, op.places.map((p) => p.id))));
      return;
    }

    case "reinsert_item": {
      const s = op.snapshot;
      await ownedTrip(tx, userId, s.item.tripId, "Undo");
      await tx.insert(tripItems).values(revive(s.item));
      await insertAll(tx, tripItemStops, s.stops);
      await insertAll(tx, tripItemAttendees, s.attendees);
      await insertAll(tx, tripItemPayers, s.payers);
      await insertAll(tx, tripItemDiscounts, s.discounts ?? []);
      await insertAll(tx, tripPhotos, s.photos);
      return;
    }

    case "delete_member": {
      const [trip] = await tx
        .select({ id: trips.id })
        .from(trips)
        .where(and(eq(trips.id, op.tripId), eq(trips.userId, userId)));
      if (!trip) return;
      await tx.delete(tripMembers).where(and(eq(tripMembers.id, op.memberId), eq(tripMembers.tripId, trip.id)));
      return;
    }

    case "restore_member": {
      await ownedTrip(tx, userId, op.member.tripId, "Undo");
      const [now] = await tx
        .select({ name: tripMembers.name, email: tripMembers.email, sharePercent: tripMembers.sharePercent })
        .from(tripMembers)
        .where(and(eq(tripMembers.id, op.member.id), eq(tripMembers.tripId, op.member.tripId)));
      if (!now) throw new TravelChangeError(`"${op.member.name}" is no longer on the trip`);
      if (!op.applied || !sameFields(now, op.applied)) throw changedSince(`"${op.member.name}"`);
      const [row] = await tx
        .update(tripMembers)
        .set({ name: op.member.name, email: op.member.email, sharePercent: op.member.sharePercent })
        .where(and(eq(tripMembers.id, op.member.id), eq(tripMembers.tripId, op.member.tripId)))
        .returning({ id: tripMembers.id });
      if (!row) throw new TravelChangeError(`"${op.member.name}" is no longer on the trip`);
      return;
    }

    case "reinsert_member": {
      await ownedTrip(tx, userId, op.member.tripId, "Undo");
      await tx.insert(tripMembers).values(revive(op.member));
      await insertAll(tx, tripItemAttendees, op.attendees);
      await insertAll(tx, tripItemPayers, op.payers);
      await insertAll(tx, tripItemDiscounts, op.discounts ?? []);
      await insertAll(tx, tripContributions, op.contributions);
      for (const share of op.shares) {
        await tx
          .update(tripShares)
          .set({ memberId: op.member.id, revokedAt: share.revokedAt ? new Date(share.revokedAt) : null })
          .where(and(eq(tripShares.id, share.id), eq(tripShares.tripId, op.member.tripId)));
      }
      return;
    }

    case "delete_photo": {
      const [trip] = await tx
        .select({ id: trips.id })
        .from(trips)
        .where(and(eq(trips.id, op.tripId), eq(trips.userId, userId)));
      if (!trip) return;
      await tx.delete(tripPhotos).where(and(eq(tripPhotos.id, op.photoId), eq(tripPhotos.tripId, trip.id)));
      return;
    }

    case "reinsert_photo": {
      await ownedTrip(tx, userId, op.photo.tripId, "Undo");
      await tx.insert(tripPhotos).values(revive(op.photo));
      return;
    }

    case "delete_payment": {
      const [trip] = await tx
        .select({ id: trips.id })
        .from(trips)
        .where(and(eq(trips.id, op.tripId), eq(trips.userId, userId)));
      if (!trip) return;
      await tx
        .delete(tripContributions)
        .where(and(eq(tripContributions.id, op.paymentId), eq(tripContributions.tripId, trip.id)));
      return;
    }

    case "restore_payment": {
      await ownedTrip(tx, userId, op.payment.tripId, "Undo");
      const [now] = await tx
        .select({ amount: tripContributions.amount, note: tripContributions.note, paidOn: tripContributions.paidOn })
        .from(tripContributions)
        .where(and(eq(tripContributions.id, op.payment.id), eq(tripContributions.tripId, op.payment.tripId)));
      if (!now) throw new TravelChangeError("That payment is no longer on the trip");
      if (!op.applied || !sameFields(now, op.applied)) throw changedSince("That payment");
      const [row] = await tx
        .update(tripContributions)
        .set({ amount: op.payment.amount, note: op.payment.note, paidOn: op.payment.paidOn })
        .where(and(eq(tripContributions.id, op.payment.id), eq(tripContributions.tripId, op.payment.tripId)))
        .returning({ id: tripContributions.id });
      if (!row) throw new TravelChangeError("That payment is no longer on the trip");
      return;
    }

    case "reinsert_payment": {
      await ownedTrip(tx, userId, op.payment.tripId, "Undo");
      await tx.insert(tripContributions).values(revive(op.payment));
      return;
    }

    case "delete_visit":
      await tx.delete(tripVisits).where(and(eq(tripVisits.id, op.visitId), eq(tripVisits.userId, userId)));
      return;

    case "reinsert_visit": {
      if (op.visit.userId !== userId) throw new TravelChangeError("This change can no longer be undone");
      await tx.insert(tripVisits).values(revive(op.visit));
      return;
    }
  }
}

// ---------- helpers ----------

const VISIT_GROUP = "Your map";

/** "Mar 4 – 9, 2019 · Kyōto Prefecture, Japan": when it was, and where the map will mark it. */
function visitDetail(visit: Pick<VisitRow, "startedOn" | "endedOn">, places: VisitPlace[]): string {
  const where = places.map((p) => (p.regionName ? `${p.regionName}, ${p.countryName}` : p.countryName)).join(" · ");
  const when = visit.startedOn ? formatDayRange(visit.startedOn, visit.endedOn) : null;
  return [when, where || null].filter(Boolean).join(" · ") || "Logged visit";
}

function changedSince(subject: string): TravelChangeError {
  return new TravelChangeError(`${subject} changed after this was applied, so it can no longer be undone`);
}

function sameFields<T extends Record<string, unknown>>(now: T, applied: T): boolean {
  return Object.keys(applied).every((k) => (now[k] ?? null) === (applied[k] ?? null));
}

/** Zod's verdict as a sentence the model can act on. */
function valid<S extends z.ZodType>(schema: S, input: unknown, where: string): z.output<S> {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  const field = issue.path.length ? `${issue.path.join(".")}: ` : "";
  throw new TravelChangeError(`${where}: ${field}${issue.message}`);
}

/**
 * The rules the item form applies by construction: a flight's title is its
 * route, and a price is only per night where a night means something.
 */
function itemData<T extends TripItemData>(data: T, where: string, checkUnit: boolean): T {
  const unit = data.priceUnit ?? "total";
  if (checkUnit && !allowsPriceUnit(data.category, unit)) {
    throw new TravelChangeError(`${where}: a ${data.category} cannot be priced ${unit}`);
  }
  if (itemFields(data.category).title) return data;
  return { ...data, title: deriveTitle(data.category, data, data.title || CATEGORY_LABEL[data.category]) };
}

/** A traveller from another trip is the user's to fix; anything else is not. */
function notOnTrip(err: unknown, where: string): unknown {
  return err instanceof Error && err.message === TRAVELLER_NOT_ON_TRIP
    ? new TravelChangeError(`${where}: a traveller id is not on this trip`)
    : err;
}

async function memberLists(tx: Tx, tripId: string, itemId: string, data: TripItemData, where: string): Promise<void> {
  try {
    if (data.payerIds?.length) await setItemMembers(tripItemPayers, tx, tripId, itemId, data.payerIds);
    if (data.attendeeIds?.length) await setItemMembers(tripItemAttendees, tx, tripId, itemId, data.attendeeIds);
  } catch (err) {
    throw notOnTrip(err, where);
  }
}

async function tripMember(tx: Tx, tripId: string, memberId: string, where: string): Promise<MemberRow> {
  const [member] = await tx
    .select()
    .from(tripMembers)
    .where(and(eq(tripMembers.id, memberId), eq(tripMembers.tripId, tripId)));
  if (!member) throw new TravelChangeError(`${where}: traveller not found on this trip`);
  return member;
}

/**
 * Turns `attendeeNames` / `payerNames` into the ids the item schema takes.
 *
 * By name because the model reads names, and because a traveller added a
 * line earlier in the same proposal has no id it could know. A first name is
 * enough when only one member has it.
 */
async function withNamedTravellers<T extends { attendeeNames?: string[]; payerNames?: string[] }>(
  tx: Tx,
  tripId: string,
  fields: T,
  where: string
): Promise<Omit<T, "attendeeNames" | "payerNames"> & { attendeeIds?: string[]; payerIds?: string[] }> {
  const { attendeeNames, payerNames, ...rest } = fields;
  if (!attendeeNames && !payerNames) return rest;
  const members = await tripMemberNames(tx, tripId);
  const idFor = (name: string): string => idByName(members, name, where);
  return {
    ...rest,
    ...(attendeeNames ? { attendeeIds: attendeeNames.map(idFor) } : {}),
    ...(payerNames ? { payerIds: payerNames.map(idFor) } : {}),
  };
}

async function tripMemberNames(tx: Tx, tripId: string): Promise<{ id: string; name: string }[]> {
  return tx
    .select({ id: tripMembers.id, name: tripMembers.name })
    .from(tripMembers)
    .where(eq(tripMembers.tripId, tripId));
}

/** A traveller by name: the whole name, or a first name nobody else shares. */
function idByName(members: { id: string; name: string }[], name: string, where: string): string {
  const wanted = name.trim().toLowerCase();
  const exact = members.filter((m) => m.name.trim().toLowerCase() === wanted);
  const first = members.filter((m) => m.name.trim().toLowerCase().split(/\s+/)[0] === wanted);
  const match = exact.length === 1 ? exact : first;
  if (match.length !== 1) {
    throw new TravelChangeError(
      `${where}: no single traveller called "${name}" (on this trip: ${members.map((m) => m.name).join(", ") || "nobody yet"})`
    );
  }
  return match[0].id;
}

async function tripPayment(tx: Tx, tripId: string, paymentId: string, where: string): Promise<ContributionRow> {
  const [payment] = await tx
    .select()
    .from(tripContributions)
    .where(and(eq(tripContributions.id, paymentId), eq(tripContributions.tripId, tripId)));
  if (!payment) throw new TravelChangeError(`${where}: payment not found on this trip`);
  return payment;
}

async function paymentTitle(tx: Tx, p: ContributionRow, currency: string): Promise<string> {
  const [member] = await tx
    .select({ name: tripMembers.name })
    .from(tripMembers)
    .where(eq(tripMembers.id, p.memberId));
  const amount = Number(p.amount);
  return `${member?.name ?? "Someone"} paid ${moneyRange(amount, amount, p.currency || currency)}`;
}

function paymentDetail(p: ContributionRow): string {
  return [p.paidOn ? formatDayRange(p.paidOn) : null, p.note].filter(Boolean).join(" · ");
}

/** The columns that differ between two versions of one row, timestamps aside. */
function changedFields<T extends object>(before: T, after: T): string[] {
  const skip = new Set(["updatedAt", "createdAt"]);
  return Object.keys(after).filter(
    (k) => !skip.has(k) && String((before as Record<string, unknown>)[k]) !== String((after as Record<string, unknown>)[k])
  );
}

/** Fixed shares may total less than 100 (the rest splits equally), never more. */
async function checkShares(
  tx: Tx,
  tripId: string,
  share: number | null,
  replacing: string | null,
  where: string
): Promise<void> {
  if (share === null) return;
  const members = await tx
    .select({ id: tripMembers.id, sharePercent: tripMembers.sharePercent })
    .from(tripMembers)
    .where(eq(tripMembers.tripId, tripId));
  const others = members
    .filter((m) => m.id !== replacing && m.sharePercent !== null)
    .reduce((sum, m) => sum + Number(m.sharePercent), 0);
  if (others + share > 100.001) {
    throw new TravelChangeError(`${where}: fixed shares would add up to ${others + share}%, more than 100%`);
  }
}

function shareValue(share: number | null | undefined): string | null {
  return share === null || share === undefined ? null : String(share);
}

function memberDetail(m: MemberRow): string {
  return [m.email, m.sharePercent !== null ? `${Number(m.sharePercent)}% of the cost` : null]
    .filter(Boolean)
    .join(" · ");
}

function tripSpan(t: Pick<TripRow, "startDate" | "endDate">): TravelDaySpan {
  return { from: t.startDate, to: t.endDate ?? t.startDate };
}

/** What the item occupies on a calendar: a return flight is its day out. */
function itemSpan(i: Pick<ItemRow, "scheduledOn" | "endsOn" | "category">): TravelDaySpan | null {
  if (!i.scheduledOn) return null;
  const to = i.endsOn && spansDays(i.category) ? i.endsOn : i.scheduledOn;
  return { from: i.scheduledOn, to };
}

async function ownedTrip(tx: Tx, userId: string, tripId: string, where: string): Promise<TripRow> {
  const [trip] = await tx.select().from(trips).where(and(eq(trips.id, tripId), eq(trips.userId, userId)));
  if (!trip) throw new TravelChangeError(`${where}: trip not found`);
  return trip;
}

async function tripItem(tx: Tx, tripId: string, itemId: string, where: string): Promise<ItemRow> {
  const [item] = await tx
    .select()
    .from(tripItems)
    .where(and(eq(tripItems.id, itemId), eq(tripItems.tripId, tripId)));
  if (!item) throw new TravelChangeError(`${where}: item not found on this trip`);
  return item;
}

async function itemLinks(tx: Tx, itemId: string): Promise<[MemberLinkRow[], AttendeeRow[]]> {
  return Promise.all([
    tx.select().from(tripItemPayers).where(eq(tripItemPayers.itemId, itemId)),
    tx.select().from(tripItemAttendees).where(eq(tripItemAttendees.itemId, itemId)),
  ]);
}

async function snapshotItem(tx: Tx, tripId: string, itemId: string, where: string): Promise<ItemSnapshot> {
  const item = await tripItem(tx, tripId, itemId, where);
  const [payers, attendees] = await itemLinks(tx, item.id);
  const [stops, photos, discounts] = await Promise.all([
    tx.select().from(tripItemStops).where(eq(tripItemStops.itemId, item.id)),
    tx.select().from(tripPhotos).where(eq(tripPhotos.itemId, item.id)),
    tx.select().from(tripItemDiscounts).where(eq(tripItemDiscounts.itemId, item.id)),
  ]);
  return { item, stops, attendees, payers, discounts, photos };
}

async function snapshotTrip(tx: Tx, userId: string, tripId: string, where: string): Promise<TripSnapshot> {
  const trip = await ownedTrip(tx, userId, tripId, where);
  const [members, items, photos, shares, contributions] = await Promise.all([
    tx.select().from(tripMembers).where(eq(tripMembers.tripId, trip.id)),
    tx.select().from(tripItems).where(eq(tripItems.tripId, trip.id)),
    tx.select().from(tripPhotos).where(eq(tripPhotos.tripId, trip.id)),
    tx.select().from(tripShares).where(eq(tripShares.tripId, trip.id)),
    tx.select().from(tripContributions).where(eq(tripContributions.tripId, trip.id)),
  ]);
  const itemIds = items.map((i) => i.id);
  const [stops, attendees, payers, discounts] = itemIds.length
    ? await Promise.all([
        tx.select().from(tripItemStops).where(inArray(tripItemStops.itemId, itemIds)),
        tx.select().from(tripItemAttendees).where(inArray(tripItemAttendees.itemId, itemIds)),
        tx.select().from(tripItemPayers).where(inArray(tripItemPayers.itemId, itemIds)),
        tx.select().from(tripItemDiscounts).where(inArray(tripItemDiscounts.itemId, itemIds)),
      ])
    : [[], [], [], []];
  return { trip, members, items, stops, attendees, payers, discounts, photos, shares, contributions };
}

/** Rows come back from the signed receipt as JSON: timestamps are strings again. */
const TIMESTAMPS = ["createdAt", "updatedAt", "expiresAt", "revokedAt"] as const;

export function revive<T extends object>(row: T): T {
  const out = { ...row } as Record<string, unknown>;
  for (const key of TIMESTAMPS) {
    if (typeof out[key] === "string") out[key] = new Date(out[key] as string);
  }
  return out as T;
}

async function insertAll(
  tx: Tx,
  table:
    | typeof tripMembers
    | typeof tripItems
    | typeof tripItemStops
    | typeof tripItemAttendees
    | typeof tripItemPayers
    | typeof tripItemDiscounts
    | typeof tripPhotos
    | typeof tripShares
    | typeof tripContributions,
  rows: object[]
): Promise<void> {
  if (rows.length === 0) return;
  // The union of tables makes `values` uninferrable; every row came out of
  // the same table it goes back into.
  await tx.insert(table).values(rows.map(revive) as never);
}

function tripInput(t: TripRow): Record<string, unknown> {
  return {
    title: t.title,
    destination: t.destination,
    description: t.description,
    startDate: t.startDate,
    endDate: t.endDate,
    coverPhotoUrl: t.coverPhotoUrl,
    currency: t.currency,
    color: t.color,
  };
}

function itemInput(i: ItemRow): Record<string, unknown> {
  return {
    title: i.title,
    category: i.category,
    link: i.link,
    videoUrl: i.videoUrl,
    fromCode: i.fromCode,
    toCode: i.toCode,
    roundTrip: i.roundTrip,
    tentative: i.tentative,
    price: i.price,
    priceMax: i.priceMax,
    priceUnit: i.priceUnit,
    // Not the assistant's to change, and not to lose on an edit of anything else.
    currency: i.currency,
    exchangeRate: i.exchangeRate,
    scheduledOn: i.scheduledOn,
    endsOn: i.endsOn,
    notes: i.notes,
  };
}

function count(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? "" : "s"}`;
}

function tripDetail(t: Pick<TripRow, "startDate" | "endDate" | "destination">): string {
  const dates = formatDayRange(t.startDate, t.endDate);
  return t.destination ? `${dates} · ${t.destination}` : dates;
}

function itemPrice(
  i: Pick<ItemRow, "price" | "priceMax" | "priceUnit"> & { currency?: string | null },
  tripCurrency: string
): string | null {
  const currency = i.currency || tripCurrency;
  if (i.price === null) return null;
  const low = Number(i.price);
  const high = i.priceMax === null ? low : Number(i.priceMax);
  return `${moneyRange(low, high, currency)}${UNIT_SUFFIX[i.priceUnit]}`;
}

function itemDates(i: Pick<ItemRow, "scheduledOn" | "endsOn">): string {
  return i.scheduledOn ? formatDayRange(i.scheduledOn, i.endsOn) : "No date";
}

function itemDetail(i: ItemRow, currency: string): string {
  return [itemDates(i), itemPrice(i, currency)].filter(Boolean).join(" · ");
}

function tripDiff(before: TripRow, after: TripRow): string {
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

function itemDiff(before: ItemRow, after: ItemRow, currency: string): string {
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
