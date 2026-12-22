import "server-only";

import { and, eq, isNotNull } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import { cache } from "react";

import { db } from "@/db";
import { userIntegrations } from "@/db/schema";
import { Refusal } from "@/lib/errors/refusal";
import * as bewe from "@/lib/integrations/bewe-client";
import * as papajohns from "@/lib/integrations/papajohns-client";
import {
  getIntegrationDefinition,
  type IntegrationDefinition,
  type IntegrationKey,
} from "@/lib/integrations/catalog";
import { isEncryptionConfigured, openSecret, sealSecret } from "@/lib/integrations/secret-box";
import { tokenExpiresAt } from "@/lib/integrations/token-expiry";
import { formatSlotHour, prettyBarberName, prettyServiceName } from "@/lib/integrations/format";
import { putAppointmentOnBoard, takeAppointmentOffBoard } from "@/lib/services/appointment-board-service";
import { todayInTimeZone } from "@/lib/utils/date";
import {
  upcomingAppointmentSchema,
  type BookAppointmentData,
  type BookingDayData,
  type ConfirmIntegrationCodeData,
  type ConnectIntegrationData,
  type ForgetAppointmentData,
  type RequestIntegrationCodeData,
} from "@/schemas/integrations";
import type {
  BookingConfirmation,
  BookingDay,
  BookingServiceOption,
  BookingSlot,
  ConfirmCodeResult,
  PastAppointment,
  UpcomingAppointment,
  UserIntegration,
  UserIntegrationRow,
} from "@/types/integrations";

/** How far ahead a booking may be asked for. */
export const BOOKING_HORIZON_DAYS = 60;

export function definition(key: IntegrationKey): IntegrationDefinition {
  const def = getIntegrationDefinition(key);
  if (!def) throw new Refusal("That integration does not exist");
  return def;
}

type BeweProvider = Extract<IntegrationDefinition["provider"], { kind: "bewe-booking" }>;

/** The booking calls only make sense for an integration that books through BEWE. */
function beweProvider(key: IntegrationKey): BeweProvider {
  const { provider } = definition(key);
  if (provider.kind !== "bewe-booking") throw new Refusal("This integration does not take bookings");
  return provider;
}

/**
 * The owner's row with its sealed password opened, for a call made with
 * their own account. Refuses when the integration is not added or connected.
 */
export async function openCredentials(
  userId: string,
  key: IntegrationKey
): Promise<{ row: UserIntegrationRow; email: string; password: string }> {
  const [row] = await db
    .select()
    .from(userIntegrations)
    .where(and(eq(userIntegrations.userId, userId), eq(userIntegrations.integrationKey, key)));
  if (!row) throw new Refusal("Add this integration first");
  if (!row.credentialsSealed || !row.accountEmail) throw new Refusal("Connect your account first");
  try {
    return { row, email: row.accountEmail, password: openSecret(row.credentialsSealed) };
  } catch {
    throw new Refusal("Your saved sign-in can no longer be read. Connect your account again");
  }
}

/**
 * The bookings remembered in a row's settings that are still ahead at the
 * shop, soonest first. Anything that no longer parses is dropped.
 */
export function readAppointments(settings: unknown, today: string): UpcomingAppointment[] {
  const stored = settings && typeof settings === "object" ? (settings as { appointments?: unknown }).appointments : null;
  if (!Array.isArray(stored)) return [];
  return stored
    .flatMap((a) => {
      const parsed = upcomingAppointmentSchema.safeParse(a);
      return parsed.success && parsed.data.day >= today ? [parsed.data] : [];
    })
    .sort((a, b) => `${a.day} ${a.hour}`.localeCompare(`${b.day} ${b.hour}`));
}

/** What a listing reads of a row: whether a sign-in is sealed in it, never the sealed sign-in. */
type IntegrationSummaryRow = Pick<
  UserIntegrationRow,
  "id" | "integrationKey" | "accountEmail" | "lastBookedAt" | "settings" | "createdAt"
> & { connected: boolean };

