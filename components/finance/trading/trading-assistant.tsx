"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { applyTradingChangesAction } from "@/app/actions/trading-assistant";
import { ChatLog } from "@/components/assistant/chat-log";
import { AssistantButton, ChatHeader, ChatWindow } from "@/components/assistant/chat-window";
import { Composer } from "@/components/assistant/composer";
import type { ProposalEntry as Entry } from "@/components/assistant/proposal";
import { useAssistantChat } from "@/components/assistant/use-assistant-chat";
import { OFFLINE, useProposals } from "@/components/assistant/use-proposals";
import { useIsMobile } from "@/hooks/use-mobile";
import type { TradingAssistantEvent, TradingProposal } from "@/types/trading-assistant";

import { TradingProposalCard } from "./trading-proposal-card";

type ProposalEntry = Entry<TradingProposal>;

const SUGGESTIONS = [
  "I bought 20 NVDA at 138.50 this morning",
  "Close my open trade at 142.30",
  "Deposit $2,000 into the account",
  "How is my trading going this month?",
];

/**
 * The trading assistant: a corner button on the journal that opens a chat.
 * It reads the journal and proposes trades, closes, corrections, deposits and
 * withdrawals, written only when the user presses Apply on the card — which
 * also shows what each change does to the balance.
 */
export function TradingAssistant(): React.ReactElement {
  const router = useRouter();
  const phone = useIsMobile();
  const [open, setOpen] = useState(false);

  const chat = useAssistantChat<TradingAssistantEvent, ProposalEntry>({
    endpoint: "/api/trading/assistant",
    context: () => ({ key: "journal", value: {} }),
    onEvent: (event) => {
      if (event.type !== "proposal") return false;
      receive(event.proposal);
      return true;
    },
  });
  const { entries, draft, setDraft, busy, input } = chat;
  const { receive, update } = useProposals(chat);

  async function apply(entry: ProposalEntry): Promise<void> {
    update(entry.id, { state: "applying", error: undefined });
    const result = await applyTradingChangesAction(entry.proposal.set).catch(() => OFFLINE);
    if (!result.success) {
      update(entry.id, { state: "open", error: result.error });
      chat.note(`[Note: the user pressed Apply on "${entry.proposal.set.summary}" but it failed: ${result.error}]`);
      return;
    }
    update(entry.id, { state: "applied" });
    chat.note(
      `[Note: the user applied "${entry.proposal.set.summary}"; it is saved. The balance is now ${result.data.balance.toFixed(2)}.]`
    );
    toast.success("Journal updated");
    router.refresh();
  }

  function cancel(entry: ProposalEntry): void {
    update(entry.id, { state: "cancelled" });
    chat.note(`[Note: the user discarded "${entry.proposal.set.summary}"; nothing was saved.]`);
  }

  return (
    <>
      <AssistantButton label="Open the trading assistant" onClick={() => setOpen(true)} hidden={open} />

      <ChatWindow open={open} onOpenChange={setOpen} phone={phone} slot="trading-assistant-window" focus={input} warm="trading">
        <ChatHeader
          title="Trading assistant"
          description="Log, close or correct trades and move money. Nothing is saved until you apply it."
          onReset={entries.length > 0 ? chat.reset : undefined}
          busy={busy}
        />

        <ChatLog
          chat={chat}
          suggestions={SUGGESTIONS}
          onPick={(text) => {
            setDraft(text);
            input.current?.focus();
          }}
          renderProposal={(entry) => (
            <TradingProposalCard
              proposal={entry.proposal}
              state={entry.state}
              error={entry.error}
              onApply={() => void apply(entry)}
              onCancel={() => cancel(entry)}
            />
          )}
        />

        <Composer
          draft={draft}
          onDraftChange={setDraft}
          onSend={() => void chat.send(draft)}
          busy={busy}
          canSend={!busy && Boolean(draft.trim())}
          placeholder="Bought 10 AAPL at 182, close my NVDA…"
          label="Message the trading assistant"
          inputRef={input}
        />
      </ChatWindow>
    </>
  );
}
