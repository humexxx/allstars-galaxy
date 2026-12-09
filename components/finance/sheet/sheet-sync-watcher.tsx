"use client";

import { useEffect } from "react";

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

  useEffect(() => {
    let live = true;
    const review = (planId: string): void => void openReview(planId);
    for (const sheet of sheets) {
      if (sheet.pendingCount > 0) announce(sheet, review);
      void checkPlanSheet(sheet.planId, false).then((result) => {
        if (!live || "error" in result) return;
        if (result.status === "pending") announce(result.sheet, review);
        else if (result.status === "up-to-date") toast.dismiss(`plan-sheet-${sheet.planId}`);
      });
    }
    return () => {
      live = false;
    };
    // The list as the server rendered it: a refresh after a review re-renders
    // this with new objects, and that must not start another round of checks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheets.map((s) => s.planId).join(","), openReview]);

  return review ? <SheetReviewDialog key={review.planId} review={review} onClose={closeReview} /> : null;
}