function summaryToUserIntegration(row: IntegrationSummaryRow, now: Date): UserIntegration {
  const key = row.integrationKey as IntegrationKey;
  const books = getIntegrationDefinition(key)?.provider.kind === "bewe-booking";
  return {
    id: row.id,
    key,
    accountEmail: row.accountEmail,
    connected: row.connected,
    lastBookedAt: row.lastBookedAt?.toISOString() ?? null,
    upcoming: books ? readAppointments(row.settings, bookingWindow(key, now).first) : [],
    createdAt: row.createdAt.toISOString(),
  };
}

export function toUserIntegration(row: UserIntegrationRow, now: Date = new Date()): UserIntegration {
  return summaryToUserIntegration({ ...row, connected: Boolean(row.credentialsSealed) }, now);
}

/** The account's integrations that the catalog still offers, oldest first. */
export async function listUserIntegrations(userId: string): Promise<UserIntegration[]> {
  const rows = await db
    .select({
      id: userIntegrations.id,
      integrationKey: userIntegrations.integrationKey,
      accountEmail: userIntegrations.accountEmail,
      lastBookedAt: userIntegrations.lastBookedAt,
      settings: userIntegrations.settings,
      createdAt: userIntegrations.createdAt,
      connected: isNotNull(userIntegrations.credentialsSealed),
    })
    .from(userIntegrations)
    .where(eq(userIntegrations.userId, userId))
    .orderBy(userIntegrations.createdAt);
  const now = new Date();
  return rows
    .filter((r) => getIntegrationDefinition(r.integrationKey))
    .map((r) => summaryToUserIntegration({ ...r, connected: Boolean(r.connected) }, now));
}

/** `listUserIntegrations` read once per request, for the server components that each need it. */
export const listUserIntegrationsCached = cache(listUserIntegrations);

export async function getUserIntegration(userId: string, key: IntegrationKey): Promise<UserIntegration | null> {
  const [row] = await db
    .select()
    .from(userIntegrations)
    .where(and(eq(userIntegrations.userId, userId), eq(userIntegrations.integrationKey, key)));
  return row ? toUserIntegration(row) : null;
}

/** Adds it to the account; adding one already there changes nothing. */
export async function addIntegration(userId: string, key: IntegrationKey): Promise<UserIntegration> {
  definition(key);
  const [inserted] = await db
    .insert(userIntegrations)
    .values({ userId, integrationKey: key })
    .onConflictDoNothing()
    .returning();
  if (inserted) return toUserIntegration(inserted);
  const existing = await getUserIntegration(userId, key);
  if (!existing) throw new Error("Integration row missing after insert");
  return existing;
}

/** Removes it and the sealed credential with it. */
export async function removeIntegration(userId: string, key: IntegrationKey): Promise<void> {
  await db
    .delete(userIntegrations)
    .where(and(eq(userIntegrations.userId, userId), eq(userIntegrations.integrationKey, key)));
}

/**
 * Checks the email and password against the provider first, so a typo is
 * caught now and not at booking time, then stores the password sealed.
 */
export async function connectIntegration(userId: string, data: ConnectIntegrationData): Promise<UserIntegration> {
  const def = definition(data.key);
  if (!isEncryptionConfigured()) {
    throw new Refusal("Credential storage is not set up on this server (INTEGRATIONS_ENCRYPTION_KEY)");
  }
  if (def.provider.kind !== "bewe-booking") throw new Refusal(`${def.name} signs in with a code sent to your email, not a password`);
  await bewe.login(def.provider.centerId, data.email, data.password);
  const sealed = sealSecret(data.password);
  const [connected] = await db
    .insert(userIntegrations)
    .values({ userId, integrationKey: data.key, accountEmail: data.email, credentialsSealed: sealed })
    .onConflictDoUpdate({
      target: [userIntegrations.userId, userIntegrations.integrationKey],
      set: { accountEmail: data.email, credentialsSealed: sealed, updatedAt: new Date() },
    })
    .returning();
  if (!connected) throw new Error("Integration row missing after connect");
  return toUserIntegration(connected);
}

type PapaJohnsProvider = Extract<IntegrationDefinition["provider"], { kind: "papajohns-order" }>;

function codeProvider(key: IntegrationKey): PapaJohnsProvider {
  const { provider } = definition(key);
  if (provider.kind !== "papajohns-order") throw new Refusal("This integration signs in with a password");
  return provider;
}

