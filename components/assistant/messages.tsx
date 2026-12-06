import { Fragment, type ReactNode } from "react";
import { CircleAlert } from "lucide-react";

import { Heading } from "@/components/ui/typography";

import { AssistantSpark, stagger } from "./spark";

/** What an empty chat offers; picking one fills the message box. */
export function Suggestions({
  title = "How can I help?",
  items,
  onPick,
}: {
  /** The empty chat's opening line. */
  title?: string;
  items: readonly string[];
  onPick: (text: string) => void;
}): React.ReactElement {
  return (
    <div className="flex flex-1 flex-col justify-end gap-4">
      <div className="assistant-rise flex flex-col gap-2">
        <AssistantSpark className="size-7" />
        <Heading level="h3" as="p" className="assistant-gradient-text w-fit text-transparent">
          {title}
        </Heading>
      </div>
      <div className="flex flex-col items-start gap-2">
        {items.map((s, i) => (
          <button
            key={s}
            type="button"
            onClick={() => onPick(s)}
            style={stagger(i + 1, 70)}
            className="assistant-rise rounded-2xl bg-secondary px-4 py-2.5 text-left text-sm transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The user's message, with anything they attached above it. */
export function UserBubble({ text, children }: { text: string; children?: ReactNode }): React.ReactElement {
  return (
    <div data-chat-anchor className="assistant-rise ml-10 flex flex-col items-end gap-1 self-end">
      {children}
      <p className="rounded-3xl rounded-br-md bg-secondary px-4 py-2.5 text-sm whitespace-pre-wrap text-secondary-foreground">
        {text}
      </p>
    </div>
  );
}

type Block = { kind: "text"; text: string } | { kind: "list"; items: string[] };

/** The reply's shape: paragraphs, and runs of "- " lines as lists. */
function blocksOf(text: string): Block[] {
  const blocks: Block[] = [];
  for (const line of text.split("\n")) {
    const item = /^\s*[-•]\s+(.*)$/.exec(line);
    const last = blocks.at(-1);
    if (item) {
      if (last?.kind === "list") last.items.push(item[1]);
      else blocks.push({ kind: "list", items: [item[1]] });
    } else if (line.trim()) {
      blocks.push({ kind: "text", text: line });
    }
  }
  return blocks;
}

/**
 * A run of text. While the answer is being written each word is its own
 * element, so a word that arrives fades in and the ones already there stay
 * put: the keys are positions, and a position only mounts once.
 */
function Words({ text, streaming }: { text: string; streaming: boolean }): ReactNode {
  if (!streaming) return text;
  return text.split(/(\s+)/).map((part, i) =>
    part.trim() ? (
      <span key={i} className="assistant-word">
        {part}
      </span>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    )
  );
}

/** The assistant's reply: no bubble, the page's own text, written in as it arrives. */
export function AssistantBubble({
  text,
  streaming = false,
}: {
  text: string;
  /** The answer is still arriving: new words fade in. */
  streaming?: boolean;
}): React.ReactElement {
  return (
    <div data-slot="assistant-message" className="mr-6 flex flex-col gap-2 text-sm leading-relaxed">
      {blocksOf(text).map((block, i) =>
        block.kind === "list" ? (
          <ul key={i} className="flex list-disc flex-col gap-1 pl-5 marker:text-muted-foreground">
            {block.items.map((item, n) => (
              <li key={n}>
                <Words text={item} streaming={streaming} />
              </li>
            ))}
          </ul>
        ) : (
          <p key={i} className="whitespace-pre-wrap">
            <Words text={block.text} streaming={streaming} />
          </p>
        )
      )}
    </div>
  );
}

export function AssistantError({ message }: { message: string }): React.ReactElement {
  return (
    <p
      role="alert"
      className="assistant-rise flex items-start gap-2 rounded-2xl bg-destructive/10 px-3 py-2 text-sm text-destructive"
    >
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      {message}
    </p>
  );
}

/** While an answer is on its way: what the assistant is doing, or "Thinking". */
export function AssistantStatus({ label }: { label: string | null }): React.ReactElement {
  return (
    <div role="status" className="assistant-rise flex items-center gap-2 text-sm">
      <AssistantSpark thinking />
      {/* Keyed, so a new step fades in rather than swapping under the reader. */}
      <span key={label ?? ""} className="assistant-word">
        <span className="assistant-shimmer-text">{label ?? "Thinking…"}</span>
      </span>
    </div>
  );
}
