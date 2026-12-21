"use server";

import { revalidatePath } from "next/cache";

import { safe, type ActionResult } from "@/lib/actions/safe";
import { requireAdmin } from "@/lib/services/auth-server";
import {
  createIntegrationRequest,
  listAllIntegrationRequests,
  listMyIntegrationRequests,
  setIntegrationRequestStatus,
} from "@/lib/services/integration-requests-service";
import { requireModuleContext } from "@/lib/services/module-access-service";
import {
  suggestIntegrationSchema,
  updateIntegrationRequestStatusSchema,
  type SuggestIntegrationInput,
  type UpdateIntegrationRequestStatusData,
} from "@/schemas/integration-requests";
import type { AdminIntegrationRequest, IntegrationRequest } from "@/types/integration-requests";

const LABEL = "integration-requests";
const CATALOG = "/portal/integrations";
const ADMIN = "/portal/admin/integration-requests";

/** A suggestion is the account holder's own voice: an admin must not send one as somebody else. */
const OWNER_ONLY = "Only the account owner can do this, not while impersonating";

export async function suggestIntegrationAction(
  input: SuggestIntegrationInput
): Promise<ActionResult<IntegrationRequest>> {
  return safe(LABEL, async () => {
    const ctx = await requireModuleContext("integrations");
    if (ctx.isImpersonating) return { success: false, error: OWNER_ONLY };
    const parsed = suggestIntegrationSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
    const request = await createIntegrationRequest(ctx.effectiveUserId, parsed.data);
    revalidatePath(CATALOG);
    revalidatePath(ADMIN);
    return { success: true, data: request };
  });
}

export async function getMyIntegrationRequestsAction(): Promise<ActionResult<IntegrationRequest[]>> {
  return safe(LABEL, async () => {
    const ctx = await requireModuleContext("integrations");
    if (ctx.isImpersonating) return { success: false, error: OWNER_ONLY };
    return { success: true, data: await listMyIntegrationRequests(ctx.effectiveUserId) };
  });
}

export async function getIntegrationRequestsAction(): Promise<ActionResult<AdminIntegrationRequest[]>> {
  return safe(LABEL, async () => {
    await requireAdmin();
    return { success: true, data: await listAllIntegrationRequests() };
  });
}

export async function updateIntegrationRequestStatusAction(
  input: UpdateIntegrationRequestStatusData
): Promise<ActionResult<IntegrationRequest>> {
  return safe(LABEL, async () => {
    await requireAdmin();
    const parsed = updateIntegrationRequestStatusSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: "Invalid input" };
    const request = await setIntegrationRequestStatus(parsed.data);
    if (!request) return { success: false, error: "Suggestion not found" };
    revalidatePath(ADMIN);
    revalidatePath(CATALOG);
    return { success: true, data: request };
  });
}
