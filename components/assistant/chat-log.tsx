import { Fragment, type ReactNode } from "react";

import { cn } from "@/lib/utils";

import { AssistantBubble, AssistantError, AssistantStatus, Suggestions, UserBubble } from "./messages";
import type { AssistantChat, BaseEntry } from "./use-assistant-chat";

/**
 * A chat's conversation: the suggestions while it is empty, then every entry
 * and what the assistant is doing. A live region, so an answer is announced
 * once it is complete; the status sits outside it, or a screen reader would
 * hold it back until then too. `renderProposal` draws the entries an assistant
 * adds of its own, its proposal cards.
 */
export function ChatLog<Extra extends { kind: "proposal"; id: string } = never>({
  chat,
  suggestionsTitle,
  suggestions,
  onPick,
  renderUserExtra,
  renderProposal,
}: {
  chat: AssistantChat<Extra>;
  suggestionsTitle?: string;
  suggestions: readonly string[];
  onPick: (text: string) => void;
  /** What goes above the user's words in their bubble (the images they attached). */
  renderUserExtra?: (entry: Extract<BaseEntry, { kind: "user" }>) => ReactNode;
  renderProposal?: (entry: Extra) => ReactNode;
}): React.ReactElement {
  const { entries, busy, status, scroller, streamingId } = chat;
  return (
    <div ref={scroller} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
      <div role="log" aria-live="polite" aria-busy={busy} className={cn("flex flex-col gap-4", entries.length === 0 && "flex-1")}>
        {entries.length === 0 && <Suggestions title={suggestionsTitle} items={suggestions} onPick={onPick} />}

        {entries.map((entry) => {
          switch (entry.kind) {
            case "user":
              return (
                <UserBubble key={entry.id} text={entry.text}>
                  {renderUserExtra?.(entry)}
                </UserBubble>
              );
            case "assistant":
              return <AssistantBubble key={entry.id} text={entry.text} streaming={entry.id === streamingId} />;
            case "error":
              return <AssistantError key={entry.id} message={entry.message} />;
            case "proposal":
              return <Fragment key={entry.id}>{renderProposal?.(entry)}</Fragment>;
          }
        })}
      </div>

      {busy && <AssistantStatus label={status} />}
    </div>
  );
}
