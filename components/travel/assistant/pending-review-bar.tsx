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
  const changes = `${proposal.count} change${proposal.count === 1 ? "" : "s"} waiting for you`;
  return (
    <div
      role="region"
      aria-label="Changes to review"
      className="assistant-rise fixed inset-x-4 bottom-safe-4 z-40 mx-auto max-w-xl"
    >
      <div
        className={cn(
          "assistant-glow flex items-center gap-2 rounded-3xl p-2 pl-4 shadow-lg [--assistant-surface:var(--popover)] sm:gap-3",
          proposal.applying && "assistant-glow-busy"
        )}
      >
        <AssistantSpark thinking={proposal.applying} className="size-5 max-sm:hidden" />
        <div className="flex min-w-0 flex-1 flex-col">
          <Text weight="medium" className="line-clamp-2 sm:line-clamp-1">
            {proposal.summary}
          </Text>
          <Text variant="small">{changes}</Text>
        </div>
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
          aria-label="Discard"
          className="shrink-0"
        >
          <X />
          <span className="hidden sm:inline">Discard</span>
        </Button>
        <Button
          size="sm"
          onClick={proposal.apply}
          disabled={proposal.applying}
          className="shrink-0"
        >
          {proposal.applying ? <Spinner /> : <Check />}
          Apply
        </Button>
      </div>
    </div>
  );
}
