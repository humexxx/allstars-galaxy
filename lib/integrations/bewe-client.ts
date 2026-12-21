import "server-only";

import { Refusal } from "@/lib/errors/refusal";

/**
 * BEWE (api.bewe.co) is the agenda behind a shop's "Agenda ahora" button.
 * There is no published API: these are the calls its own booking widget makes
 * (read from the widget's store, December 2026), so a change on their side
 * shows up here as a `BeweError`. Every call sends `from=o_widget`, as the
 * widget does.
 *
 *   GET  /centers/:center?treatments=true          the services, with prices
 *   GET  /treatments/:treatment/employees           who performs one
 *   GET  /treatments/hours-with-price               free start times for a day
 *   POST /users/login                               { username, password, centerId } → token
 *   POST /centers/:center/booking                   the appointment (Bearer token)
 *   GET  /users/bookings                            the client's own bookings, past and ahead (Bearer token)
 *   POST /users/bookings/:booking/cancel            cancels one (Bearer token)
 *
 * Employees are identified by their RESOURCE id (`idResource`): the hours
 * call answers nothing for the employee id.
 */
const API = "https://api.bewe.co/v1";

/** `BEWE_API_BASE_URL` points it at a stand-in (local testing); production leaves it unset. */
function apiBase(): string {
  return process.env.BEWE_API_BASE_URL || API;
}
const TIMEOUT_MS = 15_000;

export class BeweError extends Error {}

export type BeweService = {
  id: string;
  name: string;
  category: string;
  minutes: number;
  /** What the client pays, tax included, in the shop's currency. */
  price: number;
  description: string;
};

/** `id` is the RESOURCE id the hours call takes; `employeeId` is the one a booking names. */
export type BeweEmployee = { id: string; employeeId: string; name: string };

export type BeweSlot = { hour: string; price: number; discountReasons: unknown[] };

export type BeweHours = {
  day: string;
  slots: BeweSlot[];
  /** Passed back unchanged when booking, as the widget does. */
  applySubsOrPack: unknown;
};

export type BeweSession = {
  token: string;
  client: { name: string; lastname: string; email: string; phone: string; address: string };
};

type Query = Record<string, string | number | string[] | undefined>;

function url(path: string, query: Query = {}): string {
  const params = new URLSearchParams({ from: "o_widget" });
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined) continue;
    // axios' array form, which is what the API parses.
    if (Array.isArray(v)) for (const item of v) params.append(`${k}[]`, item);
    else params.set(k, String(v));
  }
  return `${apiBase()}${path}?${params}`;
}

