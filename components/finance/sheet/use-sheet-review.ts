"use client";

import { useCallback, useState } from "react";

import { toast } from "sonner";

import { getPlanSheetReviewAction } from "@/app/actions/plan-sheet";
import type { PlanSheetCheck, PlanSheetReview } from "@/types/plan-sheet";

/** Asks the server to check a plan's sheet; a model call, so it can take a minute. */
export async function checkPlanSheet(planId: string, manual: boolean): Promise<PlanSheetCheck | { error: string }> {
  try {
    const response = await fetch("/api/plans/sheet/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planId, manual }),
    });
    const body = (await response.json()) as PlanSheetCheck | { error: string };
    return response.ok ? body : { error: "error" in body ? body.error : "The spreadsheet could not be checked" };
  } catch {
    return { error: "The spreadsheet could not be checked" };
  }
}

/** The review dialog's state: loaded when asked for, since a check may have just replaced it. */
export function useSheetReview(): {
  review: PlanSheetReview | null;
  openReview: (planId: string) => Promise<void>;
  closeReview: () => void;
} {
  const [review, setReview] = useState<PlanSheetReview | null>(null);
  const openReview = useCallback(async (planId: string): Promise<void> => {
    const result = await getPlanSheetReviewAction(planId);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    if (!result.data) {
      toast.info("Nothing left to review: your plan matches the spreadsheet.");
      return;
    }
    setReview(result.data);
  }, []);
  const closeReview = useCallback((): void => setReview(null), []);
  return { review, openReview, closeReview };
}
