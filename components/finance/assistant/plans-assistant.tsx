"use client";

import { useState } from "react";
import { useParams, usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";

import { applyPlanChangesAction } from "@/app/actions/plans-assistant";
import { ChatLog } from "@/components/assistant/chat-log";
import { AssistantButton, ChatHeader, ChatWindow } from "@/components/assistant/chat-window";
import { Composer } from "@/components/assistant/composer";
import type { ProposalEntry as Entry, ProposalState } from "@/components/assistant/proposal";
import { useAssistantChat } from "@/components/assistant/use-assistant-chat";
import { OFFLINE, useProposals } from "@/components/assistant/use-proposals";
import { useIsMobile } from "@/hooks/use-mobile";
import type { PlanProposal, PlansAssistantEvent } from "@/types/plans-assistant";

import { PlanProposalCard } from "./plan-proposal-card";

type ProposalEntry = Entry<PlanProposal, ProposalState, { createdPlans?: { id: string; name: string }[] }>;

const SUGGESTIONS = [
  "Add a $1,200 rent on the 2nd of each month",
  "Which pays my debts off sooner, avalanche or snowball?",
  "Make a copy of this plan that puts 30% of the leftover into Safe Investment",
];

const PLANS = "/portal/finance/plans";

/**
 * The plans assistant: a corner button on every Plans page that opens a
 * chat. It reads the user's plans, opens them, and proposes changes —
 * plans, incomes, expenses, debts, strategy and settings — that are written
 * only when the user presses Apply on the card, which also shows what each
 * change does to the debt-free date and net worth.
 *
 * Mounted by the Plans layout, so the conversation survives moving between
 * the list, a plan and the compare view. What the user did with a card
 * reaches the model as a note on their next message.
 */
export function PlansAssistant(): React.ReactElement {
  const params = useParams<{ id?: string }>();
  const planId = typeof params.id === "string" && params.id !== "new" ? params.id : null;
  const router = useRouter();
  const pathname = usePathname();
  const phone = useIsMobile();
  const [open, setOpen] = useState(false);

  const chat = useAssistantChat<PlansAssistantEvent, ProposalEntry>({
    endpoint: "/api/plans/assistant",
    context: () => ({ key: planId ?? "list", value: { planId } }),
    onEvent: (event) => {
      switch (event.type) {
        case "proposal":
          receive(event.proposal);
          return true;
        case "navigate":
          if (event.href !== pathname) router.push(event.href);
          return true;
        default:
          return false;
      }
    },
  });
  const { entries, draft, setDraft, busy, input } = chat;
  const { receive, update } = useProposals(chat);

  async function apply(entry: ProposalEntry): Promise<void> {
    update(entry.id, { state: "applying", error: undefined });
    const result = await applyPlanChangesAction(entry.proposal.set).catch(() => OFFLINE);
    if (!result.success) {
      update(entry.id, { state: "open", error: result.error });
      chat.note(`[Note: the user pressed Apply on "${entry.proposal.set.summary}" but it failed: ${result.error}]`);
      router.refresh();
      return;
    }
    const { createdPlans } = result.data;
    update(entry.id, { state: "applied", createdPlans });
    const created = createdPlans.map((p) => ` The new plan "${p.name}" has id ${p.id}.`).join("");
    chat.note(`[Note: the user applied "${entry.proposal.set.summary}"; it is saved.${created}]`);
    toast.success("Changes applied");
    // A new plan has a page of its own now.
    if (createdPlans[0]) router.push(`${PLANS}/${createdPlans[0].id}`);
    else router.refresh();
  }

  function cancel(entry: ProposalEntry): void {
    update(entry.id, { state: "cancelled" });
    chat.note(`[Note: the user discarded "${entry.proposal.set.summary}"; nothing was saved.]`);
  }

  return (
    <>
      <AssistantButton label="Open the plans assistant" onClick={() => setOpen(true)} hidden={open} />

      <ChatWindow open={open} onOpenChange={setOpen} phone={phone} slot="plans-assistant-window" focus={input} warm="plans">
        <ChatHeader
          title="Plans assistant"
          description="Create or change plans, incomes, expenses and debts. Nothing is saved until you apply it."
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
            <PlanProposalCard
              proposal={entry.proposal}
              state={entry.state}
              error={entry.error}
              createdPlans={entry.createdPlans}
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
          placeholder="Add a debt, change the strategy, compare plans…"
          label="Message the plans assistant"
          inputRef={input}
        />
      </ChatWindow>
    </>
  );
}
