import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const selects: unknown[][] = [];
const inserted: unknown[][] = [];
const calls = { insert: [] as unknown[], conflict: [] as unknown[], update: [] as unknown[], delete: 0 };

function chain(rows: unknown[]) {
  const c: Record<string, unknown> = {};
  for (const m of ["from", "where", "orderBy", "onConflictDoNothing", "returning"]) c[m] = vi.fn(() => c);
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
    insert: vi.fn(() => chain(inserted.shift() ?? [])),
    update: vi.fn(() => chain([])),
    delete: vi.fn(() => {
      calls.delete += 1;
      return chain([]);
    }),
  },
}));

const cachedReads = vi.hoisted(() => [] as { keyParts: string[]; revalidate: number }[]);
vi.mock("next/cache", () => ({
  unstable_cache: (fn: unknown, keyParts: string[], options: { revalidate: number }) => {
    cachedReads.push({ keyParts, revalidate: options.revalidate });
    return fn;
  },
}));

vi.mock("@/lib/integrations/bewe-client", () => ({
  BeweError: class BeweError extends Error {},
  getServices: vi.fn(),
  getEmployees: vi.fn(),
  getHours: vi.fn(),
  login: vi.fn(),
  book: vi.fn(),
  getBookings: vi.fn(),
  getCancelRules: vi.fn(),
  cancelBooking: vi.fn(),
}));

vi.mock("@/lib/integrations/papajohns-client", () => ({
  requestCode: vi.fn(),
  confirmCode: vi.fn(),
}));

vi.mock("@/lib/services/appointment-board-service", () => ({
  putAppointmentOnBoard: vi.fn(),
  takeAppointmentOffBoard: vi.fn(),
}));

import { db } from "@/db";
import * as bewe from "@/lib/integrations/bewe-client";
import * as pj from "@/lib/integrations/papajohns-client";
import * as board from "@/lib/services/appointment-board-service";
import { Refusal } from "@/lib/errors/refusal";
import { openSecret, sealSecret } from "@/lib/integrations/secret-box";

import {
  addIntegration,
  bookAppointment,
  bookingWindow,
  cancelAppointment,
  confirmIntegrationCode,
  connectIntegration,
  forgetAppointment,
  getBookingDay,
  getBookingServices,
  getPastAppointments,
  listUserIntegrations,
  readAppointments,
  readStoredSignIn,
  requestIntegrationCode,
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
  vi.mocked(board.putAppointmentOnBoard).mockResolvedValue("task-1");
  vi.mocked(board.takeAppointmentOffBoard).mockResolvedValue(undefined);
});

