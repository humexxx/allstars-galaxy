"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { requireAdminCached } from "@/lib/services/auth-server";
import {
  IMPERSONATION_COOKIE,
  getImpersonationTarget,
  logImpersonationSession,
} from "@/lib/services/impersonation";
import { idSchema } from "@/schemas/common";
import { impersonationSchema } from "@/schemas/impersonation";

/**
 * Pages the browser already holds were drawn for the other account. Any
 * revalidation makes it drop them all, so this names one page instead of the
 * root layout: that also expired every cached provider feed, for every user.
 */
function dropBrowserCache(): void {
  revalidatePath("/portal/admin/users");
}

/**
 * Throws and redirects rather than returning an `ActionResult`: this is a
 * `<form action>` target, so a failure lands on the admin error boundary.
 */
export async function startImpersonationAction(formData: FormData): Promise<never> {
  const admin = await requireAdminCached();

  const parsed = impersonationSchema.safeParse({
    userId: formData.get("userId"),
  });
  if (!parsed.success) {
    throw new Error("Invalid user id");
  }

  if (parsed.data.userId === admin.id) {
    throw new Error("You cannot impersonate yourself");
  }

  const target = await getImpersonationTarget(parsed.data.userId);

  if (!target) {
    throw new Error("User not found");
  }
  if (target.role === "admin") {
    throw new Error("Admins cannot impersonate other admins");
  }

  // Logged first: a session that could not be recorded does not start.
  await logImpersonationSession(admin.id, target.id, "session.start");

  // Auto-expire after 30 minutes so a forgotten session does not leave the
  // admin browsing as another user indefinitely.
  const cookieStore = await cookies();
  cookieStore.set(IMPERSONATION_COOKIE, target.id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 30 * 60,
  });
  dropBrowserCache();
  redirect("/portal");
}

export async function stopImpersonationAction(): Promise<never> {
  const admin = await requireAdminCached();

  const cookieStore = await cookies();
  const targetId = idSchema.safeParse(cookieStore.get(IMPERSONATION_COOKIE)?.value);
  cookieStore.delete(IMPERSONATION_COOKIE);
  // A cookie that names nobody the log could point at is simply dropped.
  if (targetId.success) {
    await logImpersonationSession(admin.id, targetId.data, "session.stop").catch((error: unknown) =>
      console.warn("impersonation stop not logged:", error)
    );
  }

  dropBrowserCache();
  redirect("/portal/admin/users");
}
