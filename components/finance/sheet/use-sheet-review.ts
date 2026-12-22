"use client";

import { useCallback, useState } from "react";

import { toast } from "sonner";

import { getPlanSheetReviewAction } from "@/app/actions/plan-sheet";
import { runAction } from "@/lib/actions/run";
import type { PlanSheetAnswer, PlanSheetCheck, PlanSheetCheckEvent, PlanSheetReview, PlanSheetStage } from "@/types/plan-sheet";

const FAILED = "The spreadsheet could not be checked";

/**
 * Asks the server to check a plan's sheet; a model call, so it can take a
 * minute. With `onStage` the answer is streamed and each step is reported as
 * the server starts it; aborting `signal` stops the check on the server too.
 */
export async function checkPlanSheet(
  planId: string,
  manual: boolean,
  onStage?: (stage: PlanSheetStage) => void,
  signal?: AbortSignal,
  answers?: PlanSheetAnswer[]
): Promise<PlanSheetCheck | { error: string }> {
  try {
    const response = await fetch("/api/plans/sheet/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planId, manual, progress: onStage !== undefined, answers }),
      signal,
    });
    if (!onStage || !response.ok || !response.body) {
      const body = (await response.json()) as PlanSheetCheck | { error: string };
      return response.ok ? body : { error: "error" in body ? body.error : FAILED };
    }
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    for (;;) {
      const { value, done } = await reader.read();
      buffer += value ?? "";
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.trim()) continue;
        const event = JSON.parse(line) as PlanSheetCheckEvent;
        if ("result" in event) return event.result;
        if ("error" in event) return { error: event.error };
        onStage(event);
      }
      if (done) return { error: FAILED };
    }
  } catch {
    return { error: FAILED };
  }
}

/** The review dialog's state: loaded when asked for, since a check may have just replaced it. */
export function useSheetReview(): {
  review: PlanSheetReview | null;
  /** Resolves true once the review is on screen. */
  openReview: (planId: string) => Promise<boolean>;
  closeReview: () => void;
} {
  const [review, setReview] = useState<PlanSheetReview | null>(null);
  const openReview = useCallback(async (planId: string): Promise<boolean> => {
    const result = await runAction(getPlanSheetReviewAction(planId), {
      failure: "Could not load the review",
    });
    if (!result.ok) return false;
    if (!result.data) {
      toast.info("Nothing left to review: your plan matches the spreadsheet.");
      return false;
    }
    setReview(result.data);
    return true;
  }, []);
  const closeReview = useCallback((): void => setReview(null), []);
  return { review, openReview, closeReview };
}
