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
      className="assistant-rise fixed inset-x-4 bottom-safe-4 z-40 mx-auto max-w-2xl"
    >
      <div
        className={cn(
          // Frosted, so the page it decides about still reads through it, and
          // a pill once there is room for the summary on one line.
          "assistant-glow flex items-center gap-2 rounded-3xl p-1.5 shadow-xl backdrop-blur-md [--assistant-surface:color-mix(in_oklch,var(--popover)_88%,transparent)] sm:gap-3 sm:rounded-full",
          proposal.applying && "assistant-glow-busy"
        )}
      >
        {/* The spark on a tile of its own: whose proposal this is, at a glance. */}
        <span
          aria-hidden
          className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 max-sm:hidden"
        >
          <AssistantSpark thinking={proposal.applying} className="size-5" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col max-sm:pl-2.5">
          <Text weight="medium" className="line-clamp-2 sm:line-clamp-1">
            {proposal.summary}
          </Text>
          <Text variant="small" className="flex items-center gap-1.5">
            <span className="grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-2xs font-semibold text-primary-foreground tabular-nums">
              {proposal.count}
            </span>
            <span className="truncate">
              {proposal.applying ? `Saving the ${noun}…` : `${noun} · nothing saved yet`}
            </span>
          </Text>
        </div>
        <span aria-hidden className="h-6 w-px shrink-0 bg-border max-sm:hidden" />
        <Button
          size="icon-sm"
          variant="ghost"
          onClick={onOpenChat}
          aria-label="Open the chat"
          className="relative shrink-0 rounded-full"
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
          className="shrink-0 rounded-full text-muted-foreground hover:text-foreground"
        >
          <X />
          <span className="hidden sm:inline">Discard</span>
        </Button>
        <Button
          onClick={proposal.apply}
          disabled={proposal.applying}
          className="h-10 shrink-0 rounded-full px-4"
        >
          {proposal.applying ? <Spinner /> : <Check />}
          Apply
        </Button>
      </div>
    </div>
  );
}
