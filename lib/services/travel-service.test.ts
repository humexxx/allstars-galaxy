import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// travel-service composes several Drizzle chain shapes:
//   select().from().where()                              (single-row reads)
//   select().from().where().orderBy()                    (list reads)
//   insert().values().returning()
//   update().set().where()                               (revoke / delete-style)
//   update().set().where().returning()                   (mutating with row read-back)
//   delete().where()                                     (terminal)
//   delete().where().returning()                         (terminal + returning row)
//
// Several entry points (getTripWithRelations, getPublicTripByToken, the
// dashboard summary) call db.select() multiple times in sequence. We back the
// mocks with FIFO queues so each test scripts the rows the next chain should
// resolve to. `ensureTripOwnership` always issues a SELECT first, so writes
// must seed a "[{ userId }]" select before the insert/update/delete chain.

type SelectRows = unknown[];

const selectQueue: SelectRows[] = [];
const insertQueue: unknown[][] = []; // each entry = rows returned by .returning()
const updateQueue: unknown[][] = []; // each entry = rows returned by .returning() (may be unused)
const deleteQueue: unknown[][] = []; // each entry = rows returned by .returning() (may be unused)

function makeSelectThenable(rows: SelectRows) {
  // The chain must be awaitable at any of: after .where() (when no orderBy)
  // OR after .orderBy() (when orderBy is appended). We make the intermediate
  // builder both chainable and a thenable that resolves to `rows`.
  const thenable: Record<string, unknown> = {};
  const resolve = (cb: (rows: SelectRows) => unknown) => Promise.resolve(rows).then(cb);
  thenable.from = vi.fn(() => thenable);
  // The stops query joins trip_items to scope by trip, so the chain has to
  // survive an innerJoin too.
  thenable.innerJoin = vi.fn(() => thenable);
  thenable.where = vi.fn(() => thenable);
  thenable.orderBy = vi.fn(() => Promise.resolve(rows));
  // Awaiting at the .where() boundary works via a thenable
  thenable.then = (onFulfilled: (rows: SelectRows) => unknown, onRejected?: unknown) =>
    resolve(onFulfilled).catch(onRejected as never);
  return thenable;
}

function makeInsertThenable(rows: unknown[]) {
  const thenable: Record<string, unknown> = {};
  thenable.values = vi.fn(() => thenable);
  thenable.returning = vi.fn(() => Promise.resolve(rows));
  // Allow awaiting after .values() in case any caller skips .returning()
  thenable.then = (onFulfilled: (r: unknown[]) => unknown) => Promise.resolve(rows).then(onFulfilled);
  return thenable;
}

function makeUpdateThenable(rows: unknown[]) {
  const thenable: Record<string, unknown> = {};
  thenable.set = vi.fn(() => thenable);
  thenable.where = vi.fn(() => thenable);
  thenable.returning = vi.fn(() => Promise.resolve(rows));
  // Allow awaiting after .where() (revokeTripShare path doesn't call .returning)
  thenable.then = (onFulfilled: (r: unknown[]) => unknown) => Promise.resolve(rows).then(onFulfilled);
  return thenable;
}

function makeDeleteThenable(rows: unknown[]) {
  const thenable: Record<string, unknown> = {};
  thenable.where = vi.fn(() => thenable);
  thenable.returning = vi.fn(() => Promise.resolve(rows));
  // Allow awaiting after .where() (deleteTrip/deleteTripItem do this)
  thenable.then = (onFulfilled: (r: unknown[]) => unknown) => Promise.resolve(rows).then(onFulfilled);
  return thenable;
}

vi.mock("@/db", () => ({
  db: {
    // Party size for the dashboard estimate.
    $count: vi.fn(async () => 1),
    select: vi.fn(() => {
      const rows = selectQueue.shift() ?? [];
      return makeSelectThenable(rows);
    }),
    insert: vi.fn(() => {
      const rows = insertQueue.shift() ?? [];
      return makeInsertThenable(rows);
    }),
    update: vi.fn(() => {
      const rows = updateQueue.shift() ?? [];
      return makeUpdateThenable(rows);
    }),
    delete: vi.fn(() => {
      const rows = deleteQueue.shift() ?? [];
      return makeDeleteThenable(rows);
    }),
    // Item writes touch three tables and run in a transaction. The handle has
    // the same shape as `db`, so hand the callback the mock itself and let the
    // same FIFO queues serve it.
    transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(dbMock)),
  },
}));

import { db } from "@/db";
import { paidAmount } from "@/lib/travel/currency";
import { tripCost } from "@/lib/travel/pricing";
import { getPublicTripByToken } from "./travel-public-service";
import {
  addTripContribution,
  addTripItem,
  addTripPhoto,
  listUploadedPhotoPaths,
  createTrip,
  createTripShare,
  deleteTrip,
  deleteTripItem,
  reorderTripItems,
  deleteTripPhoto,
  deleteTripShare,
  getDashboardTravelSummary,
  getTripWithRelations,
  listTripProgress,
  listUserTrips,
  revokeTripShare,
  updateTrip,
  updateTripItem,
  updateTripShareExpiry,
} from "./travel-service";

const dbMock = vi.mocked(db, true);

const USER_ID = "user-1";
const OTHER_USER_ID = "user-2";
const TRIP_ID = "trip-1";

function queueSelect(rows: SelectRows) {
  selectQueue.push(rows);
}
function queueInsert(rows: unknown[]) {
  insertQueue.push(rows);
}
function queueUpdate(rows: unknown[]) {
  updateQueue.push(rows);
}
function queueDelete(rows: unknown[]) {
  deleteQueue.push(rows);
}

function tripFixture(overrides: Record<string, unknown> = {}): unknown {
  return {
    id: TRIP_ID,
    userId: USER_ID,
    title: "Tokyo",
    destination: "Japan",
    description: null,
    startDate: "2026-06-01",
    endDate: "2026-06-10",
    coverPhotoUrl: null,
    currency: "USD",
    color: "var(--chart-1)",
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function itemRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "i-1",
    tripId: TRIP_ID,
    title: "Hotel",
    category: "lodging",
    link: "https://example.com/booking",
    videoUrl: null,
    fromCode: null,
    toCode: null,
    roundTrip: false,
    priceMax: null,
    priceUnit: "total",
    price: null,
    scheduledOn: "2026-06-02",
    endsOn: null,
    notes: null,
    sortOrder: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function shareRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "s-1",
    tripId: TRIP_ID,
    token: "tok",
    inviteeEmail: null,
    memberId: null,
    expiresAt: null,
    revokedAt: null,
    showPrices: false,
    showMembers: false,
    createdAt: new Date("2026-10-01T00:00:00Z"),
    ...overrides,
  };
}