afterEach(() => {
  selects.length = 0;
  inserted.length = 0;
  calls.insert.length = 0;
  calls.conflict.length = 0;
  calls.update.length = 0;
  calls.delete = 0;
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe("listUserIntegrations", () => {
  it("never hands out the sealed credential, and drops keys the catalog no longer has", async () => {
    selects.push([
      { ...row({ accountEmail: "j@example.com" }), connected: true },
      { ...row({ id: "old", integrationKey: "gone" }), connected: false },
    ]);
    const list = await listUserIntegrations(USER);
    expect(list).toEqual([
      {
        id: "row-1",
        key: KEY,
        accountEmail: "j@example.com",
        connected: true,
        lastBookedAt: null,
        upcoming: [],
        createdAt: "2026-12-01T00:00:00.000Z",
      },
    ]);
    const columns = vi.mocked(db.select).mock.calls[0]?.[0] as Record<string, unknown> | undefined;
    expect(columns).toBeDefined();
    expect(Object.keys(columns ?? {})).not.toContain("credentialsSealed");
  });
});

describe("addIntegration", () => {
  it("adds the row for this account and answers with it", async () => {
    inserted.push([row()]);
    const added = await addIntegration(USER, KEY);
    expect(calls.insert[0]).toEqual({ userId: USER, integrationKey: KEY });
    expect(added.connected).toBe(false);
  });

  it("answers with the row already there when it was added before", async () => {
    selects.push([row({ accountEmail: "j@example.com", credentialsSealed: "sealed" })]);
    expect((await addIntegration(USER, KEY)).connected).toBe(true);
  });
});

describe("connectIntegration", () => {
  it("checks the login with the shop, then stores the password sealed", async () => {
    vi.mocked(bewe.login).mockResolvedValueOnce({ token: "t", client: {} as never });
    inserted.push([row({ accountEmail: "j@example.com", credentialsSealed: "sealed" })]);
    await connectIntegration(USER, { key: KEY, email: "j@example.com", password: "pw" });
    expect(bewe.login).toHaveBeenCalledWith(CENTER, "j@example.com", "pw");
    const stored = calls.insert[0] as { credentialsSealed: string; accountEmail: string };
    expect(stored.accountEmail).toBe("j@example.com");
    expect(stored.credentialsSealed.startsWith("v1.")).toBe(true);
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
    await expect(getBookingDay({ key: KEY, serviceId: SERVICE, day: "2026-12-10" }, NOW)).rejects.toThrow(
      "already passed"
    );
    expect(bewe.getHours).not.toHaveBeenCalled();
  });
});

describe("the shop's catalogue", () => {
  it("is cached for an hour for what is only shown", () => {
    expect(cachedReads).toEqual([
      { keyParts: ["bewe-services"], revalidate: 3600 },
      { keyParts: ["bewe-employees"], revalidate: 3600 },
    ]);
  });

  it("lists the services, and passes on the shop's own error when it does not answer", async () => {
    vi.mocked(bewe.getServices).mockResolvedValueOnce([
      { id: SERVICE, name: "CORTE DE CABELLO", category: "X", minutes: 30, price: 7700, description: "long" },
    ]);
    expect(await getBookingServices(KEY)).toEqual([
      { id: SERVICE, name: "CORTE DE CABELLO", category: "X", minutes: 30, price: 7700 },
    ]);

    vi.mocked(bewe.getServices).mockRejectedValueOnce(new Error("down"));
    await expect(getBookingServices(KEY)).rejects.toThrow("down");
  });
});

describe("getBookingDay", () => {
  const hours = (...list: string[]) => ({
    day: "2026-12-14",
    slots: list.map((hour) => ({ hour, price: 7700, discountReasons: [] })),
    applySubsOrPack: null,
  });
  const OTHER = "62952fa32fab359edd62175f";

  it("asks the shop in its own offset, once for the day and once per barber", async () => {
    vi.mocked(bewe.getEmployees).mockResolvedValueOnce([
      { id: BARBER, employeeId: "emp-barber", name: "1-CARLOS" },
      { id: OTHER, employeeId: "emp-other", name: "2-LUIS" },
    ]);
    vi.mocked(bewe.getHours).mockImplementation(async ({ employeeId }) =>
      employeeId === BARBER ? hours("09:00") : employeeId === OTHER ? hours() : hours("09:00", "09:15")
    );
    const day = await getBookingDay({ key: KEY, serviceId: SERVICE, day: "2026-12-14" }, NOW);
    expect(bewe.getHours).toHaveBeenCalledWith({ serviceId: SERVICE, employeeId: null, day: "2026-12-14", timezoneOffset: 360 });
    expect(bewe.getHours).toHaveBeenCalledTimes(3);
    expect(day.slots.map((s) => s.hour)).toEqual(["09:00", "09:15"]);
    expect(day.barbers).toEqual([
      { id: BARBER, name: "1-CARLOS", slots: [{ hour: "09:00", price: 7700 }] },
      { id: OTHER, name: "2-LUIS", slots: [] },
    ]);
  });

  it("does not ask about each barber on a day with nothing open", async () => {
    vi.mocked(bewe.getEmployees).mockResolvedValueOnce([{ id: BARBER, employeeId: "emp-barber", name: "1-CARLOS" }]);
    vi.mocked(bewe.getHours).mockResolvedValueOnce(hours());
    const day = await getBookingDay({ key: KEY, serviceId: SERVICE, day: "2026-12-14" }, NOW);
    expect(bewe.getHours).toHaveBeenCalledTimes(1);
    expect(day).toEqual({ slots: [], barbers: [{ id: BARBER, name: "1-CARLOS", slots: [] }] });
  });

  it("reads a barber whose answer failed as not free", async () => {
    vi.mocked(bewe.getEmployees).mockResolvedValueOnce([{ id: BARBER, employeeId: "emp-barber", name: "1-CARLOS" }]);
    vi.mocked(bewe.getHours).mockImplementation(async ({ employeeId }) => {
      if (employeeId) throw new Error("timeout");
      return hours("09:00");
    });
    const day = await getBookingDay({ key: KEY, serviceId: SERVICE, day: "2026-12-14" }, NOW);
    expect(day.barbers[0].slots).toEqual([]);
    expect(day.slots).toHaveLength(1);
  });
});

const APPOINTMENT = {
  bookingId: "bk0",
  serviceName: "CORTE DE CABELLO",
  employeeName: "1-CARLOS",
  day: "2026-12-14",
  hour: "10:00",
  price: 7700,
  taskId: "task-1",
};

describe("readAppointments", () => {
  it("keeps what is still ahead at the shop, soonest first, and drops what does not parse", () => {
    const later = { ...APPOINTMENT, day: "2026-12-20" };
    const sameDayEarlier = { ...APPOINTMENT, hour: "09:00" };
    const settings = { appointments: [later, { ...APPOINTMENT, day: "2026-12-10" }, APPOINTMENT, sameDayEarlier, { day: "x" }] };
    expect(readAppointments(settings, "2026-12-11")).toEqual([sameDayEarlier, APPOINTMENT, later]);
  });

  it("reads a row that remembers nothing as no appointments", () => {
    expect(readAppointments(null, "2026-12-11")).toEqual([]);
    expect(readAppointments({ addressId: 7 }, "2026-12-11")).toEqual([]);
  });
});

describe("forgetAppointment", () => {
  it("stops remembering it and takes its task off the board, keeping the others", async () => {
    const other = { ...APPOINTMENT, day: "2026-12-20", taskId: "task-2" };
    selects.push([row({ settings: { appointments: [APPOINTMENT, other] } })]);

    await forgetAppointment(USER, { key: KEY, day: "2026-12-14", hour: "10:00" }, NOW);

    expect(calls.update[0]).toMatchObject({ settings: { appointments: [other] } });
    expect(board.takeAppointmentOffBoard).toHaveBeenCalledWith(USER, "task-1");
  });

  it("changes nothing for an appointment it does not remember", async () => {
    selects.push([row({ settings: { appointments: [APPOINTMENT] } })]);
    await forgetAppointment(USER, { key: KEY, day: "2026-12-15", hour: "10:00" }, NOW);
    expect(calls.update).toHaveLength(0);
    expect(board.takeAppointmentOffBoard).not.toHaveBeenCalled();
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
    vi.mocked(bewe.getEmployees).mockResolvedValueOnce([{ id: BARBER, employeeId: "emp-barber", name: "1-CARLOS" }]);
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
      onBoard: true,
    });
    expect(calls.update[0]).toMatchObject({ lastBookedAt: NOW });
  });

  it("writes the appointment on its day's board, with the shop's time in the title", async () => {
    selects.push([connectedRow()]);
    shopAnswers();
    vi.mocked(bewe.book).mockResolvedValueOnce({ bookingId: "bk1" });

    await bookAppointment(USER, data, NOW);

    expect(board.putAppointmentOnBoard).toHaveBeenCalledWith(USER, {
      title: "Corte de cabello at Men's Barber Shop, 10:00 AM",
      description: "With Carlos. Booked from Integrations.",
      day: "2026-12-14",
    });
  });

  it("remembers the appointment next to the ones still ahead, and drops the past ones", async () => {
    const past = { ...APPOINTMENT, day: "2026-12-01", taskId: null };
    const ahead = { ...APPOINTMENT, day: "2026-12-20", taskId: null };
    selects.push([{ ...connectedRow(), settings: { appointments: [past, ahead], other: 1 } }]);
    shopAnswers();
    vi.mocked(bewe.book).mockResolvedValueOnce({ bookingId: "bk1" });

    await bookAppointment(USER, data, NOW);

    expect(calls.update[0]).toMatchObject({
      settings: {
        other: 1,
        appointments: [ahead, { ...APPOINTMENT, bookingId: "bk1", price: 7000, taskId: "task-1" }],
      },
    });
  });

  it("is still a booking when the row cannot be written", async () => {
    selects.push([connectedRow()]);
    shopAnswers();
    vi.mocked(bewe.book).mockResolvedValueOnce({ bookingId: "bk1" });
    vi.mocked(db.update).mockImplementationOnce(() => {
      throw new Error("connection lost");
    });
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(await bookAppointment(USER, data, NOW)).toMatchObject({ bookingId: "bk1", onBoard: true });
    quiet.mockRestore();
  });

  it("is still a booking when the board cannot be written", async () => {
    selects.push([connectedRow()]);
    shopAnswers();
    vi.mocked(bewe.book).mockResolvedValueOnce({ bookingId: "bk1" });
    vi.mocked(board.putAppointmentOnBoard).mockRejectedValueOnce(new Error("board down"));
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});

    const confirmation = await bookAppointment(USER, data, NOW);

    expect(confirmation).toMatchObject({ bookingId: "bk1", onBoard: false });
    expect(calls.update[0]).toMatchObject({ settings: { appointments: [expect.objectContaining({ taskId: null })] } });
    quiet.mockRestore();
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

describe("getPastAppointments", () => {
  const connected = (): void => {
    selects.push([row({ accountEmail: "j@example.com", credentialsSealed: sealSecret("pw") })]);
    vi.mocked(bewe.login).mockResolvedValueOnce({ token: "t", client: {} as never });
  };
  const booking = (over: Record<string, unknown>) => ({
    id: "b",
    day: "2026-11-10",
    hour: "10:00",
    services: ["CORTE"],
    serviceIds: ["svc-corte"],
    employeeId: null,
    employee: null,
    state: "charged",
    ...over,
  });

  it("reads the shop's record with the owner's sign-in: what is over, newest first", async () => {
    connected();
    vi.mocked(bewe.getBookings).mockResolvedValueOnce([
      booking({ id: "old", day: "2026-10-01" }),
      booking({ id: "ahead", day: "2026-12-20", state: "confirmed" }),
      booking({ id: "recent", day: "2026-11-28", employee: "1-CARLOS" }),
      booking({ id: "gone", day: "2026-11-05", state: "deleted" }),
    ]);

    const past = await getPastAppointments(USER, KEY, NOW);

    expect(bewe.login).toHaveBeenCalledWith(CENTER, "j@example.com", "pw");
    expect(bewe.getBookings).toHaveBeenCalledWith(CENTER, expect.objectContaining({ token: "t" }));
    expect(past.map((p) => p.id)).toEqual(["recent", "old"]);
    expect(past[0]).toEqual({
      id: "recent",
      day: "2026-11-28",
      hour: "10:00",
      services: ["CORTE"],
      barber: "1-CARLOS",
      anyBarber: false,
      cancelled: null,
    });
  });

  it("names the chosen barber from the shop's list for the booked service, and marks any-barber visits", async () => {
    connected();
    vi.mocked(bewe.getBookings).mockResolvedValueOnce([
      booking({ id: "chosen", day: "2026-11-28", employeeId: "emp-carlos" }),
      booking({ id: "left", day: "2026-11-20", employeeId: "emp-gone" }),
      booking({ id: "any", day: "2026-11-10" }),
    ]);
    vi.mocked(bewe.getEmployees).mockResolvedValueOnce([{ id: "res-1", employeeId: "emp-carlos", name: "1-CARLOS" }]);

    const past = await getPastAppointments(USER, KEY, NOW);

    expect(bewe.getEmployees).toHaveBeenCalledTimes(1);
    expect(bewe.getEmployees).toHaveBeenCalledWith("svc-corte");
    expect(past.map((p) => [p.id, p.barber, p.anyBarber])).toEqual([
      ["chosen", "1-CARLOS", false],
      ["left", null, false],
      ["any", null, true],
    ]);
  });

  it("keeps the history when the barber list fails, only without names", async () => {
    connected();
    vi.mocked(bewe.getBookings).mockResolvedValueOnce([booking({ id: "chosen", employeeId: "emp-carlos" })]);
    vi.mocked(bewe.getEmployees).mockRejectedValueOnce(new Error("down"));
    expect((await getPastAppointments(USER, KEY, NOW)).map((p) => p.barber)).toEqual([null]);
  });

  it("keeps today out, whatever the hour: it is still shown as upcoming until the day passes", async () => {
    connected();
    vi.mocked(bewe.getBookings).mockResolvedValueOnce([
      booking({ id: "morning", day: "2026-12-11", hour: "09:30", state: "confirmed" }),
      booking({ id: "afternoon", day: "2026-12-11", hour: "15:00", state: "confirmed" }),
    ]);
    expect((await getPastAppointments(USER, KEY, NOW)).map((p) => p.id)).toEqual([]);
  });

  it("says who cancelled one, and leaves out one cancelled for a day still ahead", async () => {
    connected();
    vi.mocked(bewe.getBookings).mockResolvedValueOnce([
      booking({ id: "a", day: "2026-12-30", state: "res_client_rejected" }),
      booking({ id: "b", day: "2026-11-02", state: "res_late_cancel" }),
      booking({ id: "c", day: "2026-11-01", state: "res_rejected" }),
    ]);
    expect((await getPastAppointments(USER, KEY, NOW)).map((p) => p.cancelled)).toEqual(["late", "by-shop"]);
  });

  it("gives every row something to be told apart by when the shop sent no id", async () => {
    connected();
    vi.mocked(bewe.getBookings).mockResolvedValueOnce([booking({ id: "" }), booking({ id: "" })]);
    const ids = (await getPastAppointments(USER, KEY, NOW)).map((p) => p.id);
    expect(new Set(ids).size).toBe(2);
  });

  it("refuses without asking the shop when the account is not connected", async () => {
    selects.push([row()]);
    await expect(getPastAppointments(USER, KEY, NOW)).rejects.toBeInstanceOf(Refusal);
    expect(bewe.login).not.toHaveBeenCalled();
  });

  it("refuses for an integration that takes no bookings", async () => {
    await expect(getPastAppointments(USER, "papa-johns-cr", NOW)).rejects.toBeInstanceOf(Refusal);
  });
});

describe("connecting with an emailed code", () => {
  const FOOD = "papa-johns-cr" as const;
  const CLIENT = "6qhatnjrkft514c5kl21mldt0s";
  const ask = async (at: Date = NOW): Promise<string> => {
    vi.mocked(pj.requestCode).mockResolvedValueOnce({ username: "user-123", session: "sess" });
    return (await requestIntegrationCode(USER, { key: FOOD, email: " J@Example.com " }, at)).challenge;
  };

  it("has the code sent and hands back the challenge sealed, storing nothing yet", async () => {
    const challenge = await ask();
    expect(pj.requestCode).toHaveBeenCalledWith("https://api.papajohns.cr", CLIENT, "j@example.com");
    expect(challenge.startsWith("v1.")).toBe(true);
    expect(JSON.parse(openSecret(challenge))).toMatchObject({ userId: USER, key: FOOD, email: "j@example.com", session: "sess" });
    expect(calls.insert).toHaveLength(0);
  });

  it("confirms the code and stores the sign-in it earns, sealed, never a password", async () => {
    const challenge = await ask();
    vi.mocked(pj.confirmCode).mockResolvedValueOnce({ ok: true, session: { idToken: "id", email: "j@example.com" }, refreshToken: "rt" });
    inserted.push([row({ integrationKey: FOOD, accountEmail: "j@example.com", credentialsSealed: "sealed" })]);

    await confirmIntegrationCode(USER, { key: FOOD, code: "123456", challenge }, NOW);

    expect(pj.confirmCode).toHaveBeenCalledWith(CLIENT, { username: "user-123", session: "sess" }, "j@example.com", "123456");
    const stored = calls.insert[0] as { credentialsSealed: string; accountEmail: string };
    expect(stored.accountEmail).toBe("j@example.com");
    expect(stored.credentialsSealed.startsWith("v1.")).toBe(true);
    expect(readStoredSignIn(openSecret(stored.credentialsSealed))).toEqual({ refreshToken: "rt", username: "user-123" });
  });

  it("hands back the challenge Cognito moved to after a typo, same request, same clock", async () => {
    const challenge = await ask();
    vi.mocked(pj.confirmCode).mockResolvedValueOnce({ ok: false, retry: { username: "user-123", session: "sess-2" } });
    const result = await confirmIntegrationCode(USER, { key: FOOD, code: "123465", challenge }, NOW);
    expect(result.status).toBe("wrong-code");
    const next = JSON.parse(openSecret((result as { challenge: string }).challenge));
    expect(next).toEqual({ ...JSON.parse(openSecret(challenge)), session: "sess-2" });
    expect(calls.insert).toHaveLength(0);
  });

  it("stores nothing when the code is refused", async () => {
    const challenge = await ask();
    vi.mocked(pj.confirmCode).mockRejectedValueOnce(new Refusal("wrong code"));
    await expect(confirmIntegrationCode(USER, { key: FOOD, code: "000000", challenge }, NOW)).rejects.toThrow("wrong code");
    expect(calls.insert).toHaveLength(0);
  });

  it("refuses a challenge asked by another account, one that is old, and one that is not ours", async () => {
    const challenge = await ask();
    const other = "00000000-0000-4000-8000-000000000002";
    await expect(confirmIntegrationCode(other, { key: FOOD, code: "123456", challenge }, NOW)).rejects.toThrow(/Ask for a new code/);
    const later = new Date(NOW.getTime() + 16 * 60_000);
    await expect(confirmIntegrationCode(USER, { key: FOOD, code: "123456", challenge }, later)).rejects.toThrow(/Ask for a new code/);
    await expect(confirmIntegrationCode(USER, { key: FOOD, code: "123456", challenge: "v1.a.b.c" }, NOW)).rejects.toThrow(
      /Ask for a new code/
    );
    expect(pj.confirmCode).not.toHaveBeenCalled();
  });

  it("is not for the barbershop, and a password is not for Papa John's", async () => {
    await expect(requestIntegrationCode(USER, { key: KEY, email: "j@example.com" })).rejects.toBeInstanceOf(Refusal);
    await expect(connectIntegration(USER, { key: FOOD, email: "j@example.com", password: "pw" })).rejects.toThrow(/code sent to your email/);
    expect(pj.requestCode).not.toHaveBeenCalled();
    expect(bewe.login).not.toHaveBeenCalled();
  });

  it("reads a stored sign-in, and nothing out of an old password", () => {
    expect(readStoredSignIn("hunter2")).toBeNull();
    expect(readStoredSignIn('{"refreshToken":"","username":"u"}')).toBeNull();
    expect(readStoredSignIn('{"refreshToken":"rt","username":"u"}')).toEqual({ refreshToken: "rt", username: "u" });
    expect(readStoredSignIn('{"refreshToken":"rt","username":"u","idToken":"a.b.c","idTokenExpiresAt":5}')).toEqual({
      refreshToken: "rt",
      username: "u",
      idToken: "a.b.c",
      idTokenExpiresAt: 5,
    });
    expect(readStoredSignIn('{"refreshToken":"rt","username":"u","idToken":"a.b.c"}')).toEqual({ refreshToken: "rt", username: "u" });
  });
});

describe("cancelAppointment", () => {
  // NOW is 2026-12-11 12:00 at the shop; APPOINTMENT is 2026-12-14 at 10:00 there.
  const connected = (appointments: { bookingId: string | null }[] = [APPOINTMENT]): void => {
    const sealed = row({ accountEmail: "j@example.com", credentialsSealed: sealSecret("pw"), settings: { appointments } });
    // openCredentials, then forgetAppointment's own read.
    selects.push([sealed], [sealed]);
    vi.mocked(bewe.login).mockResolvedValueOnce({ token: "t", client: {} as never });
  };

  it("cancels it at the shop by its booking id, then forgets it and takes its task off the board", async () => {
    connected();
    vi.mocked(bewe.getCancelRules).mockResolvedValueOnce({ allowed: true, minimumMinutes: 30 });
    vi.mocked(bewe.cancelBooking).mockResolvedValueOnce(undefined);
    await cancelAppointment(USER, { key: KEY, day: "2026-12-14", hour: "10:00" }, NOW);
    expect(bewe.cancelBooking).toHaveBeenCalledWith(expect.objectContaining({ token: "t" }), "bk0");
    expect(calls.update[0]).toMatchObject({ settings: { appointments: [] } });
    expect(board.takeAppointmentOffBoard).toHaveBeenCalledWith(USER, "task-1");
  });

  it("finds the booking in the shop's record when it was stored without an id", async () => {
    connected([{ ...APPOINTMENT, bookingId: null }]);
    vi.mocked(bewe.getCancelRules).mockResolvedValueOnce({ allowed: true, minimumMinutes: 30 });
    vi.mocked(bewe.getBookings).mockResolvedValueOnce([
      { id: "old", day: "2026-12-14", hour: "10:00", services: [], serviceIds: [], employeeId: null, employee: null, state: "res_client_rejected" },
      { id: "live", day: "2026-12-14", hour: "10:00", services: [], serviceIds: [], employeeId: null, employee: null, state: "confirmed" },
    ]);
    await cancelAppointment(USER, { key: KEY, day: "2026-12-14", hour: "10:00" }, NOW);
    expect(bewe.cancelBooking).toHaveBeenCalledWith(expect.anything(), "live");
  });

  it("refuses when the shop takes no cancellations online, asking nothing of it", async () => {
    connected();
    vi.mocked(bewe.getCancelRules).mockResolvedValueOnce({ allowed: false, minimumMinutes: 30 });
    await expect(cancelAppointment(USER, { key: KEY, day: "2026-12-14", hour: "10:00" }, NOW)).rejects.toThrow(/Call it to cancel/);
    expect(bewe.cancelBooking).not.toHaveBeenCalled();
  });

  it("refuses closer to the start than the shop allows, on the shop's clock", async () => {
    connected();
    vi.mocked(bewe.getCancelRules).mockResolvedValueOnce({ allowed: true, minimumMinutes: 30 });
    // 09:40 at the shop (15:40 UTC) on the day: 20 minutes before 10:00.
    const late = new Date("2026-12-14T15:40:00Z");
    await expect(cancelAppointment(USER, { key: KEY, day: "2026-12-14", hour: "10:00" }, late)).rejects.toThrow(/less than 30 minutes/);
    expect(bewe.cancelBooking).not.toHaveBeenCalled();
  });

  it("only forgets one the shop no longer has", async () => {
    connected([{ ...APPOINTMENT, bookingId: null }]);
    vi.mocked(bewe.getCancelRules).mockResolvedValueOnce({ allowed: true, minimumMinutes: 30 });
    vi.mocked(bewe.getBookings).mockResolvedValueOnce([]);
    await expect(cancelAppointment(USER, { key: KEY, day: "2026-12-14", hour: "10:00" }, NOW)).rejects.toThrow(/no longer has/);
    expect(bewe.cancelBooking).not.toHaveBeenCalled();
    expect(calls.update[0]).toMatchObject({ settings: { appointments: [] } });
  });

  it("keeps the appointment when the shop refuses to cancel it", async () => {
    connected();
    vi.mocked(bewe.getCancelRules).mockResolvedValueOnce({ allowed: true, minimumMinutes: 30 });
    vi.mocked(bewe.cancelBooking).mockRejectedValueOnce(new Refusal("The barbershop did not cancel it"));
    await expect(cancelAppointment(USER, { key: KEY, day: "2026-12-14", hour: "10:00" }, NOW)).rejects.toThrow(/did not cancel/);
    expect(calls.update).toHaveLength(0);
  });
});
