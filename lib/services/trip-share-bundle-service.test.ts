import { beforeEach, describe, expect, it, vi } from "vitest";

const selectQueue: unknown[][] = [];
const inserted: unknown[] = [];
const updateQueue: unknown[][] = [];

/** A query that answers whatever is next in line, whichever clauses are chained on it. */
function chain(rows: unknown[]): unknown {
  const self: Record<string, unknown> = {};
  for (const step of ["from", "where", "innerJoin", "leftJoin", "orderBy", "set", "returning"]) self[step] = () => self;
  self.then = (resolve: (rows: unknown[]) => unknown) => Promise.resolve(rows).then(resolve);
  return self;
}

vi.mock("@/db", () => ({
  db: {
    select: vi.fn(() => chain(selectQueue.shift() ?? [])),
    insert: vi.fn(() => ({
      values: (rows: Record<string, unknown>[]) => {
        inserted.push(...rows);
        return { returning: async () => rows.map((row, n) => ({ id: `share-${n}`, ...row })) };
      },
    })),
    update: vi.fn(() => chain(updateQueue.shift() ?? [])),
  },
}));

const getPublicTripByToken = vi.fn();
vi.mock("./travel-public-service", () => ({
  getPublicTripByToken: (token: string) => getPublicTripByToken(token),
}));
vi.mock("./travel-service", () => ({ getTripWithRelations: vi.fn() }));

import {
  createTripShareBundle,
  getPublicTripBundle,
  listTripShareBundles,
  revokeTripShareBundle,
} from "./trip-share-bundle-service";

const USER = "user-1";

beforeEach(() => {
  selectQueue.length = 0;
  inserted.length = 0;
  updateQueue.length = 0;
  getPublicTripByToken.mockReset();
});

describe("createTripShareBundle", () => {
  const data = {
    trips: [
      { tripId: "t1", memberId: "m1" },
      { tripId: "t2", memberId: "m2" },
    ],
  };

  it("makes a link on each trip under one token, with the bill a traveller's link carries", async () => {
    selectQueue.push([{ id: "t1" }, { id: "t2" }], [{ id: "m1", tripId: "t1" }, { id: "m2", tripId: "t2" }]);
    const { token, shares } = await createTripShareBundle(USER, data);
    expect(token).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(shares).toHaveLength(2);
    expect(inserted).toEqual([
      expect.objectContaining({ tripId: "t1", memberId: "m1", bundleToken: token, showPrices: true, expiresAt: null }),
      expect.objectContaining({ tripId: "t2", memberId: "m2", bundleToken: token, showPrices: true, expiresAt: null }),
    ]);
    const tokens = new Set([token, ...(inserted as { token: string }[]).map((row) => row.token)]);
    expect(tokens.size).toBe(3);
  });

  it("leaves the money off a traveller's link when the owner asks for the plans alone", async () => {
    selectQueue.push([{ id: "t1" }, { id: "t2" }], [{ id: "m1", tripId: "t1" }, { id: "m2", tripId: "t2" }]);
    await createTripShareBundle(USER, { ...data, showPrices: false });
    expect(inserted).toEqual([
      expect.objectContaining({ memberId: "m1", showPrices: false }),
      expect.objectContaining({ memberId: "m2", showPrices: false }),
    ]);
  });

  it("keeps the money off a link to the trips whole", async () => {
    selectQueue.push([{ id: "t1" }, { id: "t2" }]);
    await createTripShareBundle(USER, { trips: data.trips.map((t) => ({ ...t, memberId: null })) });
    expect(inserted.every((row) => (row as { showPrices: boolean }).showPrices === false)).toBe(true);
  });

  it("refuses a trip that is not the user's, and writes nothing", async () => {
    selectQueue.push([{ id: "t1" }], [{ id: "m1", tripId: "t1" }, { id: "m2", tripId: "t2" }]);
    await expect(createTripShareBundle(USER, data)).rejects.toThrow("Trip not found");
    expect(inserted).toHaveLength(0);
  });

  it("refuses a traveller borrowed from another trip", async () => {
    selectQueue.push([{ id: "t1" }, { id: "t2" }], [{ id: "m1", tripId: "t1" }, { id: "m2", tripId: "t1" }]);
    await expect(createTripShareBundle(USER, data)).rejects.toThrow("Traveller not found on this trip");
    expect(inserted).toHaveLength(0);
  });
});

describe("listTripShareBundles", () => {
  it("groups the links by token, with the soonest expiry, and drops one left on a single trip", async () => {
    const early = new Date("2027-02-01T00:00:00Z");
    const late = new Date("2027-03-01T00:00:00Z");
    const created = new Date("2026-12-01T00:00:00Z");
    selectQueue.push([
      { token: "b1", createdAt: created, expiresAt: late, inviteeEmail: null, memberName: "Bruno", tripId: "t1", title: "Charlotte" },
      { token: "b1", createdAt: created, expiresAt: early, inviteeEmail: null, memberName: "Bruno Díaz", tripId: "t2", title: "Orlando" },
      { token: "b2", createdAt: created, expiresAt: null, inviteeEmail: null, memberName: null, tripId: "t1", title: "Charlotte" },
    ]);
    expect(await listTripShareBundles(USER)).toEqual([
      {
        token: "b1",
        createdAt: created,
        expiresAt: early,
        inviteeEmail: null,
        memberName: "Bruno",
        trips: [
          { tripId: "t1", title: "Charlotte" },
          { tripId: "t2", title: "Orlando" },
        ],
      },
    ]);
  });
});

describe("revokeTripShareBundle", () => {
  it("says which trips it ended a link on", async () => {
    updateQueue.push([{ tripId: "t1" }, { tripId: "t2" }]);
    expect(await revokeTripShareBundle(USER, "b1")).toEqual(["t1", "t2"]);
  });
});

describe("getPublicTripBundle", () => {
  const view = (token: string, title: string, startDate: string, memberName: string | null) => ({
    trip: { title, destination: null, startDate, endDate: null, coverPhotoUrl: null, color: "c", currency: "USD", userId: "secret" },
    share: { token, inviteeEmail: "b@example.com" },
    scope: memberName ? { memberName, owedLow: 10, owedHigh: 10, paid: 0 } : null,
  });

  it("is nothing when no link of it still opens", async () => {
    selectQueue.push([]);
    expect(await getPublicTripBundle("gone")).toBeNull();
  });

  it("lists the trips that still resolve, in date order, and never the owner", async () => {
    selectQueue.push([{ token: "s2" }, { token: "s1" }, { token: "s3" }]);
    getPublicTripByToken.mockImplementation(async (token: string) =>
      token === "s1" ? view("s1", "Charlotte", "2027-02-10", "Bruno") : token === "s2" ? view("s2", "Orlando", "2027-03-05", "Bruno Díaz") : null
    );
    const bundle = await getPublicTripBundle("b1");
    expect(bundle?.memberName).toBe("Bruno");
    expect(bundle?.trips.map((trip) => [trip.token, trip.title])).toEqual([
      ["s1", "Charlotte"],
      ["s2", "Orlando"],
    ]);
    expect(JSON.stringify(bundle)).not.toContain("secret");
  });

  it("names nobody when a trip in it is shown whole", async () => {
    selectQueue.push([{ token: "s1" }, { token: "s2" }]);
    getPublicTripByToken.mockImplementation(async (token: string) =>
      view(token, token, "2027-02-10", token === "s1" ? "Bruno" : null)
    );
    expect((await getPublicTripBundle("b2"))?.memberName).toBeNull();
  });
});
