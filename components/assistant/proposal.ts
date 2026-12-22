/** Where an assistant's proposal card stands: waiting, being written, written or dropped. */
export type ProposalState = "open" | "applying" | "applied" | "cancelled";

/**
 * A proposal card in an assistant's chat. `State` widens the states for an
 * assistant that can do more with a card (travel undoes one); `Extra` carries
 * what the card learns once applied.
 */
export type ProposalEntry<
  Proposal,
  State extends string = ProposalState,
  Extra extends object = Record<never, never>,
> = {
  kind: "proposal";
  id: string;
  proposal: Proposal;
  state: State;
  error?: string;
} & Extra;
