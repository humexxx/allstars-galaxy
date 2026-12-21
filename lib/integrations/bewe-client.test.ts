import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Refusal } from "@/lib/errors/refusal";

import {
  book,
  BeweError,
  cancelBooking,
  getBookings,
  getCancelRules,
  getEmployees,
  getHours,
  getServices,
  login,
} from "./bewe-client";

const fetchMock = vi.fn();

function answer(status: number, body: unknown): Response {
  return new Response(body === undefined ? "" : JSON.stringify(body), { status });
}

function lastUrl(): URL {
  return new URL(fetchMock.mock.calls.at(-1)![0] as string);
}

function lastInit(): RequestInit {
  return fetchMock.mock.calls.at(-1)![1] as RequestInit;
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const SESSION = {
  token: "tok",
  client: { name: "Jason", lastname: "H", email: "j@example.com", phone: "8888", address: "" },
};

describe("getServices", () => {
  it("reads the center's treatments at the price clients pay, leaving out what cannot be booked", async () => {
    fetchMock.mockResolvedValueOnce(
      answer(200, {
        treatments: [
          { id: "a1", name: "CORTE DE CABELLO ", category: "X", avgtime: 30, pvp: 7700, price: 6814.15, tax: 13 },
          { _id: "a2", name: "BARBA", category: "X", avgtime: 20, price: 1000, tax: 13 },
          { id: "a3", name: "HIDDEN", allowBook: false, pvp: 1 },
        ],
      })
    );
    const services = await getServices("center1");
    expect(lastUrl().pathname).toBe("/v1/centers/center1");
    expect(lastUrl().searchParams.get("treatments")).toBe("true");
    expect(lastUrl().searchParams.get("from")).toBe("o_widget");
    expect(services).toEqual([
      { id: "a1", name: "CORTE DE CABELLO", category: "X", minutes: 30, price: 7700, description: "" },
      { id: "a2", name: "BARBA", category: "X", minutes: 20, price: 1130, description: "" },
    ]);
  });

  it("is a BeweError when BEWE answers an error", async () => {
    fetchMock.mockResolvedValueOnce(answer(500, { message: "boom" }));
    await expect(getServices("c")).rejects.toBeInstanceOf(BeweError);
  });

  it("is a BeweError when BEWE does not answer", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    await expect(getServices("c")).rejects.toBeInstanceOf(BeweError);
  });

  it("goes to the stand-in when BEWE_API_BASE_URL is set", async () => {
    vi.stubEnv("BEWE_API_BASE_URL", "http://127.0.0.1:4010/v1");
    fetchMock.mockResolvedValueOnce(answer(200, { treatments: [] }));
    await getServices("c");
    expect(lastUrl().origin).toBe("http://127.0.0.1:4010");
  });
});

describe("getEmployees", () => {
  it("identifies each barber by the resource id the hours call takes", async () => {
    fetchMock.mockResolvedValueOnce(
      answer(200, [
        { id: "emp1", name: "1-CARLOS", idResource: "res1" },
        { id: "emp2", name: "NO RESOURCE" },
      ])
    );
    expect(await getEmployees("svc")).toEqual([{ id: "res1", employeeId: "emp1", name: "1-CARLOS" }]);
    expect(lastUrl().pathname).toBe("/v1/treatments/svc/employees");
  });
});

describe("getHours", () => {
  it("asks in the widget's array form and pairs each time with its price", async () => {
    fetchMock.mockResolvedValueOnce(
      answer(200, {
        hours: ["09:00", "09:15"],
        day: "2026-12-14",
        priceHour: { svc: [{ hour: "09:00", price: 7700, discountReasons: [] }] },
        applySubsOrPack: { result: false },
      })
    );
    const hours = await getHours({ serviceId: "svc", day: "2026-12-14", employeeId: "res1", timezoneOffset: 360 });
    const url = lastUrl();
    expect(url.pathname).toBe("/v1/treatments/hours-with-price");
    expect(url.searchParams.getAll("treatmentIds[]")).toEqual(["svc"]);
    expect(url.searchParams.getAll("employeeIds[]")).toEqual(["res1"]);
    expect(url.searchParams.get("timezoneOffset")).toBe("360");
    expect(url.searchParams.get("date")).toBe("2026-12-14");
    expect(hours.slots).toEqual([
      { hour: "09:00", price: 7700, discountReasons: [] },
      { hour: "09:15", price: 0, discountReasons: [] },
    ]);
    expect(hours.applySubsOrPack).toEqual({ result: false });
  });

  it("asks for any barber when none is picked", async () => {
    fetchMock.mockResolvedValueOnce(answer(200, { hours: [] }));
    await getHours({ serviceId: "svc", day: "2026-12-14", employeeId: null, timezoneOffset: 360 });
    expect(lastUrl().searchParams.has("employeeIds[]")).toBe(false);
  });
});

describe("login", () => {
  it("signs in for the center and keeps the token and the client's details", async () => {
    fetchMock.mockResolvedValueOnce(
      answer(200, { token: "tok", client: "c1", user: { name: "Jason", lastname: "H", email: "j@example.com", phone: "8888" } })
    );
    const session = await login("center1", "j@example.com", "pw");
    expect(JSON.parse(lastInit().body as string)).toEqual({ username: "j@example.com", password: "pw", centerId: "center1" });
    expect(lastInit().method).toBe("POST");
    expect(session).toEqual({ ...SESSION, client: { ...SESSION.client, address: "" } });
  });

  it("is a Refusal the user reads when BEWE rejects the password", async () => {
    fetchMock.mockResolvedValueOnce(answer(401, { message: "bad" }));
    await expect(login("c", "j@example.com", "wrong")).rejects.toBeInstanceOf(Refusal);
  });
});