/** How long a requested code may still be confirmed; the provider's own limit is shorter. */
const CODE_WINDOW_MS = 15 * 60_000;

/**
 * What is kept, sealed, of a Papa John's sign-in: there is no password to
 * keep. The last session token rides along until it expires, so a page view
 * does not renew the sign-in every time.
 */
export type StoredSignIn = { refreshToken: string; username: string; idToken?: string; idTokenExpiresAt?: number };

/** The stored sign-in out of what `openCredentials` opened, or null when it is not one. */
export function readStoredSignIn(opened: string): StoredSignIn | null {
  try {
    const v: unknown = JSON.parse(opened);
    if (!v || typeof v !== "object") return null;
    const { refreshToken, username, idToken, idTokenExpiresAt } = v as Record<string, unknown>;
    if (typeof refreshToken !== "string" || !refreshToken || typeof username !== "string") return null;
    return typeof idToken === "string" && idToken && typeof idTokenExpiresAt === "number"
      ? { refreshToken, username, idToken, idTokenExpiresAt }
      : { refreshToken, username };
  } catch {
    return null;
  }
}

/** The sign-in to seal: the refresh token, and the session token while its expiry can be read. */
export function storedSignIn(refreshToken: string, username: string, idToken: string): StoredSignIn {
  const idTokenExpiresAt = tokenExpiresAt(idToken);
  return idTokenExpiresAt ? { refreshToken, username, idToken, idTokenExpiresAt } : { refreshToken, username };
}

/**
 * First half of connecting an account that has no password: the provider
 * emails a code. What comes back is the challenge, sealed, for the browser to
 * hand to `confirmIntegrationCode` with the code; it names the account it
 * was asked for, so it cannot finish a sign-in for another one.
 */
export async function requestIntegrationCode(
  userId: string,
  data: RequestIntegrationCodeData,
  now: Date = new Date()
): Promise<{ challenge: string }> {
  const provider = codeProvider(data.key);
  if (!isEncryptionConfigured()) {
    throw new Refusal("Credential storage is not set up on this server (INTEGRATIONS_ENCRYPTION_KEY)");
  }
  // Lower-cased, as the site sends it: every later call carries it in a header.
  const email = data.email.trim().toLowerCase();
  const { username, session } = await papajohns.requestCode(provider.apiBase, provider.cognitoClientId, email);
  return {
    challenge: sealSecret(JSON.stringify({ userId, key: data.key, email, username, session, at: now.getTime() })),
  };
}

/** Second half: the code. Stores the sign-in it earns, sealed, and the email it belongs to. */
export async function confirmIntegrationCode(
  userId: string,
  data: ConfirmIntegrationCodeData,
  now: Date = new Date()
): Promise<ConfirmCodeResult> {
  const provider = codeProvider(data.key);
  const stale = new Refusal("That code request is no longer valid. Ask for a new code");
  let asked: Record<string, unknown>;
  try {
    asked = JSON.parse(openSecret(data.challenge)) as Record<string, unknown>;
  } catch {
    throw stale;
  }
  const { email, username, session, at } = asked;
  if (
    asked.userId !== userId ||
    asked.key !== data.key ||
    typeof email !== "string" ||
    typeof username !== "string" ||
    typeof session !== "string" ||
    typeof at !== "number" ||
    now.getTime() - at > CODE_WINDOW_MS
  ) {
    throw stale;
  }
  const signIn = await papajohns.confirmCode(provider.cognitoClientId, { username, session }, email, data.code);
  if (!signIn.ok) {
    // Same request, same clock: a retry never stretches the window.
    return { status: "wrong-code", challenge: sealSecret(JSON.stringify({ ...asked, session: signIn.retry.session })) };
  }
  const stored = storedSignIn(signIn.refreshToken, username, signIn.session.idToken);
  const sealed = sealSecret(JSON.stringify(stored));
  const [connected] = await db
    .insert(userIntegrations)
    .values({ userId, integrationKey: data.key, accountEmail: email, credentialsSealed: sealed })
    .onConflictDoUpdate({
      target: [userIntegrations.userId, userIntegrations.integrationKey],
      set: { accountEmail: email, credentialsSealed: sealed, updatedAt: now },
    })
    .returning();
  if (!connected) throw new Error("Integration row missing after connect");
  return { status: "connected", integration: toUserIntegration(connected) };
}