beforeEach(() => {
  selectQueue.length = 0;
  insertQueue.length = 0;
  updateQueue.length = 0;
  deleteQueue.length = 0;
});

afterEach(() => {
  vi.clearAllMocks();
});

// ---------- listUserTrips ----------

describe("listUserTrips", () => {
  it("queries trips for the given user and returns them ordered", async () => {
    const rows = [tripFixture({ id: "t-a" }), tripFixture({ id: "t-b" })];
    queueSelect(rows);

    const out = await listUserTrips(USER_ID);

    expect(out).toEqual(rows);
    expect(dbMock.select).toHaveBeenCalledOnce();
  });

  it("returns an empty list when the user has no trips", async () => {
    queueSelect([]);
    await expect(listUserTrips(USER_ID)).resolves.toEqual([]);
  });
});

// ---------- getTripWithRelations ----------

describe("getTripWithRelations", () => {
  it("returns null when the trip is not found / belongs to another user", async () => {
    queueSelect([]); // trip lookup misses
    const out = await getTripWithRelations("missing", USER_ID);
    expect(out).toBeNull();
  });

  it("hands over nothing of another user's trip, though its rows came back beside the lookup", async () => {
    const tripId = "trip-of-somebody-else";
    queueSelect([]); // not this user's
    queueSelect([itemRow({ id: "i-1", tripId, title: "Their hotel" })]);
    queueSelect([{ id: "p-1", tripId, url: "https://x/y.jpg" }]);

    await expect(getTripWithRelations(tripId, USER_ID)).resolves.toBeNull();
  });

  it("returns the trip with items, photos, and shares stitched together", async () => {
    // Use a unique trip id so React's per-request cache doesn't hit the "null"
    // result from the previous test.
    const tripId = "trip-with-relations-1";
    const trip = tripFixture({ id: tripId });
    const items = [{ id: "i-1", tripId, title: "Hotel", category: "lodging" }];
    const photos = [{ id: "p-1", tripId, url: "https://x/y.jpg" }];
    const shares = [{ id: "s-1", tripId, token: "abc" }];
    const stops = [{ id: "st-1", itemId: "i-1", dayNumber: 1, place: "At sea" }];
    const members = [
      { id: "m-1", name: "Ana", email: null, sharePercent: null, discountPercent: null },
    ];

    queueSelect([trip]);
    queueSelect(items);
    queueSelect(photos);
    queueSelect(shares);
    queueSelect(stops);
    queueSelect(members);

    const out = await getTripWithRelations(tripId, USER_ID);

    expect(out).not.toBeNull();
    expect(out?.id).toBe(tripId);
    expect(out?.photos).toEqual(photos);
    expect(out?.shares).toEqual(shares);
    // Each item carries its own stops, attached from the single stops query
    // rather than one query per item.
    expect(out?.items).toEqual([
      { ...items[0], stops, photos: [], payerIds: [], attendeeIds: [], discounts: {} },
    ]);
    expect(out?.members).toEqual(members);
    // 1 for the trip + 9 for its relations, all in one round. The count is the
    // point: every relation is one query for the whole trip, so adding a
    // relation must not add a query per row.
    expect(dbMock.select).toHaveBeenCalledTimes(10);
  });
});

// ---------- listTripProgress ----------

describe("listTripProgress", () => {
  const TRIP_A = "progress-a";
  const TRIP_B = "progress-b";
  const itemsA = [
    itemRow({ id: "a-hotel", tripId: TRIP_A, price: "300", priceUnit: "total" }),
    itemRow({ id: "a-flight", tripId: TRIP_A, price: "100", priceMax: "150", priceUnit: "per_person" }),
  ];
  const itemsB = [itemRow({ id: "b-idea", tripId: TRIP_B, price: null })];
  const membersA = [
    { id: "m-ana", name: "Ana", email: null, sharePercent: null, discountPercent: null },
    { id: "m-bo", name: "Bo", email: null, sharePercent: "40", discountPercent: "50" },
  ];
  const paymentsA = [
    { id: "c-1", tripId: TRIP_A, amount: "100", currency: null, exchangeRate: null },
    { id: "c-2", tripId: TRIP_A, amount: "50", currency: "EUR", exchangeRate: "1.1" },
  ];
  const payersA = [{ itemId: "a-hotel", memberId: "m-ana" }];
  const attendeesA = [{ itemId: "a-flight", memberId: "m-ana" }];
  const discountsA = [{ itemId: "a-flight", memberId: "m-ana", percent: "10" }];

  it("returns nothing without a query per relation when no trip is ahead", async () => {
    queueSelect([]);
    await expect(listTripProgress(USER_ID, "2026-01-01")).resolves.toEqual({});
    expect(dbMock.select).toHaveBeenCalledOnce();
  });

  it("reads every trip ahead in one query per relation and prices it as its page does", async () => {
    queueSelect([{ id: TRIP_A }, { id: TRIP_B }]);
    queueSelect([...itemsA, ...itemsB]);
    queueSelect(membersA.map((m) => ({ ...m, tripId: TRIP_A })));
    queueSelect(paymentsA);
    queueSelect(payersA);
    queueSelect(attendeesA);
    queueSelect(discountsA);

    const progress = await listTripProgress(USER_ID, "2026-01-01");
    // 1 for the ids + 6 relations, however many trips there are.
    expect(dbMock.select).toHaveBeenCalledTimes(7);
    // A trip with nothing priced has nothing to track.
    expect(Object.keys(progress)).toEqual([TRIP_A]);

    vi.clearAllMocks();
    queueSelect([tripFixture({ id: TRIP_A })]);
    queueSelect(itemsA);
    queueSelect([]);
    queueSelect([]);
    queueSelect([]);
    queueSelect(membersA);
    queueSelect(paymentsA);
    queueSelect(payersA);
    queueSelect(attendeesA);
    queueSelect(discountsA);
    const page = await getTripWithRelations(TRIP_A, USER_ID);
    expect(page).not.toBeNull();
    const cost = tripCost(page!.items, Math.max(1, page!.members.length));
    const paid = page!.contributions.reduce((sum, c) => sum + paidAmount(c), 0);

    expect(progress[TRIP_A]).toEqual({ low: cost.low, high: cost.high, paid });
    expect(paid).toBeCloseTo(155);
    expect(cost.low).toBeLessThan(400);
  });
});

