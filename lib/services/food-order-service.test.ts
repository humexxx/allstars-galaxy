import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const selects: unknown[][] = [];
const updates: unknown[] = [];
const wheres: unknown[] = [];
let claims: unknown[] = [{ id: "row-1" }];

function chain(rows: unknown[]) {
  const c: Record<string, unknown> = {};
  for (const m of ["from", "orderBy", "for"]) c[m] = vi.fn(() => c);
  c.where = vi.fn((w: unknown) => {
    wheres.push(w);
    return c;
  });
  c.returning = vi.fn(() => Promise.resolve(claims));
  c.set = vi.fn((v: unknown) => {
    updates.push(v);
    return c;
  });
  c.then = (ok: (r: unknown[]) => unknown) => Promise.resolve(rows).then(ok);
  return c;
}

vi.mock("@/db", () => ({
  db: {
    select: vi.fn(() => chain(selects.shift() ?? [])),
    update: vi.fn(() => chain([])),
    transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => {
      const { db } = await import("@/db");
      return cb(db);
    }),
  },
}));

vi.mock("@/lib/integrations/papajohns-client", async (actual) => ({
  OrderUnconfirmed: (await actual<typeof import("@/lib/integrations/papajohns-client")>()).OrderUnconfirmed,
  PapaJohnsAuthError: (await actual<typeof import("@/lib/integrations/papajohns-client")>()).PapaJohnsAuthError,
  refreshSession: vi.fn(),
  getPoints: vi.fn(),
  getRewards: vi.fn(),
  getPastOrders: vi.fn(),
  getActiveOrders: vi.fn(),
  getMe: vi.fn(),
  getAddresses: vi.fn(),
  getDeliveryStore: vi.fn(),
  getMenu: vi.fn(),
  priceCart: vi.fn(),
  placeOrder: vi.fn(),
  notifySinpePayment: vi.fn(),
}));

import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";

import { db } from "@/db";
import * as pj from "@/lib/integrations/papajohns-client";
import { Refusal } from "@/lib/errors/refusal";
import { openSecret, sealSecret } from "@/lib/integrations/secret-box";

import {
  getActiveFoodOrder,
  getPastFoodOrders,
  getUsualOrderPoints,
  getFoodOrderSetup,
  getFoodPoints,
  placeFoodOrder,
  quoteFoodOrder,
  readSettings,
  removeFoodFavorite,
  rewardName,
  saveFoodFavorite,
  saveFoodOrderSettings,
} from "./food-order-service";

const USER = "00000000-0000-4000-8000-000000000001";
const KEY = "papa-johns-cr" as const;
const LINES = [{ type: "PizzaVariant" as const, id: 185, quantity: 2 }];
const ADDRESS = {
  id: 7,
  label: "Casa",
  textAddress: "Calle 1, Heredia",
  latitude: 9.99,
  longitude: -84.11,
  commune: "Heredia",
  region: "Costa Rica",
  apartmentDetails: "",
  dispatchNote: "",
};
const STORE = { id: 14, name: "Heredia", deliveryOpen: true, deliveryWaitMinutes: 30, acceptsCash: true, acceptsCardOnDelivery: false, acceptsSinpe: true, phone: "+506 22589999", address: "Plaza Acacia, Heredia", latitude: 9.99, longitude: -84.14, deliveryHours: [] };
const CART = {
  lines: [{ ...LINES[0], name: "Classic Pepperoni", detail: "Medium · Traditional", total: 8980 }],
  subtotal: 8980,
  delivery: 1900,
  discount: 0,
  total: 10880,
  currency: "CRC",
  pointsToEarn: 21,
};

