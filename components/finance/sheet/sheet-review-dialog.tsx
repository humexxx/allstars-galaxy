"use client";

import { useState, useTransition } from "react";

import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { toast } from "sonner";

import { resolvePlanSheetAction } from "@/app/actions/plan-sheet";
import { runAction } from "@/lib/actions/run";
import { ChangeRow } from "@/components/finance/assistant/plan-proposal-card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";
import type { PlanSheetReview } from "@/types/plan-sheet";

/**
 * What the spreadsheet says the plan does not, one difference per row, each
 * with its own tick: accept them all, only the ticked ones, or none. Nothing
 * reaches the plan before one of the buttons is pressed.
 *
 * Mount it only while there is a review (`key` it by plan): its ticks are
 * seeded once, every one on.
 */
export function SheetReviewDialog({
  review,
  onClose,
}: {
  review: PlanSheetReview;
  onClose: () => void;
}): React.ReactElement {
  const router = useRouter();
  const [ticked, setTicked] = useState<ReadonlySet<number>>(() => new Set(review.lines.map((_, i) => i)));
  const [isPending, startTransition] = useTransition();
  const total = review.lines.length;
  const partial = ticked.size > 0 && ticked.size < total;

  const toggle = (index: number): void => {
    setTicked((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  const settle = (accept: number[]): void => {
    startTransition(async () => {
      const result = await runAction(resolvePlanSheetAction({ planId: review.planId, accept }), {
        failure: "Could not update the plan",
      });
      // The plan may have changed either way: a refused review can still have
      // written its first changes.
      router.refresh();
      if (!result.ok || !result.data) {
        onClose();
        return;
      }
      const { applied, declined } = result.data;
      toast.success(
        applied === 0
          ? "Left the plan as it is"
          : `Updated ${review.planName}: ${applied} change${applied === 1 ? "" : "s"}${declined > 0 ? `, ${declined} declined` : ""}`
      );
      onClose();
    });
  };

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !isPending) onClose();
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Your spreadsheet changed</DialogTitle>
          <DialogDescription>
            {review.sheetTitle ? `“${review.sheetTitle}” ` : "It "}
            differs from {review.planName} in {total} place{total === 1 ? "" : "s"}. {review.summary}
          </DialogDescription>
        </DialogHeader>

        <ul className="-mx-2 flex max-h-96 flex-col gap-1 overflow-y-auto">
          {review.lines.map((line, i) => (
            <li key={i}>
              <label className="flex cursor-pointer items-start gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-muted/40 has-focus-visible:ring-2 has-focus-visible:ring-ring/50">
                <Checkbox
                  checked={ticked.has(i)}
                  onCheckedChange={() => toggle(i)}
                  disabled={isPending}
                  className="mt-0.5"
                  aria-label={`Accept: ${line.title}`}
                />
                <ul className="min-w-0 flex-1">
                  <ChangeRow line={line} />
                </ul>
              </label>
            </li>
          ))}
        </ul>

        <Text variant="small">
          Accepted changes are saved to the plan as if you had typed them. The rest are left alone and
          not raised again until the spreadsheet changes.
        </Text>

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => settle([])} disabled={isPending}>
            Decline all
          </Button>
          {partial && (
            <Button type="button" variant="outline" onClick={() => settle([...ticked])} disabled={isPending}>
              Accept {ticked.size} selected
            </Button>
          )}
          <Button type="button" onClick={() => settle(review.lines.map((_, i) => i))} disabled={isPending}>
            {isPending ? <Spinner /> : <Check />}
            Accept all
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
