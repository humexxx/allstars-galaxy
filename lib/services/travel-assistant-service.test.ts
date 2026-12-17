import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Queue-backed Drizzle chains, as in travel-service.test.ts: each select /
// insert / update / delete resolves to the next scripted rows, and the
// arguments each chain was built with are recorded. A transaction runs its
// callback against the same object, so a preview's rollback is the callback
// throwing — which is exactly what Drizzle rethrows.

const selects: unknown[][] = [];
const inserts: unknown[][] = [];
const updates: unknown[][] = [];
const calls = {
  insert: [] as { table: unknown; values: unknown }[],
  update: [] as { table: unknown; set: unknown }[],
  delete: [] as unknown[],
};

function chain(rows: unknown[], record?: (method: string, arg: unknown) => void) {
  const c: Record<string, unknown> = {};
  for (const method of ["from", "where", "orderBy", "values", "set"]) {
    c[method] = vi.fn((arg: unknown) => {
      record?.(method, arg);
      return c;
    });
  }
  c.returning = vi.fn(() => Promise.resolve(rows));
  c.then = (ok: (r: unknown[]) => unknown, fail?: (e: unknown) => unknown) =>
    Promise.resolve(rows).then(ok, fail);
  return c;
}

vi.mock("@/db", () => {
  const db = {
    select: vi.fn(() => chain(selects.shift() ?? [])),
    insert: vi.fn((table: unknown) =>
      chain(inserts.shift() ?? [], (m, arg) => m === "values" && calls.insert.push({ table, values: arg }))
    ),
    update: vi.fn((table: unknown) =>
      chain(updates.shift() ?? [], (m, arg) => m === "set" && calls.update.push({ table, set: arg }))
    ),
    delete: vi.fn((table: unknown) => {
      calls.delete.push(table);
      return chain([]);
    }),
    transaction: vi.fn(async (cb: (tx: unknown) => unknown) => cb(db)),
  };
  return { db };
});

vi.mock("@/lib/services/travel-service", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/services/travel-service")>()),
  setItemMembers: vi.fn(async () => undefined),
  // The trip as the page draws it, before and after: its own loader has its
  // own tests, and here only which trips it is asked for matters.
  loadTripWithRelations: vi.fn(async (_tx: unknown, tripId: string) => ({ id: tripId, title: "Orlando", items: [], members: [], photos: [], contributions: [] })),
}));

vi.mock("@/lib/services/travel-map-service", () => ({
  findVisitPlaces: vi.fn(async (text: string) =>
    /atlantis/i.test(text) ? [] : [{ country: "JP", countryName: "Japan", regionName: "Kyōto Prefecture" }]
  ),
  placeVisit: vi.fn(async () => [{ country: "JP", region: "JP-26" }]),
}));

import { trips, tripItems, tripMembers, tripItemStops, tripPhotos, tripShares, tripVisits } from "@/db/schema";
import { readUndo, signUndo } from "@/lib/travel/assistant/undo-token";
import { loadTripWithRelations, setItemMembers } from "@/lib/services/travel-service";

import {
  applyTravelChanges as applyOn,
  previewTravelChanges as previewOn,
  TravelChangeError,
  undoTravelChanges,
} from "./travel-assistant-service";

// The reader's day, which is not the server's: Dec 2 in Costa Rica is already
// Dec 3 in UTC.
const TODAY = "2026-12-02";
type ChangeSet = Parameters<typeof applyOn>[1];
const applyTravelChanges = (userId: string, set: ChangeSet): ReturnType<typeof applyOn> =>
  applyOn(userId, set, TODAY);
const previewTravelChanges = (userId: string, set: ChangeSet): ReturnType<typeof previewOn> =>
  previewOn(userId, set, TODAY);

const USER = "11111111-1111-4111-8111-111111111111";
const TRIP = "22222222-2222-4222-8222-222222222222";
const ITEM = "33333333-3333-4333-8333-333333333333";
const MEMBER = "44444444-4444-4444-8444-444444444444";