// ---------- createTrip ----------

describe("createTrip", () => {
  it("inserts a row and returns the new trip", async () => {
    const created = tripFixture({ id: "new-trip" });
    queueInsert([created]);

    const out = await createTrip(USER_ID, {
      title: "Paris",
      destination: "France",
      startDate: "2026-07-01",
      endDate: "2026-07-08",
      currency: "USD",
      color: "var(--chart-1)",
    } as unknown as Parameters<typeof createTrip>[1]);

    expect(out).toEqual(created);
    expect(dbMock.insert).toHaveBeenCalledOnce();
  });
});

// ---------- updateTrip ----------

describe("updateTrip", () => {
  it("updates the trip after verifying ownership", async () => {
    queueSelect([{ userId: USER_ID }]); // ensureTripOwnership
    const updated = tripFixture({ title: "Updated" });
    queueUpdate([updated]);

    const out = await updateTrip(USER_ID, {
      id: TRIP_ID,
      title: "Updated",
      startDate: "2026-06-01",
      endDate: "2026-06-10",
      currency: "USD",
      color: "var(--chart-1)",
    } as unknown as Parameters<typeof updateTrip>[1]);

    expect(out).toEqual(updated);
    expect(dbMock.update).toHaveBeenCalledOnce();
  });

  it("throws Trip not found when the trip belongs to another user", async () => {
    queueSelect([{ userId: OTHER_USER_ID }]);

    await expect(
      updateTrip(USER_ID, {
        id: TRIP_ID,
        title: "Hacked",
        startDate: "2026-06-01",
        currency: "USD",
        color: "var(--chart-1)",
      } as unknown as Parameters<typeof updateTrip>[1])
    ).rejects.toThrow("Trip not found");
    expect(dbMock.update).not.toHaveBeenCalled();
  });
});

// ---------- deleteTrip ----------

describe("deleteTrip", () => {
  it("deletes the trip after ownership check", async () => {
    queueSelect([{ userId: USER_ID }]);
    queueDelete([]);

    await deleteTrip(USER_ID, TRIP_ID);

    expect(dbMock.delete).toHaveBeenCalledOnce();
  });

  it("throws when the trip is not owned by the user", async () => {
    queueSelect([]); // no row at all → not found

    await expect(deleteTrip(USER_ID, TRIP_ID)).rejects.toThrow("Trip not found");
    expect(dbMock.delete).not.toHaveBeenCalled();
  });
});

// ---------- trip items ----------

describe("addTripItem", () => {
  it("inserts the item under the trip after ownership check", async () => {
    queueSelect([{ userId: USER_ID }]);
    const item = { id: "i-new", tripId: TRIP_ID, title: "Sushi", category: "food" };
    queueInsert([item]);

    const out = await addTripItem(USER_ID, TRIP_ID, {
      title: "Sushi",
      category: "food",
    } as unknown as Parameters<typeof addTripItem>[2]);

    expect(out).toEqual(item);
    expect(dbMock.insert).toHaveBeenCalledOnce();
  });

  it("rejects when the trip is not owned by the user", async () => {
    queueSelect([{ userId: OTHER_USER_ID }]);
    await expect(
      addTripItem(USER_ID, TRIP_ID, {
        title: "x",
        category: "food",
      } as unknown as Parameters<typeof addTripItem>[2])
    ).rejects.toThrow("Trip not found");
    expect(dbMock.insert).not.toHaveBeenCalled();
  });
});

describe("an item priced in another currency", () => {
  const input = (over: Record<string, unknown>): Parameters<typeof addTripItem>[2] =>
    ({ title: "Pass", category: "activity", price: "100.00", ...over }) as unknown as Parameters<typeof addTripItem>[2];

  it("moves the trip's other rows in that currency to the rate it is saved with", async () => {
    queueSelect([{ userId: USER_ID }]);
    queueSelect([{ currency: "USD" }]);
    queueUpdate([]);
    queueUpdate([]);
    queueInsert([{ id: "i-new" }]);

    await addTripItem(USER_ID, TRIP_ID, input({ currency: "EUR", exchangeRate: "1.07" }));

    // The trip's items and its payments, before the item itself is written.
    expect(dbMock.update).toHaveBeenCalledTimes(2);
    expect(dbMock.insert).toHaveBeenCalledOnce();
  });

  it("is plain when the currency named is the trip's own", async () => {
    queueSelect([{ userId: USER_ID }]);
    queueSelect([{ currency: "USD" }]);
    queueInsert([{ id: "i-new" }]);

    await addTripItem(USER_ID, TRIP_ID, input({ currency: "USD", exchangeRate: "1" }));

    expect(dbMock.update).not.toHaveBeenCalled();
  });

  it("refuses a currency that comes with no rate", async () => {
    queueSelect([{ userId: USER_ID }]);

    await expect(addTripItem(USER_ID, TRIP_ID, input({ currency: "EUR" }))).rejects.toThrow(
      "Say what one EUR is worth"
    );
    expect(dbMock.insert).not.toHaveBeenCalled();
  });
});

describe("updateTripItem", () => {
  it("updates the item scoped to the trip after ownership check", async () => {
    queueSelect([{ userId: USER_ID }]);
    const updated = { id: "i-1", tripId: TRIP_ID, title: "Ramen" };
    queueUpdate([updated]);

    const out = await updateTripItem(USER_ID, TRIP_ID, {
      id: "i-1",
      title: "Ramen",
      category: "food",
    } as unknown as Parameters<typeof updateTripItem>[2]);

    expect(out).toEqual(updated);
    expect(dbMock.update).toHaveBeenCalledOnce();
  });
});

