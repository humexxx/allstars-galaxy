"use client";

import { useEffect } from "react";

import { useRouter } from "next/navigation";

import { toast } from "sonner";

import type { PlanSheetState } from "@/types/plan-sheet";

import { SheetReviewDialog } from "./sheet-review-dialog";
import { checkPlanSheet, useSheetReview } from "./use-sheet-review";

function announce(sheet: PlanSheetState, review: (planId: string) => void): void {
  const n = sheet.pendingCount;
  toast(`Your spreadsheet has ${n} change${n === 1 ? "" : "s"} for ${sheet.planName}`, {
    // One per plan: a second page announcing the same review replaces the first.
    id: `plan-sheet-${sheet.planId}`,
    description: "Review them and choose which ones the plan should take.",
    duration: Infinity,
    closeButton: true,
    action: { label: "Review", onClick: () => review(sheet.planId) },
  });
}

/** Once per browser session: a lost link is worth saying, not repeating on every page. */
function announceLostAccess(sheet: PlanSheetState, open: (href: string) => void): void {
  const key = `cg-sheet-reconnect:${sheet.planId}`;
  try {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
  } catch {
    // No storage: say it anyway.
  }
  toast.warning(`${sheet.planName}'s spreadsheet cannot be read`, {
    id: `plan-sheet-${sheet.planId}`,
    description: "Google is no longer connected. Connect it again to keep checking for changes.",
    duration: 12_000,
    closeButton: true,
    action: { label: "Reconnect", onClick: () => open(`/portal/finance/plans/${sheet.planId}?tab=settings`) },
  });
}

/**
 * On the dashboard and the Plans pages: once the page is up, asks the server
 * to check each attached spreadsheet in the background and raises an alert
 * for any with differences waiting. The alert opens the review dialog.
 *
 * `sheets` is what the server already knew, so differences found on an
 * earlier visit are announced at once, without waiting on Google.
 */
export function SheetSyncWatcher({ sheets }: { sheets: PlanSheetState[] }): React.ReactElement | null {
  const { review, openReview, closeReview } = useSheetReview();
  const router = useRouter();

  useEffect(() => {
    let live = true;
    const review = (planId: string): void => void openReview(planId);
    const open = (href: string): void => router.push(href);
    for (const sheet of sheets) {
      if (sheet.needsGoogle) {
        announceLostAccess(sheet, open);
        continue;
      }
      if (sheet.pendingCount > 0) announce(sheet, review);
      void checkPlanSheet(sheet.planId, false).then((result) => {
        if (!live || "error" in result) return;
        if (result.status === "error" && result.sheet.needsGoogle) announceLostAccess(result.sheet, open);
        else if (result.status === "pending") announce(result.sheet, review);
        else if (result.status === "up-to-date") toast.dismiss(`plan-sheet-${sheet.planId}`);
      });
    }
    return () => {
      live = false;
    };
    // The list as the server rendered it: a refresh after a review re-renders
    // this with new objects, and that must not start another round of checks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheets.map((s) => s.planId).join(","), openReview, router]);

  return review ? <SheetReviewDialog key={review.planId} review={review} onClose={closeReview} /> : null;
}