const tripRow = (over: Record<string, unknown> = {}) => ({
  id: TRIP, userId: USER, title: "Orlando", destination: "Orlando, Florida", description: null,
  startDate: "2027-01-16", endDate: "2027-01-24", coverPhotoUrl: null, currency: "USD",
  color: "var(--chart-1)", createdAt: new Date("2026-10-01T00:00:00Z"),
  updatedAt: new Date("2026-10-01T00:00:00Z"), ...over,
});

const itemRow = (over: Record<string, unknown> = {}) => ({
  id: ITEM, tripId: TRIP, title: "Universal Studios", category: "activity", link: null,
  videoUrl: null, fromCode: null, toCode: null, roundTrip: false, price: "400.00",
  priceMax: null, priceUnit: "total", scheduledOn: "2027-01-18", endsOn: "2027-01-19",
  notes: null, sortOrder: 0, createdAt: new Date("2026-10-01T00:00:00Z"),
  updatedAt: new Date("2026-10-01T00:00:00Z"), ...over,
});

const ORIGINAL_SECRET = process.env.CRON_SECRET;

beforeEach(() => {
  process.env.CRON_SECRET = "a-test-secret-long-enough";
});

afterEach(() => {
  selects.length = 0;
  inserts.length = 0;
  updates.length = 0;
  calls.insert.length = 0;
  calls.update.length = 0;
  calls.delete.length = 0;
  vi.clearAllMocks();
  if (ORIGINAL_SECRET === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = ORIGINAL_SECRET;
});

describe("applyTravelChanges", () => {
  it("creates a trip and its items in one go, on the first free colour", async () => {
    selects.push([{ color: "var(--chart-1)" }], [tripRow({ color: "var(--chart-2)" })]);
    inserts.push([tripRow({ color: "var(--chart-2)" })], [itemRow()]);

    const applied = await applyTravelChanges(USER, {
      summary: "Orlando",
      changes: [
        { op: "create_trip", ref: "orl", trip: { title: "Orlando", startDate: "2027-01-16", endDate: "2027-01-24" } },
        { op: "add_item", tripRef: "orl", item: { title: "Universal Studios", category: "activity", scheduledOn: "2027-01-18", endsOn: "2027-01-19", price: "400.00" } },
      ],
    });

    expect(calls.insert[0]).toMatchObject({
      table: trips,
      values: { userId: USER, title: "Orlando", color: "var(--chart-2)", currency: "USD" },
    });
    // The item lands on the trip the ref named, created a line earlier.
    expect(calls.insert[1]).toMatchObject({ table: tripItems, values: { tripId: TRIP, price: "400.00" } });
    expect(applied.lines.map((l) => [l.action, l.subject, l.title])).toEqual([
      ["add", "trip", "Orlando"],
      ["add", "item", "Universal Studios"],
    ]);
    // Undo runs newest first: the item, then the trip.
    expect(readUndo(applied.undoToken!, USER)).toEqual([
      { kind: "delete_item", tripId: TRIP, itemId: ITEM },
      { kind: "delete_trip", tripId: TRIP },
    ]);
  });

  it("refuses a trip that is not the user's", async () => {
    selects.push([], []);
    await expect(
      applyTravelChanges(USER, {
        summary: "Rename",
        changes: [{ op: "update_trip", tripId: TRIP, changes: { title: "Mine now" } }],
      })
    ).rejects.toThrow(new TravelChangeError("Change 1 (update_trip): trip not found"));
    expect(calls.update).toHaveLength(0);
  });

  it("merges an item's patch over what is stored, keeping who it is for", async () => {
    selects.push([], [tripRow()], [itemRow()], [{ itemId: ITEM, memberId: MEMBER, sharePercent: null }], [
      { itemId: ITEM, memberId: MEMBER },
    ]);
    updates.push([itemRow({ price: "450.00" })]);

    const applied = await applyTravelChanges(USER, {
      summary: "Dearer tickets",
      changes: [{ op: "update_item", tripId: TRIP, itemId: ITEM, changes: { price: "450.00" } }],
    });

    expect(calls.update[0].set).toMatchObject({
      title: "Universal Studios",
      price: "450.00",
      scheduledOn: "2027-01-18",
      endsOn: "2027-01-19",
    });
    // Not named in the patch, so not cleared: the service replaces both lists.
    expect(setItemMembers).toHaveBeenCalledWith(expect.anything(), expect.anything(), TRIP, ITEM, [MEMBER]);
    expect(applied.lines[0].detail).toBe("$400 → $450");
  });

  it("names the field when the merged item is invalid", async () => {
    selects.push([], [tripRow()], [itemRow()], [], []);
    await expect(
      applyTravelChanges(USER, {
        summary: "Backwards",
        changes: [{ op: "update_item", tripId: TRIP, itemId: ITEM, changes: { endsOn: "2027-01-10" } }],
      })
    ).rejects.toThrow(/endsOn: End day must be on or after the start day/);
  });

  it("titles a flight by its route, as the form does", async () => {
    selects.push([], [tripRow()]);
    inserts.push([itemRow({ category: "flight", title: "SJO ⇄ MCO" })]);
    await applyTravelChanges(USER, {
      summary: "Flights",
      changes: [{ op: "add_item", tripId: TRIP, item: { title: "Flights to Orlando", category: "flight", fromCode: "SJO", toCode: "MCO", roundTrip: true, scheduledOn: "2027-01-16", endsOn: "2027-01-24" } }],
    });
    expect(calls.insert[0].values).toMatchObject({ title: "SJO ⇄ MCO", roundTrip: true });
  });

  it("will not price a flight per night", async () => {
    selects.push([], [tripRow()]);
    await expect(
      applyTravelChanges(USER, {
        summary: "Flights",
        changes: [{ op: "add_item", tripId: TRIP, item: { title: "SJO → MCO", category: "flight", price: "450.00", priceUnit: "per_night" } }],
      })
    ).rejects.toThrow(/a flight cannot be priced per_night/);
  });
});

describe("travellers and photos", () => {
  const NEW_MEMBER = "55555555-5555-4555-8555-555555555555";
  const member = (over: Record<string, unknown> = {}) => ({
    id: NEW_MEMBER, tripId: TRIP, name: "Ana", email: null, sharePercent: null, sortOrder: 2,
    createdAt: new Date("2026-10-19T00:00:00Z"), ...over,
  });

  it("adds a traveller and splits a new day between two people named in the same proposal", async () => {
    selects.push(
      [], // colours
      [tripRow()], // add_member: the trip
      [{ last: 1 }], // its last member's place
      [tripRow()], // add_item: the trip
      [
        { id: MEMBER, name: "Jason Hume" },
        { id: NEW_MEMBER, name: "Ana" },
      ] // the members, Ana included
    );
    inserts.push([member()], [itemRow({ title: "Islands of Adventure", priceUnit: "per_person" })]);

    const applied = await applyTravelChanges(USER, {
      summary: "Theme park day",
      changes: [
        { op: "add_member", tripId: TRIP, member: { name: "Ana" } },
        {
          op: "add_item",
          tripId: TRIP,
          item: {
            title: "Islands of Adventure",
            category: "activity",
            scheduledOn: "2027-01-18",
            price: "180.00",
            priceUnit: "per_person",
            attendeeNames: ["Jason", "Ana"],
            payerNames: ["jason hume", "Ana"],
          },
        },
      ],
    });

    expect(calls.insert[0]).toMatchObject({ table: tripMembers, values: { name: "Ana", sortOrder: 2 } });
    // Named, then resolved to the ids the item's lists take — a first name
    // is enough when it is the only one.
    expect(setItemMembers).toHaveBeenCalledWith(expect.anything(), expect.anything(), TRIP, ITEM, [MEMBER, NEW_MEMBER]);
    expect(applied.lines.map((l) => [l.subject, l.title])).toEqual([
      ["member", "Ana"],
      ["item", "Islands of Adventure"],
    ]);
    expect(applied.lines[1].after).toEqual({ from: "2027-01-18", to: "2027-01-19" });
  });

  it("says who is on the trip when a name matches nobody", async () => {
    selects.push([], [tripRow()], [{ id: MEMBER, name: "Jason Hume" }]);
    await expect(
      applyTravelChanges(USER, {
        summary: "x",
        changes: [{ op: "add_item", tripId: TRIP, item: { title: "Dinner", category: "food", payerNames: ["Bruno"] } }],
      })
    ).rejects.toThrow('no single traveller called "Bruno" (on this trip: Jason Hume)');
  });

  it("removes a traveller, revoking links scoped to them, and can put it all back", async () => {
    const share = { id: "66666666-6666-4666-8666-666666666666", revokedAt: null };
    selects.push(
      [],
      [tripRow()],
      [member()],
      [{ id: "a", itemId: ITEM, memberId: NEW_MEMBER }], // attendees
      [], // payers
      [], // contributions
      [share]
    );
    const applied = await applyTravelChanges(USER, {
      summary: "Ana is out",
      changes: [{ op: "remove_member", tripId: TRIP, memberId: NEW_MEMBER }],
    });
    expect(calls.update[0]).toMatchObject({ table: tripShares, set: { revokedAt: expect.any(Date) } });
    expect(calls.delete).toContain(tripMembers);

    calls.insert.length = 0;
    calls.update.length = 0;
    selects.push([tripRow()]);
    await undoTravelChanges(USER, applied.undoToken!);
    expect(calls.insert.map((c) => c.table)).toEqual([tripMembers, expect.anything()]);
    expect(calls.update[0]).toMatchObject({ table: tripShares, set: { memberId: NEW_MEMBER, revokedAt: null } });
  });

  it("adds an attached picture to the banner as an upload", async () => {
    const url = "https://x.supabase.co/storage/v1/object/public/trip-photos/u/assistant/a.jpg";
    selects.push([], [tripRow()], [{ last: null }]);
    inserts.push([{ id: "p1", tripId: TRIP, itemId: null, url, caption: null }]);
    const applied = await applyTravelChanges(USER, {
      summary: "Photo",
      changes: [
        {
          op: "add_photo",
          tripId: TRIP,
          photo: { url, storagePath: "11111111-1111-4111-8111-111111111111/assistant/a.jpg" },
        },
      ],
    });
    expect(calls.insert[0]).toMatchObject({ table: tripPhotos, values: { source: "upload", sortOrder: 0 } });
    expect(applied.lines[0]).toMatchObject({ subject: "photo", imageUrl: url, detail: "On the banner" });
  });
});

describe("reorder_day", () => {
  const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const C = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const day = [
    itemRow({ id: A, title: "Rental car", category: "transport", sortOrder: 0, endsOn: null }),
    itemRow({ id: B, title: "Busch Gardens", sortOrder: 0, endsOn: null }),
    itemRow({ id: C, title: "Drive to the port", category: "transport", sortOrder: 0, endsOn: null }),
  ];
  const named = (ids: string[]) => ids.map((id) => ({ id, scheduledOn: "2027-01-18" }));

  it("renumbers the day in one update and reports one line, nothing added or removed", async () => {
    selects.push([], [tripRow()], named([B, A, C]), day);

    const applied = await applyTravelChanges(USER, {
      summary: "Park first",
      changes: [{ op: "reorder_day", tripId: TRIP, itemIds: [B, A, C] }],
    });

    expect(calls.update).toHaveLength(1);
    expect(calls.insert).toHaveLength(0);
    expect(calls.delete).toHaveLength(0);
    expect(applied.lines).toEqual([
      expect.objectContaining({
        action: "change",
        subject: "order",
        title: "Monday, Jan 18",
        order: [
          expect.objectContaining({ id: B, title: "Busch Gardens", moved: true }),
          expect.objectContaining({ id: A, title: "Rental car", moved: true }),
          expect.objectContaining({ id: C, moved: false }),
        ],
      }),
    ]);
    expect(readUndo(applied.undoToken!, USER)).toEqual([
      { kind: "restore_order", tripId: TRIP, places: day.map((i) => ({ id: i.id, sortOrder: 0 })) },
    ]);
  });

  it("re-deals only the rows it names into the places they held", async () => {
    selects.push([], [tripRow()], named([C, A]), day);

    const applied = await applyTravelChanges(USER, {
      summary: "Swap the drives",
      changes: [{ op: "reorder_day", tripId: TRIP, itemIds: [C, A] }],
    });

    expect(applied.lines[0].order?.map((r) => r.id)).toEqual([C, B, A]);
  });

  it("refuses items from different days", async () => {
    selects.push([], [tripRow()], [
      { id: A, scheduledOn: "2027-01-18" },
      { id: B, scheduledOn: "2027-01-19" },
    ]);

    await expect(
      applyTravelChanges(USER, { summary: "x", changes: [{ op: "reorder_day", tripId: TRIP, itemIds: [A, B] }] })
    ).rejects.toThrow(/different days/);
    expect(calls.update).toHaveLength(0);
  });

  it("refuses an order the day already has, rather than show a change that is none", async () => {
    selects.push([], [tripRow()], named([A, B, C]), day);

    await expect(
      applyTravelChanges(USER, { summary: "x", changes: [{ op: "reorder_day", tripId: TRIP, itemIds: [A, B, C] }] })
    ).rejects.toThrow(/already in that order/);
  });

  it("marks on the page only the rows that changed place", async () => {
    selects.push([], [tripRow()], named([B, A, C]), day);

    const { previews } = await previewTravelChanges(USER, {
      summary: "Park first",
      changes: [{ op: "reorder_day", tripId: TRIP, itemIds: [B, A, C] }],
    });

    expect(previews[0].marks).toEqual({ [A]: "change", [B]: "change" });
    expect(previews[0].fields).toEqual({ [A]: ["order"], [B]: ["order"] });
  });

  it("puts the old places back on undo", async () => {
    const token = signUndo(USER, [
      { kind: "restore_order", tripId: TRIP, places: [{ id: A, sortOrder: 0 }, { id: B, sortOrder: 1 }] },
    ])!;
    selects.push([{ id: TRIP }]);

    await undoTravelChanges(USER, token);

    expect(calls.update).toHaveLength(1);
    expect(calls.update[0].table).toBe(tripItems);
  });
});

describe("previewTravelChanges", () => {
  it("returns what would happen and keeps none of it", async () => {
    selects.push([], [tripRow()]);
    inserts.push([itemRow()]);
    const { lines, previews } = await previewTravelChanges(USER, {
      summary: "Tickets",
      changes: [{ op: "add_item", tripId: TRIP, item: { title: "Universal Studios", category: "activity" } }],
    });
    expect(lines).toEqual([
      expect.objectContaining({ action: "add", title: "Universal Studios", tripTitle: "Orlando", entityId: ITEM }),
    ]);
    // The trip it touches, as it would be, with the new row marked.
    expect(previews).toEqual([
      expect.objectContaining({ tripId: TRIP, isNew: false, marks: { [ITEM]: "add" } }),
    ]);
    expect(loadTripWithRelations).toHaveBeenCalledTimes(2);
  });
});

describe("places already visited", () => {
  const VISIT = "66666666-6666-4666-8666-666666666666";
  const visitRow = (over: Record<string, unknown> = {}) => ({
    id: VISIT, userId: USER, place: "Kyoto, Japan", startedOn: "2019-03-04", endedOn: "2019-03-09", note: null,
    createdAt: new Date("2026-12-01T00:00:00Z"), updatedAt: new Date("2026-12-01T00:00:00Z"), ...over,
  });

  it("logs one with no trip, says where the map marks it, and can take it back", async () => {
    selects.push([]);
    inserts.push([visitRow()]);
    const applied = await applyTravelChanges(USER, {
      summary: "Kyoto",
      changes: [{ op: "log_visit", visit: { place: "Kyoto, Japan", startedOn: "2019-03-04", endedOn: "2019-03-09" } }],
    });
    expect(calls.insert[0]).toMatchObject({
      table: tripVisits,
      values: { userId: USER, place: "Kyoto, Japan", startedOn: "2019-03-04", endedOn: "2019-03-09", note: null },
    });
    expect(applied.lines).toEqual([
      {
        action: "add",
        subject: "visit",
        tripTitle: "Your map",
        title: "Kyoto, Japan",
        detail: "Mar 4 – 9, 2019 · Kyōto Prefecture, Japan",
        entityId: VISIT,
        places: [{ country: "JP", region: "JP-26" }],
      },
    ]);
    expect(readUndo(applied.undoToken!, USER)).toEqual([{ kind: "delete_visit", visitId: VISIT }]);

    await undoTravelChanges(USER, applied.undoToken!);
    expect(calls.delete).toEqual([tripVisits]);
  });

  it("needs only the place", async () => {
    selects.push([]);
    inserts.push([visitRow({ startedOn: null, endedOn: null })]);
    const applied = await applyTravelChanges(USER, { summary: "Kyoto", changes: [{ op: "log_visit", visit: { place: "Kyoto, Japan" } }] });
    expect(applied.lines[0].detail).toBe("Kyōto Prefecture, Japan");
  });

  it("refuses a place the map cannot find, and one still ahead, writing nothing", async () => {
    selects.push([]);
    await expect(
      applyTravelChanges(USER, { summary: "x", changes: [{ op: "log_visit", visit: { place: "Atlantis" } }] })
    ).rejects.toThrow(/knows no place called "Atlantis"/);
    selects.push([]);
    await expect(
      applyTravelChanges(USER, { summary: "x", changes: [{ op: "log_visit", visit: { place: "Kyoto, Japan", startedOn: "2999-01-01" } }] })
    ).rejects.toThrow(/still ahead/);
    selects.push([]);
    await expect(
      applyTravelChanges(USER, { summary: "x", changes: [{ op: "log_visit", visit: { place: "Kyoto, Japan", endedOn: "2019-03-09" } }] })
    ).rejects.toThrow(TravelChangeError);
    expect(calls.insert).toHaveLength(0);
  });

  it("removes one of the user's own and puts the same row back on undo", async () => {
    selects.push([], [visitRow()]);
    const applied = await applyTravelChanges(USER, { summary: "No Kyoto", changes: [{ op: "remove_visit", visitId: VISIT }] });
    expect(calls.delete).toEqual([tripVisits]);
    expect(applied.lines[0]).toMatchObject({ action: "remove", subject: "visit", title: "Kyoto, Japan", detail: "Mar 4 – 9, 2019" });

    await undoTravelChanges(USER, applied.undoToken!);
    expect(calls.insert[0]).toMatchObject({ table: tripVisits, values: { id: VISIT, userId: USER, place: "Kyoto, Japan" } });
    expect((calls.insert[0].values as { createdAt: unknown }).createdAt).toBeInstanceOf(Date);
  });

  it("refuses to remove a visit that is not the user's", async () => {
    selects.push([], []);
    await expect(
      applyTravelChanges(USER, { summary: "x", changes: [{ op: "remove_visit", visitId: VISIT }] })
    ).rejects.toThrow(/no logged visit/);
    expect(calls.delete).toHaveLength(0);
  });

  it("previews a visit with no trip page to draw", async () => {
    selects.push([]);
    inserts.push([visitRow()]);
    const { lines, previews } = await previewTravelChanges(USER, { summary: "Kyoto", changes: [{ op: "log_visit", visit: { place: "Kyoto, Japan" } }] });
    expect(lines).toHaveLength(1);
    expect(previews).toEqual([]);
  });
});

describe("undoTravelChanges", () => {
  it("refuses a receipt it did not sign", async () => {
    await expect(undoTravelChanges(USER, "forged.token")).rejects.toThrow(TravelChangeError);
  });

  it("refuses somebody else's receipt", async () => {
    const token = signUndo("55555555-5555-4555-8555-555555555555", [{ kind: "delete_trip", tripId: TRIP }])!;
    await expect(undoTravelChanges(USER, token)).rejects.toThrow(TravelChangeError);
    expect(calls.delete).toHaveLength(0);
  });

  it("puts a deleted trip back, parents before children", async () => {
    const snapshot = JSON.parse(
      JSON.stringify({
        trip: tripRow(),
        members: [{ id: MEMBER, tripId: TRIP, name: "Ana", email: null, sharePercent: null, sortOrder: 0, createdAt: new Date() }],
        items: [itemRow()],
        stops: [{ id: "s", itemId: ITEM, dayNumber: 1, stopOn: null, place: "At sea", note: null, createdAt: new Date() }],
        attendees: [],
        payers: [],
        photos: [{ id: "p", tripId: TRIP, itemId: null, url: "https://x.test/a.jpg", storagePath: null, source: "url", caption: null, sortOrder: 0, createdAt: new Date() }],
        shares: [],
        contributions: [],
      })
    );
    const token = signUndo(USER, [{ kind: "reinsert_trip", snapshot }])!;

    await undoTravelChanges(USER, token);

    expect(calls.insert.map((c) => c.table)).toEqual([trips, tripMembers, tripItems, tripItemStops, tripPhotos]);
    // JSON turned the timestamps into strings; they go back in as dates.
    expect((calls.insert[0].values as { createdAt: unknown }).createdAt).toBeInstanceOf(Date);
  });

  describe("a restore receipt", () => {
    const APPLIED_AT = new Date("2026-11-20T10:00:00.000Z");

    async function renameReceipt(): Promise<string> {
      selects.push([], [tripRow()]);
      updates.push([tripRow({ title: "Orlando again", updatedAt: APPLIED_AT })]);
      const applied = await applyTravelChanges(USER, {
        summary: "Rename",
        changes: [{ op: "update_trip", tripId: TRIP, changes: { title: "Orlando again" } }],
      });
      calls.update.length = 0;
      return applied.undoToken!;
    }

    it("records, signed, the updatedAt the Apply left the row with", async () => {
      const token = await renameReceipt();
      expect(readUndo(token, USER)).toEqual([
        expect.objectContaining({ kind: "restore_trip", appliedAt: APPLIED_AT.toISOString() }),
      ]);
    });

    it("puts the row back while nobody has touched it since", async () => {
      const token = await renameReceipt();
      updates.push([{ id: TRIP }]);
      await undoTravelChanges(USER, token);
      expect(calls.update[0]).toMatchObject({ table: trips, set: { title: "Orlando" } });
    });

    it("refuses once the row was edited after the Apply, rather than overwrite the edit", async () => {
      const token = await renameReceipt();
      // The currency guard reads the trip first: same currency, nothing to refuse.
      selects.push([{ currency: tripRow().currency }]);
      // The conditional update matches nothing; the trip is still there.
      selects.push([{ id: TRIP }]);
      await expect(undoTravelChanges(USER, token)).rejects.toThrow(
        '"Orlando" changed after this was applied, so it can no longer be undone'
      );
    });

    it("refuses a receipt signed before it carried that stamp", async () => {
      const token = signUndo(USER, [{ kind: "restore_trip", trip: tripRow() }])!;
      await expect(undoTravelChanges(USER, token)).rejects.toThrow(/can no longer be undone/);
      expect(calls.update).toHaveLength(0);
    });

    it("compares a payment's fields, since that table has no updatedAt", async () => {
      const payment = { id: "77777777-7777-4777-8777-777777777777", tripId: TRIP, memberId: MEMBER, amount: "50.00", note: null, paidOn: "2026-11-01", createdAt: new Date() };
      const token = signUndo(USER, [
        { kind: "restore_payment", payment, applied: { amount: "80.00", note: null, paidOn: "2026-11-01" } },
      ])!;

      selects.push([tripRow()], [{ amount: "95.00", note: null, paidOn: "2026-11-01" }]);
      await expect(undoTravelChanges(USER, token)).rejects.toThrow(/That payment changed after/);
      expect(calls.update).toHaveLength(0);

      selects.push([tripRow()], [{ amount: "80.00", note: null, paidOn: "2026-11-01" }]);
      updates.push([{ id: payment.id }]);
      await undoTravelChanges(USER, token);
      expect(calls.update[0].set).toMatchObject({ amount: "50.00" });
    });
  });
});