describe("reorderTripItems", () => {
  it("renumbers the day in one update, after the ownership check", async () => {
    queueSelect([{ userId: USER_ID }]);
    queueUpdate([]);

    await reorderTripItems(USER_ID, TRIP_ID, { itemIds: ["i-2", "i-1"] });

    expect(dbMock.update).toHaveBeenCalledOnce();
  });

  it("writes nothing on somebody else's trip", async () => {
    queueSelect([{ userId: "someone-else" }]);

    await expect(reorderTripItems(USER_ID, TRIP_ID, { itemIds: ["i-1"] })).rejects.toThrow();
    expect(dbMock.update).not.toHaveBeenCalled();
  });
});

describe("deleteTripItem", () => {
  it("deletes the item after ownership check", async () => {
    queueSelect([{ userId: USER_ID }]);
    queueDelete([]);

    await deleteTripItem(USER_ID, TRIP_ID, "i-1");

    expect(dbMock.delete).toHaveBeenCalledOnce();
  });
});

// ---------- trip photos ----------

describe("addTripPhoto", () => {
  it("inserts the photo after ownership check", async () => {
    queueSelect([{ userId: USER_ID }]);
    const photo = { id: "p-new", tripId: TRIP_ID, url: "https://x/y.jpg", source: "url" };
    queueInsert([photo]);

    const out = await addTripPhoto(USER_ID, TRIP_ID, {
      url: "https://x/y.jpg",
      source: "url",
    } as unknown as Parameters<typeof addTripPhoto>[2]);

    expect(out).toEqual(photo);
    expect(dbMock.insert).toHaveBeenCalledOnce();
  });

  it("refuses an item that is not on this trip", async () => {
    queueSelect([{ userId: USER_ID }]);
    queueSelect([]);

    await expect(
      addTripPhoto(USER_ID, TRIP_ID, {
        url: "https://x/y.jpg",
        source: "url",
        itemId: "item-of-another-trip",
      } as unknown as Parameters<typeof addTripPhoto>[2])
    ).rejects.toThrow("Item not found");
    expect(dbMock.insert).not.toHaveBeenCalled();
  });
});

describe("listUploadedPhotoPaths", () => {
  it("returns the storage keys of the trip's uploads", async () => {
    queueSelect([{ userId: USER_ID }]);
    queueSelect([{ storagePath: "u/t/a.jpg" }, { storagePath: null }]);

    await expect(listUploadedPhotoPaths(USER_ID, TRIP_ID)).resolves.toEqual(["u/t/a.jpg"]);
  });
});

describe("deleteTripPhoto", () => {
  it("returns the removed row when a photo is deleted", async () => {
    queueSelect([{ userId: USER_ID }]);
    const removed = { id: "p-1", tripId: TRIP_ID, url: "https://x/y.jpg" };
    queueDelete([removed]);

    const out = await deleteTripPhoto(USER_ID, TRIP_ID, "p-1");

    expect(out).toEqual(removed);
  });

  it("returns null when the photo did not exist (no rows returned)", async () => {
    queueSelect([{ userId: USER_ID }]);
    queueDelete([]);

    const out = await deleteTripPhoto(USER_ID, TRIP_ID, "missing");
    expect(out).toBeNull();
  });
});

// ---------- shares ----------

describe("createTripShare", () => {
  it("inserts a share with a generated token after ownership check", async () => {
    queueSelect([{ userId: USER_ID }]);
    const inserted = {
      id: "s-new",
      tripId: TRIP_ID,
      token: "generated",
      inviteeEmail: null,
      expiresAt: null,
      revokedAt: null,
      createdAt: new Date(),
    };
    queueInsert([inserted]);

    const out = await createTripShare(USER_ID, TRIP_ID, {
      inviteeEmail: null,
      expiresAt: null,
    } as unknown as Parameters<typeof createTripShare>[2]);

    expect(out).toEqual(inserted);

    // Inspect the values payload to verify a non-empty base64url-ish token
    // was generated by the service (we don't mock node:crypto — real entropy
    // is fine for the assertion).
    const insertCallReturn = dbMock.insert.mock.results[0]?.value as unknown as {
      values: { mock: { calls: unknown[][] } };
    };
    const payload = insertCallReturn.values.mock.calls[0][0] as { token: string };
    expect(typeof payload.token).toBe("string");
    expect(payload.token.length).toBeGreaterThan(20);
  });
});

describe("createTripShare — scoped to one traveller", () => {
  it("refuses a traveller who belongs to somebody else's trip", async () => {
    // The foreign key proves the member row exists; it says nothing about
    // which trip it is on. Without this check a member id lifted from another
    // trip would be accepted and the link would resolve against it.
    queueSelect([{ userId: USER_ID }]); // ownership
    queueSelect([]); // membership lookup finds nothing on THIS trip

    await expect(
      createTripShare(USER_ID, TRIP_ID, {
        memberId: "11111111-1111-1111-1111-111111111111",
      } as unknown as Parameters<typeof createTripShare>[2])
    ).rejects.toThrow(/not found on this trip/i);

    expect(dbMock.insert).not.toHaveBeenCalled();
  });

  it("carries prices when it is scoped, and hides them when it is not", async () => {
    // A link that names one traveller exists to show that traveller their own
    // bill. Inheriting the cautious default would hide the only thing the
    // scoping was for.
    queueSelect([{ userId: USER_ID }]);
    queueSelect([{ id: "m1" }]);
    queueInsert([{ id: "s1" }]);

    await createTripShare(USER_ID, TRIP_ID, {
      memberId: "m1",
    } as unknown as Parameters<typeof createTripShare>[2]);

    const call = dbMock.insert.mock.results[0]?.value as unknown as {
      values: { mock: { calls: unknown[][] } };
    };
    const payload = call.values.mock.calls[0][0] as {
      memberId: string | null;
      showPrices: boolean;
    };
    expect(payload).toMatchObject({ memberId: "m1", showPrices: true });
  });

  it("leaves an unscoped link with prices hidden", async () => {
    queueSelect([{ userId: USER_ID }]);
    queueInsert([{ id: "s2" }]);

    await createTripShare(USER_ID, TRIP_ID, {
      inviteeEmail: null,
    } as unknown as Parameters<typeof createTripShare>[2]);

    const call = dbMock.insert.mock.results[0]?.value as unknown as {
      values: { mock: { calls: unknown[][] } };
    };
    const payload = call.values.mock.calls[0][0] as {
      memberId: string | null;
      showPrices: boolean;
    };
    expect(payload).toMatchObject({ memberId: null, showPrices: false });
  });
});

