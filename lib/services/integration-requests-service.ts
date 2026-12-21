import "server-only";

import { and, count, desc, eq, gte, sql } from "drizzle-orm";

import { db } from "@/db";
import { integrationRequests, users } from "@/db/schema";
import { Refusal } from "@/lib/errors/refusal";
import type { SuggestIntegrationData, UpdateIntegrationRequestStatusData } from "@/schemas/integration-requests";
import type { AdminIntegrationRequest, IntegrationRequest } from "@/types/integration-requests";

export const DAILY_SUGGESTION_LIMIT = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

type RequestRow = typeof integrationRequests.$inferSelect;

function toRequest(row: RequestRow): IntegrationRequest {
  return {
    id: row.id,
    name: row.name,
    purpose: row.purpose,
    url: row.url,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function createIntegrationRequest(
  userId: string,
  data: SuggestIntegrationData,
  now: Date = new Date()
): Promise<IntegrationRequest> {
  const since = new Date(now.getTime() - DAY_MS);
  // The count and the insert under one per-account lock: parallel calls each read the same
  // count otherwise, and all of them got in.
  const row = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`integration-requests:${userId}`}))`);
    const [recent] = await tx
      .select({ total: count() })
      .from(integrationRequests)
      .where(and(eq(integrationRequests.userId, userId), gte(integrationRequests.createdAt, since)));
    if ((recent?.total ?? 0) >= DAILY_SUGGESTION_LIMIT) {
      throw new Refusal(`You already sent ${DAILY_SUGGESTION_LIMIT} suggestions today. Try again tomorrow.`);
    }
    const [inserted] = await tx
      .insert(integrationRequests)
      .values({ userId, name: data.name, purpose: data.purpose, url: data.url })
      .returning();
    return inserted;
  });
  return toRequest(row);
}

export async function listMyIntegrationRequests(userId: string): Promise<IntegrationRequest[]> {
  const rows = await db
    .select()
    .from(integrationRequests)
    .where(eq(integrationRequests.userId, userId))
    .orderBy(desc(integrationRequests.createdAt));
  return rows.map(toRequest);
}

export async function listAllIntegrationRequests(): Promise<AdminIntegrationRequest[]> {
  const rows = await db
    .select({ request: integrationRequests, userName: users.fullName, userEmail: users.email })
    .from(integrationRequests)
    .innerJoin(users, eq(users.id, integrationRequests.userId))
    .orderBy(desc(integrationRequests.createdAt));
  return rows.map((r) => ({
    ...toRequest(r.request),
    userId: r.request.userId,
    userName: r.userName,
    userEmail: r.userEmail,
  }));
}

/** Null when no request has that id. */
export async function setIntegrationRequestStatus(
  data: UpdateIntegrationRequestStatusData
): Promise<IntegrationRequest | null> {
  const [row] = await db
    .update(integrationRequests)
    .set({ status: data.status, updatedAt: new Date() })
    .where(eq(integrationRequests.id, data.id))
    .returning();
  return row ? toRequest(row) : null;
}
