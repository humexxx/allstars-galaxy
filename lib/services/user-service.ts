import "server-only";

import { db } from "@/db";
import { users } from "@/db/schema";
import { parseEnabledFeatures } from "@/lib/access/features";
import { parseDisabledModules } from "@/lib/access/modules";
import { eq, sql } from "drizzle-orm";
import type { UserListItem } from "@/types";
import type { UserRole } from "@/types/user";

export async function getAllUsers(): Promise<UserListItem[]> {
  const rows = await db
    .select({
      id: users.id,
      email: users.email,
      fullName: users.fullName,
      role: users.role,
      avatarUrl: users.avatarUrl,
      disabledModules: users.disabledModules,
      enabledFeatures: users.enabledFeatures,
    })
    .from(users)
    .orderBy(sql`${users.fullName} NULLS LAST, ${users.email}`);
  return rows.map((row) => ({
    ...row,
    disabledModules: parseDisabledModules(row.disabledModules),
    enabledFeatures: parseEnabledFeatures(row.enabledFeatures),
  }));
}

/** False when no user has that id, so the caller can say so. */
export async function updateUserRole(
  userId: string,
  role: UserRole
): Promise<boolean> {
  const updated = await db
    .update(users)
    .set({ role, updatedAt: new Date() })
    .where(eq(users.id, userId))
    .returning({ id: users.id });
  return updated.length > 0;
}
