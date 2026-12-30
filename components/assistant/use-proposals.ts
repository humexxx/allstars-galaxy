import type { ProposalEntry } from "./proposal";
import type { AssistantChat } from "./use-assistant-chat";

/**
 * What an apply answers when the connection drops: a server action rejects
 * then instead of answering, and the card must not stay "applying".
 */
export const OFFLINE = { success: false as const, error: "Could not reach the server. Nothing was saved. Try again." };

/** The proposal cards of one assistant's chat: one arriving, and one changing state. */
export function useProposals<Entry extends ProposalEntry<unknown, string>>(
  chat: AssistantChat<Entry>
): {
  receive: (proposal: Entry["proposal"]) => void;
  update: (id: string, patch: Partial<Entry>) => void;
} {
  return {
    receive: (proposal) => {
      const cardId = chat.newId();
      const card = { kind: "proposal", id: cardId, proposal, state: "open" } as Entry;
      chat.setEntries((all) => [
        // A newer proposal replaces one still waiting: only one is ever open.
        ...all.map((e) => (e.kind === "proposal" && e.state === "open" ? { ...e, state: "cancelled" as const } : e)),
        card,
      ]);
      // The card closes the answer: what is said after it reads above it.
      chat.keepLast(cardId);
    },
    update: (id, patch) =>
      chat.setEntries((all) => all.map((e) => (e.id === id && e.kind === "proposal" ? { ...e, ...patch } : e))),
  };
}
