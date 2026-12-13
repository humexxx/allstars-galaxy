import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const selects: unknown[][] = [];
const calls = { insert: [] as unknown[], conflict: [] as unknown[], update: [] as unknown[], delete: 0 };

function chain(rows: unknown[]) {
  const c: Record<string, unknown> = {};
  for (const m of ["from", "where", "orderBy", "onConflictDoNothing"]) c[m] = vi.fn(() => c);
  c.values = vi.fn((v: unknown) => {
    calls.insert.push(v);
    return c;
  });
  c.onConflictDoUpdate = vi.fn((v: unknown) => {
    calls.conflict.push(v);
    return c;
  });
  c.set = vi.fn((v: unknown) => {
    calls.update.push(v);
    return c;
  });
  c.then = (ok: (r: unknown[]) => unknown) => Promise.resolve(rows).then(ok);
  return c;
}

vi.mock("@/db", () => ({
  db: {
    select: vi.fn(() => chain(selects.shift() ?? [])),
    insert: vi.fn(() => chain([])),
    update: vi.fn(() => chain([])),
    delete: vi.fn(() => {
      calls.delete += 1;
      return chain([]);
    }),
  },
}));

vi.mock("@/lib/integrations/bewe-client", () => ({
  getServices: vi.fn(),
  getEmployees: vi.fn(),
  getHours: vi.fn(),
  login: vi.fn(),
  book: vi.fn(),
}));

import * as bewe from "@/lib/integrations/bewe-client";
import { Refusal } from "@/lib/errors/refusal";
import { openSecret, sealSecret } from "@/lib/integrations/secret-box";

import {
  addIntegration,
  bookAppointment,
  bookingWindow,
  connectIntegration,
  getBookingSlots,
  listUserIntegrations,
} from "./integrations-service";

const USER = "00000000-0000-4000-8000-000000000001";
const KEY = "mens-barbershop-san-joaquin" as const;
const CENTER = "5ab56f0266b0d65bcd57d652";
const SERVICE = "5fea1401aa1ee36a799f99bb";
const BARBER = "62952fa32fab359edd62175e";
// 2026-12-11 18:00 UTC is 12:00 in Costa Rica.
const NOW = new Date("2026-12-11T18:00:00Z");

function row(over: Record<string, unknown> = {}) {
  return {
    id: "row-1",
    userId: USER,
    integrationKey: KEY,
    accountEmail: null,
    credentialsSealed: null,
    lastBookedAt: null,
    createdAt: new Date("2026-12-01T00:00:00Z"),
    updatedAt: new Date("2026-12-01T00:00:00Z"),
    ...over,
  };
}

beforeEach(() => {
  vi.stubEnv("INTEGRATIONS_ENCRYPTION_KEY", Buffer.alloc(32, 3).toString("base64"));
});