describe("revokeTripShare", () => {
  it("sets revokedAt on the share after ownership check", async () => {
    queueSelect([{ userId: USER_ID }]);
    queueUpdate([]);

    await revokeTripShare(USER_ID, TRIP_ID, "s-1");

    expect(dbMock.update).toHaveBeenCalledOnce();
    // Confirm the set payload included a revokedAt Date.
    const updateReturn = dbMock.update.mock.results[0]?.value as unknown as {
      set: { mock: { calls: unknown[][] } };
    };
    const payload = updateReturn.set.mock.calls[0][0] as { revokedAt: Date };
    expect(payload.revokedAt).toBeInstanceOf(Date);
  });
});

describe("deleteTripShare", () => {
  it("deletes the share after ownership check", async () => {
    queueSelect([{ userId: USER_ID }]);
    queueDelete([]);

    await deleteTripShare(USER_ID, TRIP_ID, "s-1");

    expect(dbMock.delete).toHaveBeenCalledOnce();
  });
});

describe("updateTripShareExpiry", () => {
  type UpdateChain = {
    set: { mock: { calls: unknown[][] } };
    where: { mock: { calls: unknown[][] } };
  };
  const lastUpdate = (): UpdateChain =>
    dbMock.update.mock.results[0]?.value as unknown as UpdateChain;

  it("sets expires_at and nothing else, on a live share of this trip", async () => {
    const expiresAt = new Date("2027-01-17T07:59:59.999Z");
    queueSelect([{ userId: USER_ID }]); // ensureTripOwnership
    queueUpdate([shareRow({ expiresAt })]);

    const out = await updateTripShareExpiry(USER_ID, TRIP_ID, { shareId: "s-1", expiresAt });

    expect(out).toEqual(shareRow({ expiresAt }));
    // Not the token, the scope, what it shows or whether it is revoked.
    expect(lastUpdate().set.mock.calls[0][0]).toEqual({ expiresAt });

    // The share has to be this one, on this trip, and not revoked: an edit to
    // a revoked link's expiry must not reopen it.
    const where = new PgDialect().sqlToQuery(lastUpdate().where.mock.calls[0][0] as SQL);
    expect(where.sql).toContain('"trip_shares"."id" = $1');
    expect(where.sql).toContain('"trip_shares"."trip_id" = $2');
    expect(where.sql).toContain('"trip_shares"."revoked_at" is null');
    expect(where.params).toEqual(["s-1", TRIP_ID]);
  });

  it("clears the expiry for a link that should never expire", async () => {
    queueSelect([{ userId: USER_ID }]);
    queueUpdate([shareRow({ expiresAt: null })]);

    await updateTripShareExpiry(USER_ID, TRIP_ID, { shareId: "s-1", expiresAt: null });

    expect(lastUpdate().set.mock.calls[0][0]).toEqual({ expiresAt: null });
  });

  it("returns null when no live share matched — revoked, or another trip's", async () => {
    queueSelect([{ userId: USER_ID }]);
    queueUpdate([]);

    await expect(
      updateTripShareExpiry(USER_ID, TRIP_ID, {
        shareId: "s-revoked",
        expiresAt: new Date("2027-01-01T00:00:00Z"),
      })
    ).resolves.toBeNull();
  });

  it("touches nothing on a trip the user does not own", async () => {
    queueSelect([{ userId: OTHER_USER_ID }]);

    await expect(
      updateTripShareExpiry(USER_ID, TRIP_ID, { shareId: "s-1", expiresAt: null })
    ).rejects.toThrow("Trip not found");
    expect(dbMock.update).not.toHaveBeenCalled();
  });
});

// ---------- getPublicTripByToken ----------