/** Forgets the credential; the integration stays added. */
export async function disconnectIntegration(userId: string, key: IntegrationKey): Promise<void> {
  await db
    .update(userIntegrations)
    .set({ accountEmail: null, credentialsSealed: null, updatedAt: new Date() })
    .where(and(eq(userIntegrations.userId, userId), eq(userIntegrations.integrationKey, key)));
}

/** The shop's public catalogue changes a few times a year and answers slowly. */
const CATALOGUE_REVALIDATE_S = 60 * 60;

/**
 * The shop's services and the barbers for each, cached for what is only
 * shown. Booking reads both live, so a price or a barber changed within the
 * hour is caught before anything is booked. A failed read is not cached and
 * reaches the caller as BEWE's own error.
 */
const catalogueServices = unstable_cache(bewe.getServices, ["bewe-services"], { revalidate: CATALOGUE_REVALIDATE_S });
const catalogueEmployees = unstable_cache(bewe.getEmployees, ["bewe-employees"], { revalidate: CATALOGUE_REVALIDATE_S });

export async function getBookingServices(key: IntegrationKey): Promise<BookingServiceOption[]> {
  const services = await catalogueServices(beweProvider(key).centerId);
  return services.map(({ id, name, category, minutes, price }) => ({ id, name, category, minutes, price }));
}

/** The shop's today, and the last day a booking may be asked for. */
export function bookingWindow(key: IntegrationKey, now: Date = new Date()): { first: string; last: string } {
  const today = todayInTimeZone(beweProvider(key).timeZone, now);
  const last = new Date(today);
  last.setUTCDate(last.getUTCDate() + BOOKING_HORIZON_DAYS);
  return { first: today.toISOString().slice(0, 10), last: last.toISOString().slice(0, 10) };
}

function assertInWindow(key: IntegrationKey, day: string, now: Date): void {
  const { first, last } = bookingWindow(key, now);
  if (day < first) throw new Refusal("That day has already passed");
  if (day > last) throw new Refusal(`Bookings open up to ${BOOKING_HORIZON_DAYS} days ahead`);
}

/**
 * The shop only says who is free when asked about one barber at a time, so a
 * day is one question for the shop as a whole and one per barber. A barber
 * whose answer fails reads as not free; the shop's own answer failing fails.
 */
export async function getBookingDay(data: BookingDayData, now: Date = new Date()): Promise<BookingDay> {
  const provider = beweProvider(data.key);
  assertInWindow(data.key, data.day, now);
  const ask = (employeeId: string | null): Promise<BookingSlot[]> =>
    bewe
      .getHours({ serviceId: data.serviceId, employeeId, day: data.day, timezoneOffset: provider.timezoneOffset })
      .then((hours) => hours.slots.map(({ hour, price }) => ({ hour, price })));

  const [slots, listed] = await Promise.all([ask(null), catalogueEmployees(data.serviceId)]);
  const employees = listed.map(({ id, name }) => ({ id, name }));
  if (slots.length === 0) return { slots, barbers: employees.map((e) => ({ ...e, slots: [] })) };
  const barbers = await Promise.all(
    employees.map(async (e) => ({ ...e, slots: await ask(e.id).catch((): BookingSlot[] => []) }))
  );
  return { slots, barbers };
}

const CANCELLED: Record<string, PastAppointment["cancelled"]> = {
  res_client_rejected: "by-you",
  res_late_cancel: "late",
  res_rejected: "by-shop",
};

/** What the history shows at most: about four years of a monthly haircut. */
const HISTORY_LIMIT = 50;

/**
 * The owner's appointments at the shop that are over, newest first, read from
 * the shop's own record with the owner's account: the ones booked from here,
 * on its site, by phone or at the counter. Nothing is stored. "Over" is a day
 * that has passed at the shop, the same line the upcoming ones are drawn by, so
 * today's appointment is never in both lists.
 */