async function call<T>(input: string, init: RequestInit = {}): Promise<{ status: number; body: T | null }> {
  let res: Response;
  try {
    res = await fetch(input, {
      ...init,
      headers: { Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (err) {
    throw new BeweError(`BEWE did not answer: ${err instanceof Error ? err.message : String(err)}`);
  }
  const text = await res.text();
  let body: T | null = null;
  try {
    body = text ? (JSON.parse(text) as T) : null;
  } catch {
    body = null;
  }
  return { status: res.status, body };
}

function ok<T>(r: { status: number; body: T | null }, what: string): T {
  if (r.status < 200 || r.status >= 300 || r.body === null) throw new BeweError(`BEWE ${what} answered ${r.status}`);
  return r.body;
}

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const obj = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

type RawTreatment = {
  _id?: string;
  id?: string;
  name?: string;
  category?: string;
  avgtime?: number;
  pvp?: number;
  price?: number;
  tax?: number;
  description?: string;
  allowBook?: boolean;
};

export async function getServices(centerId: string): Promise<BeweService[]> {
  const center = ok(
    await call<{ treatments?: RawTreatment[] }>(url(`/centers/${centerId}`, { treatments: "true" })),
    "services"
  );
  return (center.treatments ?? []).flatMap((t) => {
    const id = str(t._id ?? t.id);
    if (!id || t.allowBook === false) return [];
    // `pvp` is the price shown to clients; `price` is before tax.
    const price = num(t.pvp) || Math.round(num(t.price) * (1 + num(t.tax) / 100));
    return [{ id, name: str(t.name).trim(), category: str(t.category), minutes: num(t.avgtime), price, description: str(t.description).trim() }];
  });
}

export async function getEmployees(serviceId: string): Promise<BeweEmployee[]> {
  const rows = ok(
    await call<{ id?: string; name?: string; idResource?: string }[]>(
      url(`/treatments/${serviceId}/employees`, { withResource: "true" })
    ),
    "employees"
  );
  return rows.flatMap((e) => (e.idResource ? [{ id: e.idResource, employeeId: str(e.id), name: str(e.name) }] : []));
}

export async function getHours(params: {
  serviceId: string;
  day: string;
  employeeId?: string | null;
  timezoneOffset: number;
}): Promise<BeweHours> {
  const r = ok(
    await call<{
      hours?: string[];
      day?: string;
      priceHour?: Record<string, { hour: string; price: number; discountReasons?: unknown[] }[]>;
      applySubsOrPack?: unknown;
    }>(
      url("/treatments/hours-with-price", {
        r: Math.floor(Math.random() * 1e9),
        timezoneOffset: params.timezoneOffset,
        date: params.day,
        treatmentIds: [params.serviceId],
        employeeIds: params.employeeId ? [params.employeeId] : undefined,
      })
    ),
    "hours"
  );
  const prices = new Map((r.priceHour?.[params.serviceId] ?? []).map((p) => [p.hour, p]));
  return {
    day: r.day ?? params.day,
    slots: (r.hours ?? []).map((hour) => ({
      hour,
      price: num(prices.get(hour)?.price),
      discountReasons: prices.get(hour)?.discountReasons ?? [],
    })),
    applySubsOrPack: r.applySubsOrPack ?? null,
  };
}

/** Signs in as the shop's client. A wrong email or password is a `Refusal` the user reads. */
export async function login(centerId: string, email: string, password: string): Promise<BeweSession> {
  const r = await call<{ token?: string; user?: Record<string, unknown> }>(url("/users/login"), {
    method: "POST",
    body: JSON.stringify({ username: email, password, centerId }),
  });
  if (r.status === 401 || r.status === 403 || r.status === 404) {
    throw new Refusal("The barbershop's booking system did not accept that email and password");
  }
  const body = ok(r, "login");
  if (!body.token || !body.user) throw new BeweError("BEWE login answered without a token");
  const u = body.user;
  return {
    token: body.token,
    client: { name: str(u.name), lastname: str(u.lastname), email: str(u.email) || email, phone: str(u.phone), address: str(u.address) },
  };
}

export type BeweBookingRequest = {
  centerId: string;
  session: BeweSession;
  serviceId: string;
  employeeId: string | null;
  day: string;
  hour: string;
  /** The service's list price and the slot's price, from `getServices` / `getHours`. */
  basePrice: number;
  userPrice: number;
  discountReasons: unknown[];
  applySubsOrPack: unknown;
  comment?: string;
};

/** Books the appointment, the body the widget posts. Returns BEWE's booking id when it gives one. */
export async function book(req: BeweBookingRequest): Promise<{ bookingId: string | null }> {
  const r = await call<Record<string, unknown>>(url(`/centers/${req.centerId}/booking`), {
    method: "POST",
    headers: { Authorization: `Bearer ${req.session.token}` },
    body: JSON.stringify({
      idCommerce: null,
      idCenter: req.centerId,
      agent_name: "booking-widget",
      widget: true,
      from: "o_web",
      idClientCreditCard: "",
      treatmentIds: [req.serviceId],
      employeeIds: req.employeeId ? [req.employeeId] : [],
      hour: req.hour,
      day: req.day,
      comment: req.comment ?? "",
      homeServiceAddress: "",
      paymentMethod: null,
      basePrice: req.basePrice,
      userPrice: req.userPrice,
      discountReasons: req.discountReasons,
      applySubsOrPack: req.applySubsOrPack,
      ...req.session.client,
    }),
  });
  if (r.status === 400 || r.status === 409 || r.status === 422) {
    const message = r.body && typeof r.body.message === "string" ? r.body.message : null;
    throw new Refusal(message ? `The barbershop refused the booking: ${message}` : "That time is no longer available");
  }
  const body = ok(r, "booking");
  const nested = body.booking && typeof body.booking === "object" ? (body.booking as Record<string, unknown>) : null;
  const bookingId = str(body._id) || str(body.id) || str(nested?._id) || null;
  return { bookingId };
}

/** One of the client's bookings as the shop holds it, whoever made it and wherever. */
export type BeweBooking = {
  id: string;
  /** `YYYY-MM-DD` at the shop. */
  day: string;
  /** "14:30", the shop's local time. */
  hour: string;
  services: string[];
  /** The services' ids, which list the barbers that `employeeId` is one of. */
  serviceIds: string[];
  /** The barber's EMPLOYEE id when one was chosen; a booking for "any barber" names none. */
  employeeId: string | null;
  /** The barber's name, when the booking carries it (BEWE's answer does not, so far). */
  employee: string | null;
  /** BEWE's own word: `confirmed`, `charged`, `res_client`, `res_client_rejected`, `res_rejected`, `res_late_cancel`, `deleted`… */
  state: string;
};

function nameOf(value: unknown): string {
  return value && typeof value === "object" ? str((value as { name?: unknown }).name).trim() : "";
}

/**
 * The client's bookings at this shop, as its widget's "Mis reservas" asks for
 * them. The widget shows a day, an hour, the services and a state, and those
 * fields are read the way it reads them. A booking names its barber only by
 * id (`idEmployee`, a string; absent when it was for any barber, which BEWE
 * also tags `no-employee`), so the name comes from `getEmployees`. Classes and events (`bookingType` other than `work`) are
 * not appointments and are left out.
 */
export async function getBookings(centerId: string, session: BeweSession): Promise<BeweBooking[]> {
  const rows = ok(
    await call<unknown>(url("/users/bookings", { center: centerId, waitlist: "true", waitCancel: "true" }), {
      headers: { Authorization: `Bearer ${session.token}` },
    }),
    "bookings"
  );
  if (!Array.isArray(rows)) throw new BeweError("BEWE bookings answered without a list");
  return rows.flatMap((raw): BeweBooking[] => {
    if (!raw || typeof raw !== "object") return [];
    const b = raw as Record<string, unknown>;
    if (b.bookingType != null && b.bookingType !== "work") return [];
    const at = typeof b.day === "string" ? new Date(b.day) : null;
    const hour = /^(\d{1,2}):(\d{2})/.exec(str(b.iniHour));
    if (!at || Number.isNaN(at.getTime()) || !hour) return [];
    const treatments = Array.isArray(b.idTreatment) ? b.idTreatment : [];
    return [
      {
        id: str(b._id) || str(b.id),
        // The day is stored as UTC midnight of the shop's calendar day.
        day: at.toISOString().slice(0, 10),
        hour: `${hour[1].padStart(2, "0")}:${hour[2]}`,
        services: treatments.map(nameOf).filter(Boolean),
        serviceIds: treatments.flatMap((t) => {
          const id = t && typeof t === "object" ? str((t as { _id?: unknown })._id) : "";
          return id ? [id] : [];
        }),
        employeeId: str(b.idEmployee) || str(obj(b.idEmployee)?._id) || null,
        employee: nameOf(b.idEmployee) || null,
        state: str(b.state),
      },
    ];
  });
}

/** What the shop lets a client do about a booking online, from its public settings. */
export type BeweCancelRules = {
  /** The shop lets clients cancel online at all. */
  allowed: boolean;
  /** How long before the start a client can still cancel. */
  minimumMinutes: number;
};

export async function getCancelRules(centerId: string): Promise<BeweCancelRules> {
  const center = ok(
    await call<{ clientCanCancelAppointment?: boolean; minimumCancelTime?: number }>(url(`/centers/${centerId}`)),
    "cancel rules"
  );
  return { allowed: center.clientCanCancelAppointment === true, minimumMinutes: num(center.minimumCancelTime) };
}

/**
 * Cancels one of the client's bookings, as the widget's "cancelar reserva"
 * does. A refusal from the shop (too late, already cancelled) is a `Refusal`
 * with its words when it gives any.
 */
export async function cancelBooking(session: BeweSession, bookingId: string): Promise<void> {
  const r = await call<Record<string, unknown>>(url(`/users/bookings/${encodeURIComponent(bookingId)}/cancel`), {
    method: "POST",
    headers: { Authorization: `Bearer ${session.token}` },
    body: JSON.stringify({}),
  });
  if (r.status >= 400 && r.status < 500) {
    const message = r.body && typeof r.body.message === "string" ? r.body.message : null;
    throw new Refusal(message ? `The barbershop did not cancel it: ${message}` : "The barbershop did not cancel it");
  }
  if (r.status < 200 || r.status >= 300) throw new BeweError(`BEWE cancel answered ${r.status}`);
}