describe("getPublicTripByToken", () => {
  it("returns the trip view for a valid, unrevoked, unexpired token", async () => {
    const share = shareRow();
    const trip = tripFixture();
    const items = [itemRow()];
    const photos = [{ id: "p-1", tripId: TRIP_ID, url: "https://x/y.jpg" }];

    queueSelect([{ share, trip }]); // the link and its trip, in one lookup
    queueSelect(items); // items
    queueSelect(photos); // photos
    queueSelect([]); // stops
    queueSelect([]); // payers
    queueSelect([]); // attendees

    const out = await getPublicTripByToken("tok");

    expect(out).not.toBeNull();
    expect(out?.share).toEqual(share);
    expect(out?.trip).toEqual(trip);
    // Items carry their stops: a cruise's ports are half of what its row
    // says, and a link that hides them shows a booking, not a journey.
    // Exactly these fields and no others. No `payerIds` / `attendeeIds`:
    // those are trip_members UUIDs and a public link is unauthenticated. No
    // raw prices either — the figure, when a link may show one, is `cost`.
    expect(out?.items).toEqual([
      {
        id: "i-1",
        title: "Hotel",
        category: "lodging",
        link: "https://example.com/booking",
        videoUrl: null,
        fromCode: null,
        toCode: null,
        roundTrip: false,
        scheduledOn: "2026-06-02",
        endsOn: null,
        stops: [],
        photos: [],
        cost: null,
        rate: null,
        notes: null,
      },
    ]);
    expect(out?.photos).toEqual(photos);
  });

  it("hands a link without prices no figure, no note and nothing to work one out from", async () => {
    // `showPrices` once gated only what the page drew. The rows went to the
    // browser whole, so View Source on a link made "without prices" — the
    // default for a whole-trip link — still read every price and note.
    queueSelect([{ share: shareRow({ showPrices: false }), trip: tripFixture() }]);
    queueSelect([
      itemRow({
        id: "i-1", title: "SJO ⇄ MCO", category: "flight",
        price: "613.47", priceMax: "829.31", notes: "Seat 14C, ref QX7RTA",
      }),
      itemRow({
        id: "i-2", title: "Hotel", price: "141.29", priceUnit: "per_night",
        scheduledOn: "2026-06-02", endsOn: "2026-06-05",
      }),
    ]);
    queueSelect([]); // photos
    queueSelect([]); // stops
    queueSelect([{ itemId: "i-1", memberId: "jason" }]); // payers
    queueSelect([{ itemId: "i-1", memberId: "jason" }]); // attendees

    const out = await getPublicTripByToken("tok");

    expect(out?.items).toHaveLength(2);
    for (const item of out!.items) {
      expect(item).not.toHaveProperty("price");
      expect(item).not.toHaveProperty("priceMax");
      expect(item).not.toHaveProperty("payerIds");
      expect(item).not.toHaveProperty("attendeeIds");
      expect(item.cost).toBeNull();
      expect(item.rate).toBeNull();
      expect(item.notes).toBeNull();
    }
    expect(out?.scope).toBeNull();
    // What View Source showed: none of it is anywhere in the view.
    const payload = JSON.stringify(out);
    for (const hidden of ["613.47", "829.31", "141.29", "per_night", "QX7RTA", "jason"]) {
      expect(payload).not.toContain(hidden);
    }
    // Nothing to size, so the party is not even counted.
    expect(dbMock.$count).not.toHaveBeenCalled();
  });

  it("gives a traveller's link without prices their items and none of the money", async () => {
    queueSelect([{ share: shareRow({ memberId: "bruno", showPrices: false }), trip: tripFixture() }]);
    queueSelect([
      itemRow({ id: "i-1", title: "Jason's flight", price: "613.47" }),
      itemRow({ id: "i-2", title: "Festival", price: "829.31", notes: "Wristbands at gate B" }),
    ]);
    queueSelect([]); // photos
    queueSelect([]); // stops
    queueSelect([]); // payers
    queueSelect([{ itemId: "i-1", memberId: "jason" }]); // attendees

    const out = await getPublicTripByToken("tok");

    // Still his trip: the flight he is not on is not on his page.
    expect(out?.items.map((i) => i.title)).toEqual(["Festival"]);
    expect(out?.items[0].cost).toBeNull();
    expect(out?.items[0].notes).toBeNull();
    // The scope is a bill, and this link shows none — so it is never built,
    // and the members and payments behind it are never read.
    expect(out?.scope).toBeNull();
    expect(dbMock.select).toHaveBeenCalledTimes(6);
    expect(JSON.stringify(out)).not.toMatch(/829\.31|Wristbands/);
  });

  it("prices a whole-trip link as the planner does, with the arithmetic behind each figure", async () => {
    queueSelect([{ share: shareRow({ showPrices: true }), trip: tripFixture() }]);
    queueSelect([
      itemRow({
        id: "i-1", title: "SJO ⇄ MCO", category: "flight",
        price: "600.00", priceMax: "800.00", notes: "Seat 14C",
      }),
      itemRow({
        id: "i-2", title: "Hotel", price: "120.00", priceMax: "150.00",
        priceUnit: "per_night", scheduledOn: "2026-06-02", endsOn: "2026-06-05",
      }),
      itemRow({
        id: "i-3", title: "Star of the Seas", category: "cruise",
        price: "1900.00", priceUnit: "per_person",
      }),
      itemRow({ id: "i-4", title: "Seaplane", price: "250.00", priceUnit: "per_person" }),
      itemRow({ id: "i-5", title: "Dinner" }),
    ]);
    queueSelect([]); // photos
    queueSelect([]); // stops
    queueSelect([]); // payers
    queueSelect([
      { itemId: "i-4", memberId: "jason" },
      { itemId: "i-4", memberId: "bruno" },
    ]); // attendees
    // Three travellers. Only the count is read, never who they are.
    dbMock.$count.mockResolvedValueOnce(3);

    const out = await getPublicTripByToken("tok");

    expect(out?.items.map((i) => [i.title, i.cost, i.rate])).toEqual([
      // A plain total has no arithmetic to show.
      ["SJO ⇄ MCO", { low: 600, high: 800 }, null],
      // Three nights, not one: the unit is applied before the figure leaves.
      ["Hotel", { low: 360, high: 450 },
        { low: 120, high: 150, unit: "per_night", times: 3 }],
      // A fare for everybody is one fare per traveller, as on the planner's
      // banner — counting it once made the trip look cheaper than it is.
      ["Star of the Seas", { low: 5700, high: 5700 },
        { low: 1900, high: 1900, unit: "per_person", times: 3 }],
      // A fare for two is two fares, whoever else is going.
      ["Seaplane", { low: 500, high: 500 },
        { low: 250, high: 250, unit: "per_person", times: 2 }],
      // Unpriced is no figure, not $0.
      ["Dinner", null, null],
    ]);
    expect(out?.items[0].notes).toBe("Seat 14C");
    expect(out?.scope).toBeNull();
    expect(dbMock.$count).toHaveBeenCalledOnce();
    expect(JSON.stringify(out)).not.toMatch(/jason|bruno/);
  });

  it("hands a scoped link one traveller's figures and nobody else's", async () => {
    // The whole point of scoping. Every member is needed to work out the
    // split — their count sets the party size — but only the named
    // traveller's numbers may leave the server. Filtering in the browser
    // would put the others in the payload of a link created to hide them.
    const share = {
      id: "s-1", tripId: TRIP_ID, token: "tok", revokedAt: null, expiresAt: null,
      inviteeEmail: null, memberId: "bruno", showPrices: true, createdAt: new Date(),
    };
    const items = [
      { id: "i-1", tripId: TRIP_ID, title: "Flight", price: "600.00",
        priceMax: "800.00", priceUnit: "total", scheduledOn: null, endsOn: null },
    ];

    queueSelect([{ share, trip: tripFixture() }]);
    // One round: items, photos, members, payments. The scope reuses the items
    // already fetched rather than querying them a second time.
    queueSelect(items);
    queueSelect([]); // photos
    queueSelect([]); // stops
    queueSelect([]); // payers
    queueSelect([]); // attendees
    queueSelect([
      { id: "jason", name: "Jason Hume", sharePercent: null },
      { id: "bruno", name: "Bruno Fabián", sharePercent: null },
    ]);
    queueSelect([{ amount: "300.00" }]);

    const out = await getPublicTripByToken("tok");

    expect(out?.scope).toEqual({
      memberName: "Bruno Fabián",
      owedLow: 300,
      owedHigh: 400,
      paid: 300,
    });
    // His half, on the item — and not the fare itself, which is Jason's half
    // as well.
    expect(out?.items[0].cost).toEqual({ low: 300, high: 400 });
    // No arithmetic either: the fare per unit is the fare everybody splits.
    expect(out?.items[0].rate).toBeNull();
    expect(out?.items[0]).not.toHaveProperty("price");
    expect(JSON.stringify(out?.items)).not.toMatch(/600|800/);
    // Jason is nowhere in what crosses the boundary.
    expect(JSON.stringify(out)).not.toContain("Jason");
    // The scope reuses the items already in hand rather than querying them a
    // second time. Counting the selects is what keeps a second round trip
    // from creeping back in behind the first. Two of them are the trip's
    // discounts, read in that same round.
    expect(dbMock.select).toHaveBeenCalledTimes(10);
  });

  it("carries no prices or notes on a link that hides prices", async () => {
    // The page hid them, but the items were serialised to the client
    // calendar with price, range, notes and cost — readable in the source.
    queueSelect([
      { share: { id: "s-1", tripId: TRIP_ID, token: "tok", revokedAt: null, expiresAt: null,
        inviteeEmail: null, memberId: null, showPrices: false, createdAt: new Date() }, trip: tripFixture() },
    ]);
    queueSelect([
      { id: "hotel", tripId: TRIP_ID, title: "Hotel", price: "180", priceMax: "220",
        priceUnit: "per_night", notes: "Door code 4412", scheduledOn: "2026-11-02",
        endsOn: "2026-11-07" },
    ]);
    queueSelect([]); // photos
    queueSelect([]); // stops
    queueSelect([]); // payers
    queueSelect([]); // attendees

    const out = await getPublicTripByToken("tok");
    const payload = JSON.stringify(out?.items);
    expect(payload).not.toContain("180");
    expect(payload).not.toContain("220");
    expect(payload).not.toContain("Door code");
    // Not even the keys: the item is built field by field (`toPublicItem`).
    expect(out?.items[0]).not.toHaveProperty("price");
    expect(out?.items[0]).not.toHaveProperty("priceMax");
    expect(out?.items[0]).toMatchObject({ notes: null, cost: null, rate: null });
  });

  it("leaves an unscoped link with no traveller attached", async () => {
    queueSelect([
      { share: { id: "s-1", tripId: TRIP_ID, token: "tok", revokedAt: null, expiresAt: null,
        inviteeEmail: null, memberId: null, showPrices: false, createdAt: new Date() }, trip: tripFixture() },
    ]);
    queueSelect([]); // items
    queueSelect([]); // photos
    queueSelect([]); // stops
    queueSelect([]); // payers
    queueSelect([]); // attendees

    const out = await getPublicTripByToken("tok");
    expect(out?.scope).toBeNull();
  });

  it("falls back to the whole trip when the scoped traveller is gone", async () => {
    // The column is ON DELETE SET NULL so this is nearly unreachable, but a
    // link that quietly reports somebody else's bill would be far worse than
    // one that widens.
    queueSelect([
      { share: { id: "s-1", tripId: TRIP_ID, token: "tok", revokedAt: null, expiresAt: null,
        inviteeEmail: null, memberId: "ghost", showPrices: true, createdAt: new Date() }, trip: tripFixture() },
    ]);
    queueSelect([]); // items
    queueSelect([]); // photos
    queueSelect([]); // stops
    queueSelect([]); // payers
    queueSelect([]); // attendees
    queueSelect([{ id: "jason", name: "Jason Hume", sharePercent: null }]);
    queueSelect([]); // payments

    const out = await getPublicTripByToken("tok");
    expect(out?.scope).toBeNull();
  });

  it("returns null when the token does not resolve to a share (or it's revoked)", async () => {
    // The service's WHERE clause filters revoked shares out at the SQL level,
    // so the resolved row set will simply be empty in that case. We model both
    // "token not found" and "revoked" the same way here.
    queueSelect([]);

    const out = await getPublicTripByToken("revoked-or-unknown");
    expect(out).toBeNull();
  });

  it("returns null when the share has expired", async () => {
    const expired = {
      id: "s-1",
      tripId: TRIP_ID,
      token: "tok",
      revokedAt: null,
      expiresAt: new Date(Date.now() - 60_000), // 1 minute ago
      inviteeEmail: null,
      createdAt: new Date(),
    };
    queueSelect([{ share: expired, trip: tripFixture() }]);

    const out = await getPublicTripByToken("tok");
    expect(out).toBeNull();
    // Refused on the link alone: nothing of the trip is read for it.
    expect(dbMock.select).toHaveBeenCalledOnce();
  });
});