describe("book", () => {
  const request = {
    centerId: "center1",
    session: SESSION,
    serviceId: "svc",
    employeeId: "res1",
    day: "2026-12-14",
    hour: "10:00",
    basePrice: 7700,
    userPrice: 7700,
    discountReasons: [],
    applySubsOrPack: null,
  };

  it("posts the widget's body with the bearer token, and returns the booking id", async () => {
    fetchMock.mockResolvedValueOnce(answer(200, { _id: "bk1" }));
    expect(await book(request)).toEqual({ bookingId: "bk1" });
    expect(lastUrl().pathname).toBe("/v1/centers/center1/booking");
    expect((lastInit().headers as Record<string, string>).Authorization).toBe("Bearer tok");
    expect(JSON.parse(lastInit().body as string)).toMatchObject({
      idCenter: "center1",
      treatmentIds: ["svc"],
      employeeIds: ["res1"],
      day: "2026-12-14",
      hour: "10:00",
      basePrice: 7700,
      userPrice: 7700,
      paymentMethod: null,
      name: "Jason",
      email: "j@example.com",
    });
  });

  it("turns BEWE's refusal into one the user reads", async () => {
    fetchMock.mockResolvedValueOnce(answer(400, { message: "Hora no disponible" }));
    await expect(book(request)).rejects.toThrow("Hora no disponible");
  });
});

describe("getBookings", () => {
  it("asks for the client's bookings the way the widget does, with the session's token", async () => {
    fetchMock.mockResolvedValueOnce(answer(200, []));
    await getBookings("center1", SESSION);
    expect(lastUrl().pathname).toBe("/v1/users/bookings");
    expect(lastUrl().searchParams.get("center")).toBe("center1");
    expect(lastUrl().searchParams.get("waitlist")).toBe("true");
    expect(lastUrl().searchParams.get("from")).toBe("o_widget");
    expect(new Headers(lastInit().headers).get("Authorization")).toBe("Bearer tok");
    expect(lastInit().method).toBeUndefined();
  });

  it("reads the day, the hour, the services, their ids, the state, and the barber's id when one was chosen", async () => {
    fetchMock.mockResolvedValueOnce(
      answer(200, [
        {
          _id: "w1",
          bookingType: "work",
          day: "2026-11-28T00:00:00.000Z",
          iniHour: "9:30",
          idTreatment: [{ _id: "t1", name: "CORTE DE CABELLO " }, { _id: "t2", name: "BARBA" }],
          idEmployee: "62952fa32fab359edd62175e",
          state: "charged",
        },
        {
          _id: "w2",
          bookingType: "work",
          day: "2026-10-01T00:00:00.000Z",
          iniHour: "14:00",
          idTreatment: [],
          tags: ["no-employee"],
          state: "res_rejected",
        },
      ])
    );
    expect(await getBookings("c", SESSION)).toEqual([
      {
        id: "w1",
        day: "2026-11-28",
        hour: "09:30",
        services: ["CORTE DE CABELLO", "BARBA"],
        serviceIds: ["t1", "t2"],
        employeeId: "62952fa32fab359edd62175e",
        employee: null,
        state: "charged",
      },
      { id: "w2", day: "2026-10-01", hour: "14:00", services: [], serviceIds: [], employeeId: null, employee: null, state: "res_rejected" },
    ]);
  });

  it("leaves out classes, and rows without a day or an hour it can read", async () => {
    fetchMock.mockResolvedValueOnce(
      answer(200, [
        { _id: "e", bookingType: "event-class", eventClass: { dateStart: "2026-11-01" } },
        { _id: "x", bookingType: "work", day: "nonsense", iniHour: "10:00" },
        { _id: "y", bookingType: "work", day: "2026-11-01T00:00:00.000Z" },
        null,
      ])
    );
    expect(await getBookings("c", SESSION)).toEqual([]);
  });

  it("is a BeweError when the answer is not a list, or an error", async () => {
    fetchMock.mockResolvedValueOnce(answer(200, { bookings: [] }));
    await expect(getBookings("c", SESSION)).rejects.toBeInstanceOf(BeweError);
    fetchMock.mockResolvedValueOnce(answer(401, { code: 401 }));
    await expect(getBookings("c", SESSION)).rejects.toBeInstanceOf(BeweError);
  });
});

describe("cancelling", () => {
  it("reads whether the shop lets clients cancel, and how long before", async () => {
    fetchMock.mockResolvedValueOnce(answer(200, { clientCanCancelAppointment: true, minimumCancelTime: 30 }));
    expect(await getCancelRules("center1")).toEqual({ allowed: true, minimumMinutes: 30 });
    expect(lastUrl().pathname).toBe("/v1/centers/center1");
    fetchMock.mockResolvedValueOnce(answer(200, {}));
    expect(await getCancelRules("center1")).toEqual({ allowed: false, minimumMinutes: 0 });
  });

  it("cancels the booking as the widget does, with the session's token", async () => {
    fetchMock.mockResolvedValueOnce(answer(200, { ok: true }));
    await cancelBooking(SESSION, "bk1");
    expect(lastUrl().pathname).toBe("/v1/users/bookings/bk1/cancel");
    expect(lastInit().method).toBe("POST");
    expect(new Headers(lastInit().headers).get("Authorization")).toBe("Bearer tok");
  });

  it("turns the shop's refusal into words the owner reads, and anything else into a BeweError", async () => {
    fetchMock.mockResolvedValueOnce(answer(400, { message: "Too late" }));
    await expect(cancelBooking(SESSION, "bk1")).rejects.toThrow("The barbershop did not cancel it: Too late");
    fetchMock.mockResolvedValueOnce(answer(500, {}));
    await expect(cancelBooking(SESSION, "bk1")).rejects.toBeInstanceOf(BeweError);
  });
});
