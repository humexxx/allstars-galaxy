import "server-only";

import { getUserAccessRow } from "./user-access-row";

import { eq, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { cache } from "react";

import { db } from "@/db";
import { users } from "@/db/schema";
import { parseEnabledFeatures, type AppFeature } from "@/lib/access/features";
import { parseDisabledModules, type AppModule } from "@/lib/access/modules";
import { Refusal } from "@/lib/errors/refusal";

import { requireEffectiveContext, type EffectiveContext } from "./impersonation";

/**
 * A module the account may not use, refused by an action or a route. A
 * `Refusal`, so an action answers with the reason and not "Action failed".
 */
export class ModuleDisabledError extends Refusal {
  constructor(readonly module: AppModule) {
    super("This module is not enabled for your account");
  }
}

/** The modules an admin turned off for this account. Request-cached: the nav, the page and its cards all ask. */
export const getDisabledModules = cache(async function getDisabledModules(userId: string): Promise<AppModule[]> {
  return parseDisabledModules((await getUserAccessRow(userId))?.disabledModules);
});

export async function isModuleEnabled(userId: string, module: AppModule): Promise<boolean> {
  return !(await getDisabledModules(userId)).includes(module);
}

/**
 * A module page's gate: the effective user (the impersonated one, while an
 * admin impersonates) must have the module, or the page sends them to the
 * dashboard before it reads anything. Replaces `requireEffectiveContext()`.
 */
export async function requireModulePage(module: AppModule): Promise<EffectiveContext> {
  const ctx = await requireEffectiveContext();
  if (!(await isModuleEnabled(ctx.effectiveUserId, module))) redirect("/portal");
  return ctx;
}

/** The same gate for a module's actions and routes: throws `ModuleDisabledError`. */
export async function requireModuleContext(module: AppModule): Promise<EffectiveContext> {
  const ctx = await requireEffectiveContext();
  if (!(await isModuleEnabled(ctx.effectiveUserId, module))) throw new ModuleDisabledError(module);
  return ctx;
}

/**
 * Turns one module on or off for an account. False when no user has that id.
 * The list is edited in the statement itself, so two toggles at once both land.
 */
export async function setModuleEnabled(userId: string, module: AppModule, enabled: boolean): Promise<boolean> {
  const without = sql<string[]>`array_remove(${users.disabledModules}, ${module}::text)`;
  const updated = await db
    .update(users)
    .set({
      disabledModules: enabled ? without : sql<string[]>`array_append(${without}, ${module}::text)`,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId))
    .returning({ id: users.id });
  return updated.length > 0;
}

/** The extras an admin granted this account. Request-cached with the modules. */
export async function getEnabledFeatures(userId: string): Promise<AppFeature[]> {
  return parseEnabledFeatures((await getUserAccessRow(userId))?.enabledFeatures);
}

/** Grants or takes back one feature. False when no user has that id. */
export async function setFeatureEnabled(userId: string, feature: AppFeature, enabled: boolean): Promise<boolean> {
  const without = sql<string[]>`array_remove(${users.enabledFeatures}, ${feature}::text)`;
  const updated = await db
    .update(users)
    .set({
      enabledFeatures: enabled ? sql<string[]>`array_append(${without}, ${feature}::text)` : without,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId))
    .returning({ id: users.id });
  return updated.length > 0;
}