function row(settings: unknown = { addressId: 7, lines: LINES, payment: "cash" }, lastBookedAt: Date | null = null) {
  return {
    id: "row-1",
    userId: USER,
    integrationKey: KEY,
    accountEmail: "j@example.com",
    credentialsSealed: sealSecret(JSON.stringify({ refreshToken: "rt", username: "user-123" })),
    lastBookedAt,
    settings,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

beforeEach(() => {
  vi.stubEnv("INTEGRATIONS_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.mocked(pj.refreshSession).mockResolvedValue({ session: { idToken: "t", email: "j@example.com" }, refreshToken: null });
  vi.mocked(pj.getAddresses).mockResolvedValue([ADDRESS]);
  vi.mocked(pj.getDeliveryStore).mockResolvedValue(STORE);
  vi.mocked(pj.getMenu).mockResolvedValue([]);
  vi.mocked(pj.priceCart).mockResolvedValue(CART);
  vi.mocked(pj.getMe).mockResolvedValue({ name: "Jason", email: "j@example.com", phone: "8888" });
  vi.mocked(pj.placeOrder).mockResolvedValue({ orderId: "991", total: 10880 });
});

afterEach(() => {
  selects.length = 0;
  updates.length = 0;
  wheres.length = 0;
  claims = [{ id: "row-1" }];
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe("readSettings", () => {
  it("keeps valid lines and falls back to an empty cash order", () => {
    expect(readSettings(null)).toEqual({ addressId: null, lines: [], payment: "cash", favorites: [] });
    expect(
      readSettings({ addressId: 3, payment: "card", lines: [...LINES, { type: "Burger", id: 1, quantity: 1 }, { type: "Complement", id: 2, quantity: 0 }] })
    ).toEqual({ addressId: 3, lines: LINES, payment: "card", favorites: [] });
  });
});

describe("getFoodOrderSetup", () => {
  it("renews the stored sign-in and reads the menu of the store that delivers to the saved address", async () => {
    selects.push([row()]);
    const setup = await getFoodOrderSetup(USER, KEY);
    expect(pj.refreshSession).toHaveBeenCalledWith("6qhatnjrkft514c5kl21mldt0s", "rt", "j@example.com");
    expect(pj.getMenu).toHaveBeenCalledWith("https://api.papajohns.cr", 14);
    expect(setup.addresses).toEqual([{ id: 7, label: "Casa", textAddress: "Calle 1, Heredia", latitude: 9.99, longitude: -84.11 }]);
    expect(setup.store).toEqual({
      name: "Heredia",
      open: true,
      waitMinutes: 30,
      cash: true,
      card: false,
      sinpe: true,
      phone: "+506 22589999",
      address: "Plaza Acacia, Heredia",
      latitude: 9.99,
      longitude: -84.14,
      hours: [],
    });
  });

  it("falls back to the first address when none is saved", async () => {
    selects.push([row(null)]);
    expect((await getFoodOrderSetup(USER, KEY)).settings.addressId).toBe(7);
  });

  it("refuses before connecting", async () => {
    selects.push([{ ...row(), credentialsSealed: null }]);
    await expect(getFoodOrderSetup(USER, KEY)).rejects.toThrow(Refusal);
  });

  it("refuses an integration that is not a food order", async () => {
    await expect(getFoodOrderSetup(USER, "mens-barbershop-san-joaquin")).rejects.toThrow(/food orders/);
  });
});

describe("saveFoodOrderSettings", () => {
  it("stores the order on the owner's row", async () => {
    selects.push([row(null)]);
    await saveFoodOrderSettings(USER, { key: KEY, addressId: 7, lines: LINES, payment: "cash" });
    expect(updates[0]).toMatchObject({ settings: { addressId: 7, lines: LINES, payment: "cash" } });
  });
});

describe("quoteFoodOrder", () => {
  it("prices the saved order at the delivering store and sends nothing", async () => {
    selects.push([row()]);
    const quote = await quoteFoodOrder(USER, { key: KEY });
    expect(quote).toMatchObject({ total: 10880, delivery: 1900, storeName: "Heredia", address: "Calle 1, Heredia", payment: "cash" });
    expect(pj.placeOrder).not.toHaveBeenCalled();
  });

  it("refuses an empty order, a vanished address, a closed store and a payment the store does not take", async () => {
    selects.push([row({ addressId: 7, lines: [], payment: "cash" })]);
    await expect(quoteFoodOrder(USER, { key: KEY })).rejects.toThrow(/usual order first/);

    selects.push([row({ addressId: 99, lines: LINES, payment: "cash" })]);
    await expect(quoteFoodOrder(USER, { key: KEY })).rejects.toThrow(/no longer on your/);

    selects.push([row()]);
    vi.mocked(pj.getDeliveryStore).mockResolvedValueOnce({ ...STORE, deliveryOpen: false });
    await expect(quoteFoodOrder(USER, { key: KEY })).rejects.toThrow(/not delivering/);

    selects.push([row({ addressId: 7, lines: LINES, payment: "card" })]);
    await expect(quoteFoodOrder(USER, { key: KEY })).rejects.toThrow(/card machine/);
  });
});

describe("a rotated sign-in", () => {
  it("keeps the new refresh token, sealed, for the next time", async () => {
    selects.push([row()]);
    vi.mocked(pj.refreshSession).mockResolvedValueOnce({ session: { idToken: "t", email: "j@example.com" }, refreshToken: "rt2" });
    await getFoodOrderSetup(USER, KEY);
    const sealed = (updates.find((u) => "credentialsSealed" in (u as object)) as { credentialsSealed: string }).credentialsSealed;
    expect(JSON.parse(openSecret(sealed))).toEqual({ refreshToken: "rt2", username: "user-123" });
  });

  it("writes it only over the sign-in it read, so a disconnect meanwhile is not undone", async () => {
    const read = row();
    selects.push([read]);
    vi.mocked(pj.refreshSession).mockResolvedValueOnce({ session: { idToken: "t", email: "j@example.com" }, refreshToken: "rt2" });
    await getFoodOrderSetup(USER, KEY);
    const update = updates.findIndex((u) => "credentialsSealed" in (u as object));
    // The select that read the row has its own where; the update's is the last one.
    const { sql, params } = new PgDialect().sqlToQuery(wheres.at(-1) as SQL);
    expect(update).toBeGreaterThanOrEqual(0);
    expect(sql).toContain('"credentials_sealed" = $2');
    expect(params).toEqual(["row-1", read.credentialsSealed]);
  });
});

describe("the session token", () => {
  const jwt = (expiresAt: number): string =>
    ["h", Buffer.from(JSON.stringify({ exp: Math.floor(expiresAt / 1000) })).toString("base64url"), "s"].join(".");
  const withSession = (idToken: string, idTokenExpiresAt: number): ReturnType<typeof row> => ({
    ...row(),
    credentialsSealed: sealSecret(JSON.stringify({ refreshToken: "rt", username: "user-123", idToken, idTokenExpiresAt })),
  });

  it("is reused until it is about to expire, with no renewal and no write", async () => {
    const expiresAt = Date.now() + 30 * 60_000;
    selects.push([withSession(jwt(expiresAt), expiresAt)]);
    await getFoodOrderSetup(USER, KEY);
    expect(pj.refreshSession).not.toHaveBeenCalled();
    expect(pj.getAddresses).toHaveBeenCalledWith(expect.any(String), { idToken: jwt(expiresAt), email: "j@example.com" });
    expect(updates.some((u) => "credentialsSealed" in (u as object))).toBe(false);
  });

  it("is renewed close to its expiry, and the new one kept with the same refresh token", async () => {
    const soon = Date.now() + 60_000;
    selects.push([withSession(jwt(soon), soon)]);
    const fresh = Date.now() + 60 * 60_000;
    vi.mocked(pj.refreshSession).mockResolvedValueOnce({ session: { idToken: jwt(fresh), email: "j@example.com" }, refreshToken: null });
    await getFoodOrderSetup(USER, KEY);
    expect(pj.refreshSession).toHaveBeenCalledTimes(1);
    const sealed = (updates.find((u) => "credentialsSealed" in (u as object)) as { credentialsSealed: string }).credentialsSealed;
    expect(JSON.parse(openSecret(sealed))).toEqual({
      refreshToken: "rt",
      username: "user-123",
      idToken: jwt(fresh),
      idTokenExpiresAt: Math.floor(fresh / 1000) * 1000,
    });
  });

  it("is renewed once and the read tried again when Papa John's refuses it early", async () => {
    const expiresAt = Date.now() + 30 * 60_000;
    selects.push([withSession(jwt(expiresAt), expiresAt)], [withSession(jwt(expiresAt), expiresAt)]);
    vi.mocked(pj.getAddresses).mockRejectedValueOnce(new pj.PapaJohnsAuthError("Papa John's addresses answered 401"));
    vi.mocked(pj.refreshSession).mockResolvedValueOnce({ session: { idToken: "renewed", email: "j@example.com" }, refreshToken: null });
    await getFoodOrderSetup(USER, KEY);
    expect(pj.refreshSession).toHaveBeenCalledTimes(1);
    expect(pj.getAddresses).toHaveBeenLastCalledWith(expect.any(String), { idToken: "renewed", email: "j@example.com" });
  });

  it("does not retry a refusal that is not about the token", async () => {
    const expiresAt = Date.now() + 30 * 60_000;
    selects.push([withSession(jwt(expiresAt), expiresAt)]);
    vi.mocked(pj.getAddresses).mockRejectedValueOnce(new Error("Papa John's did not answer"));
    await expect(getFoodOrderSetup(USER, KEY)).rejects.toThrow(/did not answer/);
    expect(pj.refreshSession).not.toHaveBeenCalled();
  });
});

describe("a row from before the emailed code", () => {
  it("asks the owner to connect again instead of sending a password that no longer exists", async () => {
    selects.push([{ ...row(), credentialsSealed: sealSecret("an-old-password") }]);
    await expect(getFoodOrderSetup(USER, KEY)).rejects.toThrow(/Connect your account again/);
    expect(pj.refreshSession).not.toHaveBeenCalled();
  });
});

describe("placeFoodOrder", () => {
  const NOW = new Date("2026-12-11T21:00:00Z");
  const SINPE_ROW = { addressId: 7, lines: LINES, payment: "sinpe" };
  const ID = { kind: "fisica" as const, number: "01-2345-6789" };

  it("refuses a SINPE order without the ID it was paid with, before anything leaves", async () => {
    vi.stubEnv("PAPAJOHNS_ORDERS_ENABLED", "true");
    selects.push([row(SINPE_ROW)]);
    await expect(placeFoodOrder(USER, { key: KEY, expectedTotal: 10880 }, NOW)).rejects.toThrow(/ID you paid with/);
    expect(pj.placeOrder).not.toHaveBeenCalled();
  });

  it("refuses SINPE at a store that does not take it", async () => {
    vi.stubEnv("PAPAJOHNS_ORDERS_ENABLED", "true");
    selects.push([row(SINPE_ROW)]);
    vi.mocked(pj.getDeliveryStore).mockResolvedValueOnce({ ...STORE, acceptsSinpe: false });
    await expect(placeFoodOrder(USER, { key: KEY, expectedTotal: 10880, sinpeId: ID }, NOW)).rejects.toThrow(/SINPE/);
    expect(pj.placeOrder).not.toHaveBeenCalled();
  });

  it("places a SINPE order, then gives Papa John's the ID to match the transfer", async () => {
    vi.stubEnv("PAPAJOHNS_ORDERS_ENABLED", "true");
    selects.push([row(SINPE_ROW)]);
    vi.mocked(pj.notifySinpePayment).mockResolvedValueOnce();
    const placed = await placeFoodOrder(USER, { key: KEY, expectedTotal: 10880, sinpeId: ID }, NOW);
    expect(vi.mocked(pj.placeOrder).mock.calls[0][1]).toMatchObject({ paymentMethod: "sinpe" });
    expect(pj.notifySinpePayment).toHaveBeenCalledWith("https://api.papajohns.cr", expect.anything(), "991", "01-2345-6789");
    expect(placed).toMatchObject({ payment: "sinpe", paymentLinked: true });
  });

  it("keeps the placed order when the match fails, says so, and never logs the ID", async () => {
    vi.stubEnv("PAPAJOHNS_ORDERS_ENABLED", "true");
    selects.push([row(SINPE_ROW)]);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(pj.notifySinpePayment).mockRejectedValueOnce(new Error("Papa John's SINPE notification answered 500"));
    const placed = await placeFoodOrder(USER, { key: KEY, expectedTotal: 10880, sinpeId: ID }, NOW);
    expect(placed).toMatchObject({ orderId: "991", paymentLinked: false });
    expect(JSON.stringify(log.mock.calls)).not.toContain("2345");
    log.mockRestore();
  });

  it("is switched off unless the server opts in, and then sends nothing", async () => {
    await expect(placeFoodOrder(USER, { key: KEY, expectedTotal: 10880 }, NOW)).rejects.toThrow(/switched off/);
    expect(pj.refreshSession).not.toHaveBeenCalled();
    expect(pj.placeOrder).not.toHaveBeenCalled();
  });

  it("places the order at the confirmed total and stamps the row", async () => {
    vi.stubEnv("PAPAJOHNS_ORDERS_ENABLED", "true");
    selects.push([row()]);
    const placed = await placeFoodOrder(USER, { key: KEY, expectedTotal: 10880 }, NOW);
    expect(placed).toEqual({ orderId: "991", total: 10880, address: "Calle 1, Heredia", payment: "cash", paymentLinked: null });
    expect(pj.notifySinpePayment).not.toHaveBeenCalled();
    expect(vi.mocked(pj.placeOrder).mock.calls[0][1]).toMatchObject({ paymentMethod: "cash", cart: CART, store: STORE });
    expect(updates[0]).toMatchObject({ lastBookedAt: NOW });
  });

  it("places a one-off order without touching the saved one", async () => {
    vi.stubEnv("PAPAJOHNS_ORDERS_ENABLED", "true");
    selects.push([row()]);
    const once = { addressId: 7, lines: [{ type: "Complement" as const, id: 12, quantity: 1 }], payment: "cash" as const };
    await placeFoodOrder(USER, { key: KEY, expectedTotal: 10880, order: once }, NOW);
    expect(pj.priceCart).toHaveBeenCalledWith("https://api.papajohns.cr", 14, once.lines);
    expect(updates).toHaveLength(1);
    expect(updates[0]).not.toHaveProperty("settings");
  });

  it("refuses when the price moved since the owner confirmed", async () => {
    vi.stubEnv("PAPAJOHNS_ORDERS_ENABLED", "true");
    selects.push([row()]);
    await expect(placeFoodOrder(USER, { key: KEY, expectedTotal: 9000 }, NOW)).rejects.toThrow(/price changed/);
    expect(pj.placeOrder).not.toHaveBeenCalled();
  });

  it("sends nothing while an order left the account moments ago", async () => {
    vi.stubEnv("PAPAJOHNS_ORDERS_ENABLED", "true");
    selects.push([row()]);
    claims = [];
    await expect(placeFoodOrder(USER, { key: KEY, expectedTotal: 10880 }, NOW)).rejects.toThrow(/two minutes ago/);
    expect(pj.placeOrder).not.toHaveBeenCalled();
  });

  it("puts the stamp back when Papa John's plainly refuses the order", async () => {
    vi.stubEnv("PAPAJOHNS_ORDERS_ENABLED", "true");
    const before = new Date("2026-12-01T18:00:00Z");
    selects.push([row(undefined, before)]);
    vi.mocked(pj.placeOrder).mockRejectedValueOnce(new Refusal("Papa John's refused the order: Store closed"));
    await expect(placeFoodOrder(USER, { key: KEY, expectedTotal: 10880 }, NOW)).rejects.toThrow(/Store closed/);
    expect(updates).toHaveLength(2);
    expect(updates[1]).toMatchObject({ lastBookedAt: before });
  });

  it("keeps the stamp and tells the owner when the order was never confirmed", async () => {
    vi.stubEnv("PAPAJOHNS_ORDERS_ENABLED", "true");
    selects.push([row()]);
    vi.mocked(pj.placeOrder).mockRejectedValueOnce(new pj.OrderUnconfirmed());
    const attempt = placeFoodOrder(USER, { key: KEY, expectedTotal: 10880 }, NOW);
    await expect(attempt).rejects.toBeInstanceOf(Refusal);
    await expect(attempt).rejects.toThrow(/may have gone through/);
    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatchObject({ lastBookedAt: NOW });
  });

  it("refuses an account without a phone number", async () => {
    vi.stubEnv("PAPAJOHNS_ORDERS_ENABLED", "true");
    selects.push([row()]);
    vi.mocked(pj.getMe).mockResolvedValueOnce({ name: "Jason", email: "j@example.com", phone: "" });
    await expect(placeFoodOrder(USER, { key: KEY, expectedTotal: 10880 }, NOW)).rejects.toThrow(/phone/);
    expect(pj.placeOrder).not.toHaveBeenCalled();
  });
});

describe("favourites", () => {
  const FAV = { id: "f1", name: "Friday", lines: LINES };

  it("changes the settings from the row it locked, not from the one it read earlier", async () => {
    // Read at sign-in: no favourites. Locked a moment later: another tab has kept one.
    selects.push([row({ addressId: 7, lines: LINES, payment: "cash", favorites: [] })]);
    selects.push([{ settings: { addressId: 7, lines: LINES, payment: "cash", favorites: [FAV] } }]);
    const favorites = await saveFoodFavorite(USER, { key: KEY, name: "Movie night", lines: LINES });
    expect(favorites.map((f) => f.name)).toEqual(["Movie night", "Friday"]);
    expect(db.transaction).toHaveBeenCalled();
  });

  it("keeps an order by name, newest first, and keeps the usual order as it was", async () => {
    selects.push([row({ addressId: 7, lines: LINES, payment: "cash", favorites: [FAV] })]);
    selects.push([{ settings: { addressId: 7, lines: LINES, payment: "cash", favorites: [FAV] } }]);
    const favorites = await saveFoodFavorite(USER, { key: KEY, name: "Movie night", lines: LINES });
    expect(favorites.map((f) => f.name)).toEqual(["Movie night", "Friday"]);
    expect(updates.at(-1)).toMatchObject({ settings: { addressId: 7, lines: LINES, payment: "cash", favorites } });
  });

  it("replaces one of the same name rather than doubling it", async () => {
    selects.push([row({ addressId: 7, lines: LINES, payment: "cash", favorites: [FAV] })]);
    selects.push([{ settings: { addressId: 7, lines: LINES, payment: "cash", favorites: [FAV] } }]);
    const favorites = await saveFoodFavorite(USER, { key: KEY, name: "friday", lines: LINES });
    expect(favorites).toHaveLength(1);
    expect(favorites[0].name).toBe("friday");
  });

  it("refuses past eight", async () => {
    const many = Array.from({ length: 8 }, (_, i) => ({ id: `f${i}`, name: `F${i}`, lines: LINES }));
    selects.push([row({ addressId: 7, lines: LINES, payment: "cash", favorites: many })]);
    selects.push([{ settings: { addressId: 7, lines: LINES, payment: "cash", favorites: many } }]);
    await expect(saveFoodFavorite(USER, { key: KEY, name: "Ninth", lines: LINES })).rejects.toBeInstanceOf(Refusal);
  });

  it("removes one, and changes nothing for one it does not have", async () => {
    selects.push([row({ addressId: 7, lines: LINES, payment: "cash", favorites: [FAV] })]);
    selects.push([{ settings: { addressId: 7, lines: LINES, payment: "cash", favorites: [FAV] } }]);
    expect(await removeFoodFavorite(USER, { key: KEY, id: "f1" })).toEqual([]);
    const written = updates.length;
    selects.push([row({ addressId: 7, lines: LINES, payment: "cash", favorites: [FAV] })]);
    selects.push([{ settings: { addressId: 7, lines: LINES, payment: "cash", favorites: [FAV] } }]);
    expect(await removeFoodFavorite(USER, { key: KEY, id: "nope" })).toEqual([FAV]);
    expect(updates.length).toBe(written);
  });

  it("survives a save of the usual order", async () => {
    selects.push([row({ addressId: 7, lines: LINES, payment: "cash", favorites: [FAV] })]);
    selects.push([{ settings: { addressId: 7, lines: LINES, payment: "cash", favorites: [FAV] } }]);
    const settings = await saveFoodOrderSettings(USER, { key: KEY, addressId: 7, lines: LINES, payment: "card" });
    expect(settings.favorites).toEqual([FAV]);
  });

  it("drops a favourite that no longer reads, when the settings are read", () => {
    expect(readSettings({ favorites: [FAV, { id: 1 }, { id: "x", name: "y", lines: [] }] }).favorites).toEqual([FAV]);
  });
});

describe("Papa Points", () => {
  const reward = (id: number, points: number, over: Partial<pj.PapaJohnsReward> = {}): pj.PapaJohnsReward => ({
    id,
    name: `R${id}`,
    category: "dessert",
    item: null,
    points,
    image: null,
    ...over,
  });

  it("shows the dearest reward already reached, then the next ones, three at most", async () => {
    selects.push([row()]);
    vi.mocked(pj.getPoints).mockResolvedValueOnce({ total: 50, pending: 5 });
    vi.mocked(pj.getRewards).mockResolvedValueOnce([reward(1, 20), reward(2, 40), reward(3, 60), reward(4, 80), reward(5, 100)]);
    const points = await getFoodPoints(USER, KEY);
    expect(points.total).toBe(50);
    expect(points.pending).toBe(5);
    expect(points.rewards.map((r) => r.id)).toEqual([2, 3, 4]);
  });

  it("lists every reward, cheapest first, for the points tab", async () => {
    selects.push([row()]);
    vi.mocked(pj.getPoints).mockResolvedValueOnce({ total: 50, pending: 0 });
    vi.mocked(pj.getRewards).mockResolvedValueOnce([reward(1, 20), reward(2, 40), reward(3, 60), reward(4, 80), reward(5, 100)]);
    expect((await getFoodPoints(USER, KEY, [], { all: true })).rewards.map((r) => r.id)).toEqual([1, 2, 3, 4, 5]);
  });

  it("still shows the points when the rewards cannot be read", async () => {
    selects.push([row()]);
    vi.mocked(pj.getPoints).mockResolvedValueOnce({ total: 30, pending: 0 });
    vi.mocked(pj.getRewards).mockRejectedValueOnce(new Error("down"));
    expect(await getFoodPoints(USER, KEY)).toEqual({ total: 30, pending: 0, rewards: [] });
  });

  it("names a reward from the store's menu, else its own name, else its kind", () => {
    const menu = [
      { productId: 1, name: "Brownie", category: "dessert", options: [{ type: "ComplementVariant" as const, id: 9, label: "4 unidades", price: 1 }] },
    ];
    expect(rewardName(reward(1, 40, { name: "4 unidades", item: { type: "ComplementVariant", id: 9 } }), menu)).toBe("Brownie · 4 unidades");
    expect(rewardName(reward(1, 40, { name: "Brownie 4 unidades" }), [])).toBe("Brownie 4 unidades");
    expect(rewardName(reward(1, 40, { name: "10 unidades", category: "side" }), [])).toBe("A side · 10 unidades");
    expect(rewardName(reward(1, 40, { name: "", category: "pizza" }), [])).toBe("A pizza");
  });
});

describe("getActiveFoodOrder", () => {
  const NOW = new Date("2026-12-20T23:30:00.000Z");
  const order = (id: string, status: string, over: Partial<pj.PapaJohnsPastOrder> = {}): pj.PapaJohnsPastOrder => ({
    id,
    createdAt: "2026-12-20T23:10:00.000Z",
    total: null,
    status,
    items: [],
    deliveryState: "",
    promiseMinutes: 30,
    trackingUrl: null,
    ...over,
  });

  it("drops an order the delivery service delivered, though the store still says prepared", async () => {
    selects.push([row()]);
    vi.mocked(pj.getActiveOrders).mockResolvedValueOnce([order("1", "prepared", { deliveryState: "delivered" })]);
    expect(await getActiveFoodOrder(USER, KEY, NOW)).toBeNull();
  });

  it("shows on its way when the courier has it, whatever the store's status", async () => {
    selects.push([row()]);
    vi.mocked(pj.getActiveOrders).mockResolvedValueOnce([order("1", "prepared", { deliveryState: "picked_up" })]);
    expect((await getActiveFoodOrder(USER, KEY, NOW))?.stage).toBe("on-the-way");
  });

  it("drops an order long past its promised time, which the store never closed", async () => {
    selects.push([row()]);
    vi.mocked(pj.getActiveOrders).mockResolvedValueOnce([order("1", "prepared")]);
    // Ordered 23:10, promised in 30 min: 2 h 31 min later it is over.
    expect(await getActiveFoodOrder(USER, KEY, new Date("2026-12-21T02:11:00.000Z"))).toBeNull();
  });

  it("shows the latest order still under way at its stage, and says when the kitchen is late", async () => {
    selects.push([row()]);
    vi.mocked(pj.getActiveOrders).mockResolvedValueOnce([order("9", "fulfilled"), order("8", "kitchen_delay"), order("7", "in_transit")]);
    expect(await getActiveFoodOrder(USER, KEY, NOW)).toMatchObject({ id: "8", stage: "cooking", delayed: true });
  });

  it("is none when every order is over, or there are none", async () => {
    selects.push([row()]);
    vi.mocked(pj.getActiveOrders).mockResolvedValueOnce([order("1", "fulfilled"), order("2", "canceled"), order("3", "payment_failed")]);
    expect(await getActiveFoodOrder(USER, KEY, NOW)).toBeNull();
    selects.push([row()]);
    vi.mocked(pj.getActiveOrders).mockResolvedValueOnce([]);
    expect(await getActiveFoodOrder(USER, KEY, NOW)).toBeNull();
  });

  it("names each stage Papa John's moves an order through", async () => {
    const cases: [string, string][] = [
      ["created", "received"],
      ["approved", "received"],
      ["cooking", "cooking"],
      ["prepared", "cooking"],
      ["ready", "ready"],
      ["in_transit", "on-the-way"],
      ["for_later", "scheduled"],
    ];
    for (const [status, stage] of cases) {
      selects.push([row()]);
      vi.mocked(pj.getActiveOrders).mockResolvedValueOnce([order("1", status)]);
      expect((await getActiveFoodOrder(USER, KEY, NOW))?.stage).toBe(stage);
    }
  });
});

describe("getPastFoodOrders", () => {
  const order = (id: string, createdAt: string, status = "fulfilled"): pj.PapaJohnsPastOrder => ({
    id,
    createdAt,
    total: 10_000,
    status,
    items: [],
    deliveryState: "",
    promiseMinutes: null,
    trackingUrl: null,
  });

  it("merges in an order the store never closed, once, newest first", async () => {
    selects.push([row()]);
    vi.mocked(pj.getPastOrders).mockResolvedValueOnce([order("1", "2026-11-01T20:00:00.000Z"), order("2", "2026-12-05T20:00:00.000Z")]);
    vi.mocked(pj.getActiveOrders).mockResolvedValueOnce([order("3", "2026-12-21T00:26:00.000Z", "prepared"), order("2", "2026-12-05T20:00:00.000Z")]);
    expect((await getPastFoodOrders(USER, KEY)).map((o) => o.id)).toEqual(["3", "2", "1"]);
  });

  it("keeps the history when the orders under way cannot be read", async () => {
    selects.push([row()]);
    vi.mocked(pj.getPastOrders).mockResolvedValueOnce([order("1", "2026-11-01T20:00:00.000Z")]);
    vi.mocked(pj.getActiveOrders).mockRejectedValueOnce(new Error("down"));
    expect((await getPastFoodOrders(USER, KEY)).map((o) => o.id)).toEqual(["1"]);
  });
});

describe("getUsualOrderPoints", () => {
  it("prices the saved order at the store that delivers it, for the points it earns", async () => {
    selects.push([row()]);
    expect(await getUsualOrderPoints(USER, KEY)).toBe(21);
    expect(pj.priceCart).toHaveBeenCalledWith("https://api.papajohns.cr", 14, LINES);
  });

  it("has nothing to price without a saved order", async () => {
    selects.push([row({ addressId: 7, lines: [], payment: "cash" })]);
    expect(await getUsualOrderPoints(USER, KEY)).toBeNull();
    expect(pj.priceCart).not.toHaveBeenCalled();
  });
});
