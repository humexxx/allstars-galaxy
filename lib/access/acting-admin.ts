import type { UserRole } from "@/types/user";

/**
 * An admin acting as themselves. While impersonating, an admin has the powers
 * of the account they are looking at and no more.
 */
export function isActingAdmin(ctx: { realRole: UserRole | null; isImpersonating: boolean }): boolean {
  return ctx.realRole === "admin" && !ctx.isImpersonating;
}
