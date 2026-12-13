"use server";

import { revalidatePath } from "next/cache";

import { safe, type ActionResult } from "@/lib/actions/safe";
import { requireAdminCached } from "@/lib/services/auth-server";
import { createApprovalSnapshot } from "@/lib/services/snapshot-service";
import {
  approveTransactionById,
  rejectTransactionById,
} from "@/lib/services/transaction-service";
import { adminTransactionIdSchema } from "@/schemas/admin";

export async function approveTransaction(
  transactionId: string,
): Promise<ActionResult> {
  return safe("admin-transactions:approve", async () => {
    const admin = await requireAdminCached();

    const parsed = adminTransactionIdSchema.safeParse(transactionId);
    if (!parsed.success) return { success: false, error: "Invalid ID" };

    const { portfolioId, transactionDate } = await approveTransactionById(
      admin.id,
      parsed.data,
    );

    // After the approval commits, so the sum sees it. The approval stands
    // whether or not the snapshot lands: answering "failed" here sent the
    // admin to retry a transaction that was already approved.
    await createApprovalSnapshot(portfolioId, transactionDate).catch((error) =>
      console.error("[admin-transactions:approve] snapshot failed:", error),
    );

    revalidatePath("/portal/admin/transactions");
    revalidatePath("/portal/finance/portfolio");

    return { success: true };
  });
}

export async function rejectTransaction(
  transactionId: string,
): Promise<ActionResult> {
  return safe("admin-transactions:reject", async () => {
    const admin = await requireAdminCached();

    const parsed = adminTransactionIdSchema.safeParse(transactionId);
    if (!parsed.success) return { success: false, error: "Invalid ID" };

    await rejectTransactionById(admin.id, parsed.data);

    // Rejection doesn't affect portfolio totals, so we only revalidate the
    // admin queue page here.
    revalidatePath("/portal/admin/transactions");

    return { success: true };
  });
}
