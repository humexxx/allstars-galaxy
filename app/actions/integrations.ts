"use server";

import { revalidatePath } from "next/cache";

import { safe, type ActionResult } from "@/lib/actions/safe";
import { logImpersonatedMutation } from "@/lib/services/impersonation";
import { requireModuleContext } from "@/lib/services/module-access-service";
import {
  addIntegration,
  bookAppointment,
  connectIntegration,
  disconnectIntegration,
  getBookingEmployees,
  getBookingSlots,
  removeIntegration,
} from "@/lib/services/integrations-service";
import {
  getFoodOrderSetup,
  placeFoodOrder,
  quoteFoodOrder,
  saveFoodOrderSettings,
} from "@/lib/services/food-order-service";
import {
  bookAppointmentSchema,
  bookingHoursSchema,
  connectIntegrationSchema,
  foodOrderSettingsSchema,
  integrationKeySchema,
  placeFoodOrderSchema,
  quoteFoodOrderSchema,
  type BookAppointmentData,
  type BookingHoursData,
  type ConnectIntegrationData,
  type FoodOrderSettingsData,
  type PlaceFoodOrderData,
  type QuoteFoodOrderData,
} from "@/schemas/integrations";
import type {
  BookingConfirmation,
  BookingEmployeeOption,
  BookingSlot,
  FoodOrderConfirmation,
  FoodOrderQuote,
  FoodOrderSettings,
  FoodOrderSetup,
  UserIntegration,
} from "@/types/integrations";

const LABEL = "integrations";
const PAGE = "/portal/integrations";

/**
 * A credential and a booking are the account holder's own: an admin
 * impersonating somebody may look at their integrations, never sign in or
 * book as them.
 */
const OWNER_ONLY = "Only the account owner can do this, not while impersonating";

function revalidate(key: string): void {
  revalidatePath(PAGE);
  revalidatePath(`${PAGE}/${key}`);
}

export async function addIntegrationAction(key: string): Promise<ActionResult<UserIntegration>> {
  return safe(LABEL, async () => {
    const ctx = await requireModuleContext("integrations");
    const parsed = integrationKeySchema.safeParse(key);
    if (!parsed.success) return { success: false, error: "That integration does not exist" };
    const integration = await addIntegration(ctx.effectiveUserId, parsed.data);
    await logImpersonatedMutation({
      action: "integrations.add",
      entityTable: "user_integrations",
      entityId: integration.id,
      metadata: { key: parsed.data },
    });
    revalidate(parsed.data);
    return { success: true, data: integration };
  });
}

export async function removeIntegrationAction(key: string): Promise<ActionResult> {
  return safe(LABEL, async () => {
    const ctx = await requireModuleContext("integrations");
    if (ctx.isImpersonating) return { success: false, error: OWNER_ONLY };
    const parsed = integrationKeySchema.safeParse(key);
    if (!parsed.success) return { success: false, error: "That integration does not exist" };
    await removeIntegration(ctx.effectiveUserId, parsed.data);
    revalidate(parsed.data);
    return { success: true };
  });
}

export async function connectIntegrationAction(input: ConnectIntegrationData): Promise<ActionResult<UserIntegration>> {
  return safe(LABEL, async () => {
    const ctx = await requireModuleContext("integrations");
    if (ctx.isImpersonating) return { success: false, error: OWNER_ONLY };
    const parsed = connectIntegrationSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
    const integration = await connectIntegration(ctx.effectiveUserId, parsed.data);
    revalidate(parsed.data.key);
    return { success: true, data: integration };
  });
}

export async function disconnectIntegrationAction(key: string): Promise<ActionResult> {
  return safe(LABEL, async () => {
    const ctx = await requireModuleContext("integrations");
    if (ctx.isImpersonating) return { success: false, error: OWNER_ONLY };
    const parsed = integrationKeySchema.safeParse(key);
    if (!parsed.success) return { success: false, error: "That integration does not exist" };
    await disconnectIntegration(ctx.effectiveUserId, parsed.data);
    revalidate(parsed.data);
    return { success: true };
  });
}

export async function getBookingEmployeesAction(
  key: string,
  serviceId: string
): Promise<ActionResult<BookingEmployeeOption[]>> {
  return safe(LABEL, async () => {
    await requireModuleContext("integrations");
    const parsed = bookingHoursSchema.pick({ key: true, serviceId: true }).safeParse({ key, serviceId });
    if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
    return { success: true, data: await getBookingEmployees(parsed.data.key, parsed.data.serviceId) };
  });
}

export async function getBookingSlotsAction(input: BookingHoursData): Promise<ActionResult<BookingSlot[]>> {
  return safe(LABEL, async () => {
    await requireModuleContext("integrations");
    const parsed = bookingHoursSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
    return { success: true, data: await getBookingSlots(parsed.data) };
  });
}

export async function bookAppointmentAction(input: BookAppointmentData): Promise<ActionResult<BookingConfirmation>> {
  return safe(LABEL, async () => {
    const ctx = await requireModuleContext("integrations");
    if (ctx.isImpersonating) return { success: false, error: OWNER_ONLY };
    const parsed = bookAppointmentSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
    const confirmation = await bookAppointment(ctx.effectiveUserId, parsed.data);
    revalidate(parsed.data.key);
    return { success: true, data: confirmation };
  });
}

/** Reads with the owner's own Papa John's account, so it is owner-only like every call that signs in. */
export async function getFoodOrderSetupAction(key: string): Promise<ActionResult<FoodOrderSetup>> {
  return safe(LABEL, async () => {
    const ctx = await requireModuleContext("integrations");
    if (ctx.isImpersonating) return { success: false, error: OWNER_ONLY };
    const parsed = integrationKeySchema.safeParse(key);
    if (!parsed.success) return { success: false, error: "That integration does not exist" };
    return { success: true, data: await getFoodOrderSetup(ctx.effectiveUserId, parsed.data) };
  });
}

export async function saveFoodOrderSettingsAction(
  input: FoodOrderSettingsData
): Promise<ActionResult<FoodOrderSettings>> {
  return safe(LABEL, async () => {
    const ctx = await requireModuleContext("integrations");
    if (ctx.isImpersonating) return { success: false, error: OWNER_ONLY };
    const parsed = foodOrderSettingsSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
    const settings = await saveFoodOrderSettings(ctx.effectiveUserId, parsed.data);
    revalidate(parsed.data.key);
    return { success: true, data: settings };
  });
}

export async function quoteFoodOrderAction(input: QuoteFoodOrderData): Promise<ActionResult<FoodOrderQuote>> {
  return safe(LABEL, async () => {
    const ctx = await requireModuleContext("integrations");
    if (ctx.isImpersonating) return { success: false, error: OWNER_ONLY };
    const parsed = quoteFoodOrderSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
    return { success: true, data: await quoteFoodOrder(ctx.effectiveUserId, parsed.data) };
  });
}

export async function placeFoodOrderAction(input: PlaceFoodOrderData): Promise<ActionResult<FoodOrderConfirmation>> {
  return safe(LABEL, async () => {
    const ctx = await requireModuleContext("integrations");
    if (ctx.isImpersonating) return { success: false, error: OWNER_ONLY };
    const parsed = placeFoodOrderSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
    const confirmation = await placeFoodOrder(ctx.effectiveUserId, parsed.data);
    revalidate(parsed.data.key);
    return { success: true, data: confirmation };
  });
}