export async function getPastAppointments(
  userId: string,
  key: IntegrationKey,
  now: Date = new Date()
): Promise<PastAppointment[]> {
  const provider = beweProvider(key);
  const { email, password } = await openCredentials(userId, key);
  const session = await bewe.login(provider.centerId, email, password);
  const bookings = await bewe.getBookings(provider.centerId, session);

  const today = bookingWindow(key, now).first;
  const past = bookings
    .filter((b) => b.state !== "deleted")
    .map((b) => ({ ...b, cancelled: CANCELLED[b.state] ?? null }))
    .filter((b) => b.day < today)
    .sort((a, b) => `${b.day} ${b.hour}`.localeCompare(`${a.day} ${a.hour}`))
    .slice(0, HISTORY_LIMIT);

  const names = await barberNames(past.filter((b) => b.employeeId && !b.employee));
  return past.map((b, index) => ({
    id: b.id || `${b.day} ${b.hour} ${index}`,
    day: b.day,
    hour: b.hour,
    services: b.services,
    barber: b.employee ?? (b.employeeId ? (names.get(b.employeeId) ?? null) : null),
    anyBarber: !b.employeeId && !b.employee,
    cancelled: b.cancelled,
  }));
}

/**
 * The barbers' names behind the employee ids the bookings carry, from the
 * shop's public list of who performs each booked service: one question per
 * service. A barber who has left is no longer listed and stays unnamed; a
 * list that fails to load only loses its names.
 */
async function barberNames(bookings: bewe.BeweBooking[]): Promise<Map<string, string>> {
  const services = [...new Set(bookings.flatMap((b) => b.serviceIds))];
  const lists = await Promise.all(services.map((id) => catalogueEmployees(id).catch((): bewe.BeweEmployee[] => [])));
  return new Map(lists.flat().flatMap((e) => (e.employeeId && e.name ? [[e.employeeId, e.name] as const] : [])));
}

/**
 * Books it with the owner's own account: opens the sealed password, signs in,
 * checks the time is still free at the price shown, and posts the booking.
 */
export async function bookAppointment(
  userId: string,
  data: BookAppointmentData,
  now: Date = new Date()
): Promise<BookingConfirmation> {
  const provider = beweProvider(data.key);
  assertInWindow(data.key, data.day, now);
  const { row, email, password } = await openCredentials(userId, data.key);

  const [services, employees, hours, session] = await Promise.all([
    bewe.getServices(provider.centerId),
    data.employeeId ? bewe.getEmployees(data.serviceId) : Promise.resolve([]),
    bewe.getHours({
      serviceId: data.serviceId,
      employeeId: data.employeeId,
      day: data.day,
      timezoneOffset: provider.timezoneOffset,
    }),
    bewe.login(provider.centerId, email, password),
  ]);

  const service = services.find((s) => s.id === data.serviceId);
  if (!service) throw new Refusal("That service is no longer offered online");
  const employee = data.employeeId ? employees.find((e) => e.id === data.employeeId) : null;
  if (data.employeeId && !employee) throw new Refusal("That barber does not do this service");
  const slot = hours.slots.find((s) => s.hour === data.hour);
  if (!slot) throw new Refusal("That time was just taken. Pick another one");

  const { bookingId } = await bewe.book({
    centerId: provider.centerId,
    session,
    serviceId: service.id,
    employeeId: data.employeeId,
    day: data.day,
    hour: data.hour,
    basePrice: service.price,
    userPrice: slot.price || service.price,
    discountReasons: slot.discountReasons,
    applySubsOrPack: hours.applySubsOrPack,
    comment: data.comment,
  });

  const price = slot.price || service.price;
  const booked = {
    bookingId,
    serviceName: service.name,
    employeeName: employee?.name ?? null,
    day: data.day,
    hour: data.hour,
    price,
  };

  // The shop has the booking from here on: nothing below may read as a failure.
  let taskId: string | null = null;
  try {
    const name = definition(data.key).name;
    taskId = await putAppointmentOnBoard(userId, {
      title: `${prettyServiceName(service.name)} at ${name}, ${formatSlotHour(data.hour)}`,
      description: `${employee ? `With ${prettyBarberName(employee.name)}. ` : ""}Booked from Integrations.`,
      day: data.day,
    });
  } catch (err) {
    console.error("[integrations] appointment not written on the board:", err);
  }
  try {
    const today = bookingWindow(data.key, now).first;
    const kept = row.settings && typeof row.settings === "object" ? row.settings : {};
    await db
      .update(userIntegrations)
      .set({
        lastBookedAt: now,
        updatedAt: now,
        settings: { ...kept, appointments: [...readAppointments(row.settings, today), { ...booked, taskId }] },
      })
      .where(eq(userIntegrations.id, row.id));
  } catch (err) {
    console.error("[integrations] appointment booked but not remembered:", err);
  }

  return { ...booked, onBoard: taskId !== null };
}

