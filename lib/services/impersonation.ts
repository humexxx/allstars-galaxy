import "server-only";

import { cookies } from "next/headers";
import { cache } from "react";
import { db } from "@/db";
import { impersonationLogs, users } from "@/db/schema";
import { eq } from "drizzle-orm";
import type { SessionUser } from "@/lib/auth/session-header";
import type { UserRole } from "@/types/user";
import {
  getCurrentUserCached,
  getUserRoleCached,
} from "./auth-server";

export const IMPERSONATION_COOKIE = "cg_impersonating";

export type ImpersonationTarget = {
  id: string;
  email: string | null;
  fullName: string | null;
  role: UserRole | null;
};

/**
 * The user an admin wants to act as. The role comes back with it because both
 * callers must refuse an admin target: starting a session, and every request
 * made under one (the role can change mid-session).
 */
export async function getImpersonationTarget(
  userId: string
): Promise<ImpersonationTarget | null> {
  const [target] = await db
    .select({
      id: users.id,
      email: users.email,
      fullName: users.fullName,
      role: users.role,
    })
    .from(users)
    .where(eq(users.id, userId));
  return target ?? null;
}

export type EffectiveContext = {
  realUser: SessionUser;
  realRole: UserRole | null;
  impersonatedUser: { id: string; email: string | null; fullName: string | null } | null;
  effectiveUserId: string;
  isImpersonating: boolean;
};

async function loadEffectiveContext(): Promise<EffectiveContext | null> {
  const realUser = await getCurrentUserCached();
  if (!realUser) return null;

  const realRole = await getUserRoleCached(realUser.id);

  const cookieStore = await cookies();
  const impersonatedUserId = cookieStore.get(IMPERSONATION_COOKIE)?.value;

  // Only admins can impersonate. If a non-admin somehow has the cookie, ignore it.
  if (!impersonatedUserId || realRole !== "admin") {
    return {
      realUser,
      realRole,
      impersonatedUser: null,
      effectiveUserId: realUser.id,
      isImpersonating: false,
    };
  }

  const target = await getImpersonationTarget(impersonatedUserId);

  // The action already refuses to START impersonating an admin, but a role can
  // change while a session is live: promote the impersonated user and the
  // cookie would keep granting admin-as-admin access for the rest of its
  // 30-minute life. Re-checking here closes that window.
  if (target?.role === "admin") {
    return {
      realUser,
      realRole,
      impersonatedUser: null,
      effectiveUserId: realUser.id,
      isImpersonating: false,
    };
  }

  if (!target) {
    return {
      realUser,
      realRole,
      impersonatedUser: null,
      effectiveUserId: realUser.id,
      isImpersonating: false,
    };
  }

  return {
    realUser,
    realRole,
    impersonatedUser: target,
    effectiveUserId: target.id,
    isImpersonating: true,
  };
}

export const getEffectiveContext = cache(loadEffectiveContext);

export async function requireEffectiveContext(): Promise<EffectiveContext> {
  const ctx = await getEffectiveContext();
  if (!ctx) throw new Error("Unauthorized");
  return ctx;
}

/**
 * Persist a row in impersonation_logs only when the current request is running
 * under an active impersonation session. No-op for normal admin/user activity.
 *
 * `before` / `after` are captured into the metadata column for forensic auditing
 * of updates and deletes (so admins can answer "what did I change?" later).
 */
export async function logImpersonatedMutation(params: {
  action: string;
  entityTable?: string;
  entityId?: string;
  before?: unknown;
  after?: unknown;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  const ctx = await getEffectiveContext();
  if (!ctx?.isImpersonating || !ctx.impersonatedUser) return;

  const metadata: Record<string, unknown> = { ...(params.metadata ?? {}) };
  if (params.before !== undefined) metadata.before = params.before;
  if (params.after !== undefined) metadata.after = params.after;

  await db.insert(impersonationLogs).values({
    adminId: ctx.realUser.id,
    impersonatedUserId: ctx.impersonatedUser.id,
    action: params.action,
    entityTable: params.entityTable,
    entityId: params.entityId,
    metadata: Object.keys(metadata).length > 0 ? JSON.stringify(metadata) : null,
  });
}

/**
 * The start or the end of an impersonation session. Mutations are logged one
 * by one; without this an admin who only looked left no trace of having been
 * in the account at all.
 */
export async function logImpersonationSession(
  adminId: string,
  impersonatedUserId: string,
  action: "session.start" | "session.stop"
): Promise<void> {
  await db.insert(impersonationLogs).values({ adminId, impersonatedUserId, action });
}
