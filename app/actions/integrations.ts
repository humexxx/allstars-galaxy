"use server";

import { getIntegrationDefinition } from "@/lib/integrations/catalog";
import { revalidatePath } from "next/cache";

import { safe, type ActionResult } from "@/lib/actions/safe";
import { logImpersonatedMutation } from "@/lib/services/impersonation";
import { requireModuleContext } from "@/lib/services/module-access-service";
import {
  addIntegration,
  bookAppointment,
  cancelAppointment,
  forgetAppointment,
  confirmIntegrationCode,
  connectIntegration,
  disconnectIntegration,
  requestIntegrationCode,
  getBookingDay,
  removeIntegration,
} from "@/lib/services/integrations-service";
import {
  getFoodOrderSetup,
  placeFoodOrder,
  quoteFoodOrder,
  removeFoodFavorite,
  saveFoodFavorite,
  saveFoodOrderSettings,
} from "@/lib/services/food-order-service";
import {
  bookAppointmentSchema,
  forgetAppointmentSchema,
  bookingDaySchema,
  confirmIntegrationCodeSchema,
  connectIntegrationSchema,
  requestIntegrationCodeSchema,
  foodOrderSettingsSchema,
  removeFoodFavoriteSchema,
  saveFoodFavoriteSchema,
  integrationKeySchema,
  placeFoodOrderSchema,
  quoteFoodOrderSchema,
  type BookAppointmentData,
  type ForgetAppointmentData,
  type BookingDayData,
  type ConfirmIntegrationCodeInput,
  type ConnectIntegrationData,
  type RequestIntegrationCodeData,
  type FoodOrderSettingsData,
  type RemoveFoodFavoriteData,
  type SaveFoodFavoriteData,
  type PlaceFoodOrderInput,
  type QuoteFoodOrderData,
} from "@/schemas/integrations";
import type {
  FoodFavorite,
  ConfirmCodeResult,
  BookingConfirmation,
  BookingDay,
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
  // The dashboard's cards show the next haircut and a pizza under way.
  revalidatePath("/portal");
  // A shop of a group is shown on the group's page.
  const group = getIntegrationDefinition(key)?.group;
  if (group) revalidatePath(`${PAGE}/${group}`);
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

export async function requestIntegrationCodeAction(
  input: RequestIntegrationCodeData
): Promise<ActionResult<{ challenge: string }>> {
  return safe(LABEL, async () => {
    const ctx = await requireModuleContext("integrations");
    if (ctx.isImpersonating) return { success: false, error: OWNER_ONLY };
    const parsed = requestIntegrationCodeSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
    return { success: true, data: await requestIntegrationCode(ctx.effectiveUserId, parsed.data) };
  });
}

export async function confirmIntegrationCodeAction(
  input: ConfirmIntegrationCodeInput
): Promise<ActionResult<ConfirmCodeResult>> {
  return safe(LABEL, async () => {
    const ctx = await requireModuleContext("integrations");
    if (ctx.isImpersonating) return { success: false, error: OWNER_ONLY };
    const parsed = confirmIntegrationCodeSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
    const result = await confirmIntegrationCode(ctx.effectiveUserId, parsed.data);
    if (result.status === "connected") revalidate(parsed.data.key);
    return { success: true, data: result };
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

export async function getBookingDayAction(input: BookingDayData): Promise<ActionResult<BookingDay>> {
  return safe(LABEL, async () => {
    await requireModuleContext("integrations");
    const parsed = bookingDaySchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
    return { success: true, data: await getBookingDay(parsed.data) };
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
    if (confirmation.onBoard) revalidatePath("/portal/productivity/board");
    return { success: true, data: confirmation };
  });
}

/** Forgets a remembered booking here and on the board. Cancels nothing at the shop. */
export async function cancelAppointmentAction(input: ForgetAppointmentData): Promise<ActionResult> {
  return safe(LABEL, async () => {
    const ctx = await requireModuleContext("integrations");
    if (ctx.isImpersonating) return { success: false, error: OWNER_ONLY };
    const parsed = forgetAppointmentSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
    await cancelAppointment(ctx.effectiveUserId, parsed.data);
    revalidate(parsed.data.key);
    return { success: true };
  });
}

export async function forgetAppointmentAction(input: ForgetAppointmentData): Promise<ActionResult> {
  return safe(LABEL, async () => {
    const ctx = await requireModuleContext("integrations");
    const parsed = forgetAppointmentSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
    await forgetAppointment(ctx.effectiveUserId, parsed.data);
    await logImpersonatedMutation({
      action: "integrations.forget-appointment",
      entityTable: "user_integrations",
      metadata: { key: parsed.data.key, day: parsed.data.day, hour: parsed.data.hour },
    });
    revalidate(parsed.data.key);
    revalidatePath("/portal/productivity/board");
    return { success: true };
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

export async function saveFoodFavoriteAction(input: SaveFoodFavoriteData): Promise<ActionResult<FoodFavorite[]>> {
  return safe(LABEL, async () => {
    const ctx = await requireModuleContext("integrations");
    if (ctx.isImpersonating) return { success: false, error: OWNER_ONLY };
    const parsed = saveFoodFavoriteSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
    const favorites = await saveFoodFavorite(ctx.effectiveUserId, parsed.data);
    revalidate(parsed.data.key);
    return { success: true, data: favorites };
  });
}

export async function removeFoodFavoriteAction(input: RemoveFoodFavoriteData): Promise<ActionResult<FoodFavorite[]>> {
  return safe(LABEL, async () => {
    const ctx = await requireModuleContext("integrations");
    if (ctx.isImpersonating) return { success: false, error: OWNER_ONLY };
    const parsed = removeFoodFavoriteSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
    const favorites = await removeFoodFavorite(ctx.effectiveUserId, parsed.data);
    revalidate(parsed.data.key);
    return { success: true, data: favorites };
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

export async function placeFoodOrderAction(input: PlaceFoodOrderInput): Promise<ActionResult<FoodOrderConfirmation>> {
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