/**
 * Stops showing a remembered booking and takes its task off the board. The
 * booking itself is the shop's: this cancels nothing there.
 */
export async function forgetAppointment(userId: string, data: ForgetAppointmentData, now: Date = new Date()): Promise<void> {
  beweProvider(data.key);
  const [row] = await db
    .select()
    .from(userIntegrations)
    .where(and(eq(userIntegrations.userId, userId), eq(userIntegrations.integrationKey, data.key)));
  if (!row) throw new Refusal("Add this integration first");
  const upcoming = readAppointments(row.settings, bookingWindow(data.key, now).first);
  const gone = upcoming.find((a) => a.day === data.day && a.hour === data.hour);
  if (!gone) return;
  const kept = row.settings && typeof row.settings === "object" ? row.settings : {};
  await db
    .update(userIntegrations)
    .set({ settings: { ...kept, appointments: upcoming.filter((a) => a !== gone) }, updatedAt: now })
    .where(eq(userIntegrations.id, row.id));
  if (gone.taskId) {
    await takeAppointmentOffBoard(userId, gone.taskId).catch((err: unknown) => {
      console.error("[integrations] appointment's task not removed:", err);
    });
  }
}

/** BEWE states of a booking that no longer stands: cancelled by anyone, or deleted. */
const GONE = new Set(["deleted", "res_client_rejected", "res_rejected", "res_late_cancel"]);

/**
 * Cancels an appointment booked from here, at the shop, with the owner's own
 * account. It is refused when the shop does not let clients cancel online, or
 * when it is closer to the start than the shop allows (its `minimumCancelTime`,
 * on the shop's clock); then the owner calls the shop. A booking the shop no
 * longer has is only forgotten here. Once the shop has cancelled it, the
 * appointment leaves the list and its task leaves the board.
 */
export async function cancelAppointment(userId: string, data: ForgetAppointmentData, now: Date = new Date()): Promise<void> {
  const provider = beweProvider(data.key);
  const { row, email, password } = await openCredentials(userId, data.key);
  const appointment = readAppointments(row.settings, bookingWindow(data.key, now).first).find(
    (a) => a.day === data.day && a.hour === data.hour
  );
  if (!appointment) throw new Refusal("That appointment is no longer here");

  const rules = await bewe.getCancelRules(provider.centerId);
  if (!rules.allowed) throw new Refusal("The barbershop does not take cancellations online. Call it to cancel");
  // The day and hour are the shop's; its offset is minutes behind UTC (Costa Rica, no DST).
  const [y, m, d] = data.day.split("-").map(Number);
  const [h, min] = data.hour.split(":").map(Number);
  const startsAt = Date.UTC(y, m - 1, d, h, min) + provider.timezoneOffset * 60_000;
  if (now.getTime() > startsAt - rules.minimumMinutes * 60_000) {
    throw new Refusal(`It is less than ${rules.minimumMinutes} minutes to the appointment. Call the barbershop to cancel`);
  }

  const session = await bewe.login(provider.centerId, email, password);
  let bookingId = appointment.bookingId;
  if (!bookingId) {
    const match = (await bewe.getBookings(provider.centerId, session)).find(
      (b) => b.day === data.day && b.hour === data.hour && !GONE.has(b.state)
    );
    if (!match?.id) {
      await forgetAppointment(userId, data, now);
      throw new Refusal("The barbershop no longer has this appointment, so it is no longer shown here");
    }
    bookingId = match.id;
  }
  await bewe.cancelBooking(session, bookingId);
  // Cancelled at the shop: nothing after this may read as a failure.
  await forgetAppointment(userId, data, now).catch((err: unknown) => {
    console.error("[integrations] cancelled appointment still listed:", err);
  });
}