// ---------- addTripContribution ----------

describe("addTripContribution", () => {
  const MEMBER_ID = "00000000-0000-4000-8000-0000000000c1";

  it("dates an undated payment on the reader's day, not the server's", async () => {
    // 20:00 on Dec 2 in Costa Rica: the server's clock already reads Dec 3.
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-03T02:00:00Z"));
    queueSelect([{ id: TRIP_ID, userId: USER_ID }]);
    queueSelect([{ id: MEMBER_ID }]);
    insertQueue.push([{ id: "p-1" }]);

    await addTripContribution(USER_ID, TRIP_ID, { memberId: MEMBER_ID, amount: "50.00" }, "2026-12-02");

    const insert = vi.mocked(db.insert).mock.results.at(-1)?.value as { values: ReturnType<typeof vi.fn> };
    expect(insert.values.mock.calls[0][0]).toMatchObject({ paidOn: "2026-12-02" });
    vi.useRealTimers();
  });

  it("keeps the day the payment was made on", async () => {
    queueSelect([{ id: TRIP_ID, userId: USER_ID }]);
    queueSelect([{ id: MEMBER_ID }]);
    insertQueue.push([{ id: "p-1" }]);

    await addTripContribution(
      USER_ID,
      TRIP_ID,
      { memberId: MEMBER_ID, amount: "50.00", paidOn: "2026-11-20" },
      "2026-12-02"
    );

    const insert = vi.mocked(db.insert).mock.results.at(-1)?.value as { values: ReturnType<typeof vi.fn> };
    expect(insert.values.mock.calls[0][0]).toMatchObject({ paidOn: "2026-11-20" });
  });
});

