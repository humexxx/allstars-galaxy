"use client";

import { Check, MessageCircle, X } from "lucide-react";

import { AssistantSpark } from "@/components/assistant/spark";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";
import { cn } from "@/lib/utils";

import type { PendingProposal } from "./pending-preview";

/**
 * Where a proposal is decided, on the page that shows it.
 *
 * It floats over whatever page is open while the proposal waits and the chat
 * is closed — on a phone the chat closes on its own to make room — so the
 * changes can be looked at full screen and applied or discarded without going
 * back to it.
 */
export function PendingReviewBar({
  proposal,
  onOpenChat,
  unread,
}: {
  proposal: PendingProposal;
  onOpenChat: () => void;
  /** The assistant said something after the proposal that was not read yet. */
  unread: boolean;
}) {
  const noun = proposal.count === 1 ? "change" : "changes";
  return (
    <div
      role="region"
      aria-label="Changes to review"
      data-pending-review
      className="assistant-rise fixed inset-x-4 bottom-safe-4 z-40 mx-auto max-w-xl"
    >
      <div
        className={cn(
          // The trips list's own picking pill, with the assistant's hairline:
          // a solid surface, a count chip, a quiet way out and one action. On
          // a phone the words get a row and the actions the one under it:
          // side by side, a trip's name was cut to its first word.
          "assistant-glow flex flex-col gap-2.5 rounded-3xl p-3 shadow-lg [--assistant-surface:var(--card)] sm:flex-row sm:items-center sm:gap-1 sm:rounded-full sm:p-1.5 sm:pl-4",
          proposal.applying && "assistant-glow-busy"
        )}
      >
        <AssistantSpark thinking={proposal.applying} className="mr-2 size-5 shrink-0 max-sm:hidden" />
        <div className="flex min-w-0 flex-1 flex-col max-sm:px-1 sm:mr-1">
          <Text weight="medium" className="line-clamp-2 sm:line-clamp-1">
            {proposal.summary}
          </Text>
          <Text variant="small" className="flex items-center gap-1.5">
            <span className="grid h-4 min-w-4 shrink-0 place-items-center rounded-full bg-primary-fill px-1 text-2xs font-semibold text-primary-foreground tabular-nums">
              {proposal.count}
            </span>
            <span className="truncate">
              {proposal.applying ? `Saving the ${noun}…` : `${noun} · nothing saved yet`}
            </span>
          </Text>
        </div>
        <div className="flex items-center gap-1">
          <Button
            size="icon-sm"
            variant="ghost"
            onClick={onOpenChat}
            aria-label="Open the chat"
            className="relative shrink-0"
          >
            <MessageCircle />
            {unread && (
              <span aria-hidden className="absolute top-0.5 right-0.5 size-2 rounded-full bg-primary" />
            )}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={proposal.discard}
            disabled={proposal.applying}
            className="shrink-0"
          >
            <X />
            Discard
          </Button>
          <Button size="sm" onClick={proposal.apply} disabled={proposal.applying} className="shrink-0 max-sm:flex-1">
            {proposal.applying ? <Spinner /> : <Check />}
            Apply
          </Button>
        </div>
      </div>
    </div>
  );
}