afterEach(() => {
  selects.length = 0;
  calls.insert.length = 0;
  calls.conflict.length = 0;
  calls.update.length = 0;
  calls.delete = 0;
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe("listUserIntegrations", () => {
  it("never hands out the sealed credential, and drops keys the catalog no longer has", async () => {
    selects.push([row({ accountEmail: "j@example.com", credentialsSealed: "v1.x.y.z" }), row({ id: "old", integrationKey: "gone" })]);
    const list = await listUserIntegrations(USER);
    expect(list).toEqual([
      {
        id: "row-1",
        key: KEY,
        accountEmail: "j@example.com",
        connected: true,
        lastBookedAt: null,
        createdAt: "2026-12-01T00:00:00.000Z",
      },
    ]);
    expect(JSON.stringify(list)).not.toContain("v1.x.y.z");
  });
});

describe("addIntegration", () => {
  it("adds the row for this account and reads it back", async () => {
    selects.push([row()]);
    const added = await addIntegration(USER, KEY);
    expect(calls.insert[0]).toEqual({ userId: USER, integrationKey: KEY });
    expect(added.connected).toBe(false);
  });
});

describe("connectIntegration", () => {
  it("checks the login with the shop, then stores the password sealed", async () => {
    vi.mocked(bewe.login).mockResolvedValueOnce({ token: "t", client: {} as never });
    selects.push([row({ accountEmail: "j@example.com", credentialsSealed: "sealed" })]);
    await connectIntegration(USER, { key: KEY, email: "j@example.com", password: "pw" });
    expect(bewe.login).toHaveBeenCalledWith(CENTER, "j@example.com", "pw");
    const stored = calls.insert[0] as { credentialsSealed: string; accountEmail: string };
    expect(stored.accountEmail).toBe("j@example.com");
    expect(stored.credentialsSealed).not.toContain("pw");
    expect(openSecret(stored.credentialsSealed)).toBe("pw");
  });

  it("stores nothing when the shop rejects the password", async () => {
    vi.mocked(bewe.login).mockRejectedValueOnce(new Refusal("rejected"));
    await expect(connectIntegration(USER, { key: KEY, email: "j@example.com", password: "bad" })).rejects.toThrow(
      "rejected"
    );
    expect(calls.insert).toHaveLength(0);
  });

  it("refuses before calling the shop when no key is configured", async () => {
    vi.stubEnv("INTEGRATIONS_ENCRYPTION_KEY", "");
    await expect(connectIntegration(USER, { key: KEY, email: "j@example.com", password: "pw" })).rejects.toBeInstanceOf(
      Refusal
    );
    expect(bewe.login).not.toHaveBeenCalled();
  });
});

describe("booking window", () => {
  it("starts at the shop's today", () => {
    expect(bookingWindow(KEY, NOW)).toEqual({ first: "2026-12-11", last: "2027-02-09" });
    // 03:00 UTC on the 12th is still the 11th in Costa Rica.
    expect(bookingWindow(KEY, new Date("2026-12-12T03:00:00Z")).first).toBe("2026-12-11");
  });

  it("refuses a past day without asking the shop", async () => {
    await expect(
      getBookingSlots({ key: KEY, serviceId: SERVICE, employeeId: null, day: "2026-12-10" }, NOW)
    ).rejects.toThrow("already passed");
    expect(bewe.getHours).not.toHaveBeenCalled();
  });

  it("asks the shop in its own offset", async () => {
    vi.mocked(bewe.getHours).mockResolvedValueOnce({ day: "2026-12-14", slots: [{ hour: "09:00", price: 7700, discountReasons: [] }], applySubsOrPack: null });
    const slots = await getBookingSlots({ key: KEY, serviceId: SERVICE, employeeId: BARBER, day: "2026-12-14" }, NOW);
    expect(bewe.getHours).toHaveBeenCalledWith({ serviceId: SERVICE, employeeId: BARBER, day: "2026-12-14", timezoneOffset: 360 });
    expect(slots).toEqual([{ hour: "09:00", price: 7700 }]);
  });
});

describe("bookAppointment", () => {
  const data = { key: KEY, serviceId: SERVICE, employeeId: BARBER, day: "2026-12-14", hour: "10:00" };

  function connectedRow() {
    return row({ accountEmail: "j@example.com", credentialsSealed: sealSecret("pw") });
  }

  function shopAnswers(hours = ["10:00"]) {
    vi.mocked(bewe.getServices).mockResolvedValueOnce([
      { id: SERVICE, name: "CORTE DE CABELLO", category: "X", minutes: 30, price: 7700, description: "" },
    ]);
    vi.mocked(bewe.getEmployees).mockResolvedValueOnce([{ id: BARBER, name: "1-CARLOS" }]);
    vi.mocked(bewe.getHours).mockResolvedValueOnce({
      day: "2026-12-14",
      slots: hours.map((hour) => ({ hour, price: 7000, discountReasons: ["promo"] })),
      applySubsOrPack: { result: false },
    });
    vi.mocked(bewe.login).mockResolvedValueOnce({
      token: "tok",
      client: { name: "Jason", lastname: "H", email: "j@example.com", phone: "", address: "" },
    });
  }

  it("signs in with the saved password and books at the price shown", async () => {
    selects.push([connectedRow()]);
    shopAnswers();
    vi.mocked(bewe.book).mockResolvedValueOnce({ bookingId: "bk1" });

    const confirmation = await bookAppointment(USER, data, NOW);

    expect(bewe.login).toHaveBeenCalledWith(CENTER, "j@example.com", "pw");
    expect(bewe.book).toHaveBeenCalledWith(
      expect.objectContaining({
        centerId: CENTER,
        serviceId: SERVICE,
        employeeId: BARBER,
        day: "2026-12-14",
        hour: "10:00",
        basePrice: 7700,
        userPrice: 7000,
        discountReasons: ["promo"],
        applySubsOrPack: { result: false },
      })
    );
    expect(confirmation).toEqual({
      bookingId: "bk1",
      serviceName: "CORTE DE CABELLO",
      employeeName: "1-CARLOS",
      day: "2026-12-14",
      hour: "10:00",
      price: 7000,
    });
    expect(calls.update[0]).toMatchObject({ lastBookedAt: NOW });
  });

  it("refuses when the time was taken in the meantime", async () => {
    selects.push([connectedRow()]);
    shopAnswers(["10:30"]);
    await expect(bookAppointment(USER, data, NOW)).rejects.toThrow("just taken");
    expect(bewe.book).not.toHaveBeenCalled();
  });

  it("refuses until an account is connected", async () => {
    selects.push([row()]);
    await expect(bookAppointment(USER, data, NOW)).rejects.toThrow("Connect your account");
    expect(bewe.login).not.toHaveBeenCalled();
  });

  it("asks to connect again when the saved password no longer opens", async () => {
    selects.push([row({ accountEmail: "j@example.com", credentialsSealed: "v1.bad.bad.bad" })]);
    await expect(bookAppointment(USER, data, NOW)).rejects.toThrow("Connect your account again");
  });

  it("refuses a day that has passed", async () => {
    await expect(bookAppointment(USER, { ...data, day: "2026-12-01" }, NOW)).rejects.toBeInstanceOf(Refusal);
  });
});