// ---------- getDashboardTravelSummary ----------

describe("getDashboardTravelSummary", () => {
  it("returns empty totals when the user has no trips", async () => {
    queueSelect([]);

    const out = await getDashboardTravelSummary(USER_ID, "2026-06-05");
    expect(out).toEqual({
      totalTrips: 0,
      upcomingCount: 0,
      inProgressCount: 0,
      featured: [],
    });
  });

  it("features two trips at most, each with the next entry of its itinerary", async () => {
    const trip = (id: string, startDate: string, endDate: string): unknown =>
      tripFixture({ id, title: id, startDate, endDate });
    queueSelect([
      trip("past-1", "2026-01-01", "2026-01-05"),
      trip("up-1", "2026-07-01", "2026-07-05"),
      trip("up-2", "2026-08-01", "2026-08-05"),
      trip("up-3", "2026-09-01", "2026-09-05"),
    ]);
    queueSelect([
      { id: "b", title: "Hotel", category: "lodging", price: null, scheduledOn: "2026-07-02", sortOrder: 1 },
      { id: "a", title: "Flight out", category: "flight", price: null, scheduledOn: "2026-07-01", sortOrder: 2 },
      { id: "c", title: "Someday", category: "activity", price: null, scheduledOn: null, sortOrder: 0 },
    ]);

    const out = await getDashboardTravelSummary(USER_ID, "2026-06-05");

    expect(out.featured.map((t) => t.id)).toEqual(["up-1", "up-2"]);
    expect(out.featured[0].next).toEqual({ title: "Flight out", category: "flight", on: "2026-07-01" });
    expect(out.upcomingCount).toBe(3);
  });

  it("skips what is already over when a trip is under way", async () => {
    queueSelect([tripFixture({ id: "ip-1", startDate: "2026-06-01", endDate: "2026-06-10" })]);
    queueSelect([
      { id: "a", title: "Flight out", category: "flight", price: null, scheduledOn: "2026-06-01", endsOn: null, sortOrder: 0 },
      { id: "b", title: "Hotel", category: "lodging", price: null, scheduledOn: "2026-06-01", endsOn: "2026-06-10", sortOrder: 1 },
      { id: "c", title: "Museum", category: "activity", price: null, scheduledOn: "2026-06-07", endsOn: null, sortOrder: 2 },
    ]);

    const out = await getDashboardTravelSummary(USER_ID, "2026-06-05");

    expect(out.featured[0].next).toEqual({ title: "Hotel", category: "lodging", on: "2026-06-01" });
  });

  it("features the in-progress trip, then the next one, and counts its items and travellers", async () => {
    const inProgress = tripFixture({
      id: "ip-1",
      startDate: "2026-06-01",
      endDate: "2026-06-10",
    });
    const upcoming = tripFixture({
      id: "up-1",
      startDate: "2026-07-01",
      endDate: "2026-07-05",
    });
    const past = tripFixture({
      id: "past-1",
      startDate: "2026-01-01",
      endDate: "2026-01-05",
    });
    // Service orders by startDate ASC so the historical trip comes first.
    queueSelect([past, inProgress, upcoming]);
    vi.mocked(db.$count).mockResolvedValueOnce(3);
    queueSelect([{ title: "a" }, { title: "b" }, { title: "c" }, { title: "d" }]);

    const out = await getDashboardTravelSummary(USER_ID, "2026-06-05");

    expect(out.totalTrips).toBe(3);
    expect(out.inProgressCount).toBe(1);
    expect(out.upcomingCount).toBe(1);
    expect(out.featured.map((t) => [t.id, t.state])).toEqual([
      ["ip-1", "in_progress"],
      ["up-1", "upcoming"],
    ]);
    expect(out.featured[0].itemCount).toBe(4);
    expect(out.featured[0].travellers).toBe(3);
  });

  it("reads a trip's state on the reader's day", async () => {
    queueSelect([tripFixture({ id: "t-1", startDate: "2026-10-01", endDate: "2026-10-05" })]);

    // Sep 30 for the reader, whatever the server's clock says: the trip has
    // not started yet.
    const out = await getDashboardTravelSummary(USER_ID, "2026-09-30");

    expect(out.featured).toHaveLength(1);
    expect(out.featured[0].state).toBe("upcoming");
  });

  it("leads with the next upcoming trip and fills the second slot with the latest past one", async () => {
    const upcoming = tripFixture({
      id: "up-1",
      startDate: "2026-07-01",
      endDate: "2026-07-05",
    });
    const past = tripFixture({
      id: "past-1",
      startDate: "2026-01-01",
      endDate: "2026-01-05",
    });
    queueSelect([past, upcoming]);
    queueSelect([]); // no items for the featured trip

    const out = await getDashboardTravelSummary(USER_ID, "2026-05-15");

    expect(out.inProgressCount).toBe(0);
    expect(out.upcomingCount).toBe(1);
    expect(out.featured.map((t) => [t.id, t.state])).toEqual([
      ["up-1", "upcoming"],
      ["past-1", "past"],
    ]);
    expect(out.featured[0].itemCount).toBe(0);
  });

  it("shows the most recent past trips when nothing is upcoming", async () => {
    const older = tripFixture({
      id: "past-old",
      startDate: "2026-01-01",
      endDate: "2026-01-05",
    });
    const newerPast = tripFixture({
      id: "past-new",
      startDate: "2026-03-01",
      endDate: "2026-03-05",
    });
    queueSelect([older, newerPast]);
    queueSelect([]);

    const out = await getDashboardTravelSummary(USER_ID, "2026-05-15");

    expect(out.featured.map((t) => t.id)).toEqual(["past-new", "past-old"]);
    expect(out.featured[0].state).toBe("past");
  });
});
