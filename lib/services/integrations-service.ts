import "server-only";

import { and, eq } from "drizzle-orm";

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
import { formatSlotHour, prettyBarberName, prettyServiceName } from "@/lib/integrations/format";
import { putAppointmentOnBoard, takeAppointmentOffBoard } from "@/lib/services/appointment-board-service";
import { todayInTimeZone } from "@/lib/utils/date";
import {
  upcomingAppointmentSchema,
  type BookAppointmentData,
  type BookingDayData,
  type ConnectIntegrationData,
  type ForgetAppointmentData,
} from "@/schemas/integrations";
import type {
  BookingConfirmation,
  BookingDay,
  BookingServiceOption,
  BookingSlot,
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

export function toUserIntegration(row: UserIntegrationRow, now: Date = new Date()): UserIntegration {
  const key = row.integrationKey as IntegrationKey;
  const books = getIntegrationDefinition(key)?.provider.kind === "bewe-booking";
  return {
    id: row.id,
    key,
    accountEmail: row.accountEmail,
    connected: Boolean(row.credentialsSealed),
    lastBookedAt: row.lastBookedAt?.toISOString() ?? null,
    upcoming: books ? readAppointments(row.settings, bookingWindow(key, now).first) : [],
    createdAt: row.createdAt.toISOString(),
  };
}

/** The account's integrations that the catalog still offers, oldest first. */
export async function listUserIntegrations(userId: string): Promise<UserIntegration[]> {
  const rows = await db
    .select()
    .from(userIntegrations)
    .where(eq(userIntegrations.userId, userId))
    .orderBy(userIntegrations.createdAt);
  return rows.filter((r) => getIntegrationDefinition(r.integrationKey)).map((r) => toUserIntegration(r));
}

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
  if (def.provider.kind === "bewe-booking") await bewe.login(def.provider.centerId, data.email, data.password);
  else await papajohns.login(def.provider.cognitoClientId, data.email, data.password);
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

/** Forgets the credential; the integration stays added. */
export async function disconnectIntegration(userId: string, key: IntegrationKey): Promise<void> {
  await db
    .update(userIntegrations)
    .set({ accountEmail: null, credentialsSealed: null, updatedAt: new Date() })
    .where(and(eq(userIntegrations.userId, userId), eq(userIntegrations.integrationKey, key)));
}

export async function getBookingServices(key: IntegrationKey): Promise<BookingServiceOption[]> {
  const services = await bewe.getServices(beweProvider(key).centerId);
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

  const [slots, employees] = await Promise.all([ask(null), bewe.getEmployees(data.serviceId)]);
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
 * on its site, by phone or at the counter. Nothing is stored. "Over" is by
 * the shop's clock, and a cancelled one counts whenever it was for.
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
  const clock = new Intl.DateTimeFormat("en-GB", {
    timeZone: provider.timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(now);
  return bookings
    .filter((b) => b.state !== "deleted")
    .map((b) => ({ ...b, cancelled: CANCELLED[b.state] ?? null }))
    .filter((b) => b.cancelled !== null || b.day < today || (b.day === today && b.hour < clock))
    .sort((a, b) => `${b.day} ${b.hour}`.localeCompare(`${a.day} ${a.hour}`))
    .slice(0, HISTORY_LIMIT)
    .map((b, index) => ({
      id: b.id || `${b.day} ${b.hour} ${index}`,
      day: b.day,
      hour: b.hour,
      services: b.services,
      barber: b.employee,
      cancelled: b.cancelled,
    }));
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
