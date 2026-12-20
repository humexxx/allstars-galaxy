import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const selects: unknown[][] = [];
const updates: unknown[] = [];
const wheres: unknown[] = [];
let claims: unknown[] = [{ id: "row-1" }];

function chain(rows: unknown[]) {
  const c: Record<string, unknown> = {};
  for (const m of ["from", "orderBy"]) c[m] = vi.fn(() => c);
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
  },
}));

vi.mock("@/lib/integrations/papajohns-client", async (actual) => ({
  OrderUnconfirmed: (await actual<typeof import("@/lib/integrations/papajohns-client")>()).OrderUnconfirmed,
  refreshSession: vi.fn(),
  getMe: vi.fn(),
  getAddresses: vi.fn(),
  getDeliveryStore: vi.fn(),
  getMenu: vi.fn(),
  priceCart: vi.fn(),
  placeOrder: vi.fn(),
}));

import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";

import * as pj from "@/lib/integrations/papajohns-client";
import { Refusal } from "@/lib/errors/refusal";
import { openSecret, sealSecret } from "@/lib/integrations/secret-box";

import { getFoodOrderSetup, placeFoodOrder, quoteFoodOrder, readSettings, saveFoodOrderSettings } from "./food-order-service";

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
const STORE = { id: 14, name: "Heredia", deliveryOpen: true, deliveryWaitMinutes: 30, acceptsCash: true, acceptsCardOnDelivery: false };
const CART = {
  lines: [{ ...LINES[0], name: "Classic Pepperoni", detail: "Medium · Traditional", total: 8980 }],
  subtotal: 8980,
  delivery: 1900,
  discount: 0,
  total: 10880,
  currency: "CRC",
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
    expect(readSettings(null)).toEqual({ addressId: null, lines: [], payment: "cash" });
    expect(
      readSettings({ addressId: 3, payment: "card", lines: [...LINES, { type: "Burger", id: 1, quantity: 1 }, { type: "Complement", id: 2, quantity: 0 }] })
    ).toEqual({ addressId: 3, lines: LINES, payment: "card" });
  });
});

describe("getFoodOrderSetup", () => {
  it("renews the stored sign-in and reads the menu of the store that delivers to the saved address", async () => {
    selects.push([row()]);
    const setup = await getFoodOrderSetup(USER, KEY);
    expect(pj.refreshSession).toHaveBeenCalledWith("6qhatnjrkft514c5kl21mldt0s", "rt", "j@example.com");
    expect(pj.getMenu).toHaveBeenCalledWith("https://api.papajohns.cr", 14);
    expect(setup.addresses).toEqual([{ id: 7, label: "Casa", textAddress: "Calle 1, Heredia" }]);
    expect(setup.store).toEqual({ name: "Heredia", open: true, waitMinutes: 30, cash: true, card: false });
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

describe("a row from before the emailed code", () => {
  it("asks the owner to connect again instead of sending a password that no longer exists", async () => {
    selects.push([{ ...row(), credentialsSealed: sealSecret("an-old-password") }]);
    await expect(getFoodOrderSetup(USER, KEY)).rejects.toThrow(/Connect your account again/);
    expect(pj.refreshSession).not.toHaveBeenCalled();
  });
});

describe("placeFoodOrder", () => {
  const NOW = new Date("2026-12-11T21:00:00Z");

  it("is switched off unless the server opts in, and then sends nothing", async () => {
    await expect(placeFoodOrder(USER, { key: KEY, expectedTotal: 10880 }, NOW)).rejects.toThrow(/switched off/);
    expect(pj.refreshSession).not.toHaveBeenCalled();
    expect(pj.placeOrder).not.toHaveBeenCalled();
  });

  it("places the order at the confirmed total and stamps the row", async () => {
    vi.stubEnv("PAPAJOHNS_ORDERS_ENABLED", "true");
    selects.push([row()]);
    const placed = await placeFoodOrder(USER, { key: KEY, expectedTotal: 10880 }, NOW);
    expect(placed).toEqual({ orderId: "991", total: 10880, address: "Calle 1, Heredia" });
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
