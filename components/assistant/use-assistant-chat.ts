"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

import { readEvents } from "@/lib/ai/assistant/stream";

/** What every assistant's chat shows; an assistant adds its own kinds (a proposal card). */
export type BaseEntry =
  | { kind: "user"; id: string; text: string; images?: string[] }
  | { kind: "assistant"; id: string; text: string }
  | { kind: "error"; id: string; message: string };

/** The events every assistant's stream carries; each adds its own. */
type BaseEvent =
  | { type: "text"; text: string }
  | { type: "status"; label: string }
  | { type: "turn"; messages: unknown[] }
  | { type: "error"; message: string };

type Message = { role: "user" | "assistant" | "system"; content: unknown };

let nextId = 0;
const newId = (): string => `assistant-entry-${++nextId}`;

export type AssistantChat<Extra extends { kind: string; id: string }> = {
  entries: (BaseEntry | Extra)[];
  setEntries: React.Dispatch<React.SetStateAction<(BaseEntry | Extra)[]>>;
  draft: string;
  setDraft: (draft: string) => void;
  busy: boolean;
  status: string | null;
  /** The message box, focused when the window opens. */
  input: RefObject<HTMLTextAreaElement | null>;
  /** The scrolling list, kept at its bottom as the answer grows. */
  scroller: RefObject<HTMLDivElement | null>;
  /**
   * Sends one message. `content` replaces the plain text block (images, a
   * note about them); `images` are shown in the user's bubble.
   */
  send: (text: string, options?: { content?: unknown[]; images?: string[] }) => Promise<void>;
  /** Something the model must hear on the next message (what the user did with a card). */
  note: (text: string) => void;
  /**
   * Keeps a card at the end of the answer: what the assistant says after
   * proposing it is written above it, as a new paragraph of the same reply.
   * The card asks for a decision, and a decision is asked for last.
   */
  keepLast: (entryId: string) => void;
  /** The reply still being written, for its words to fade in; null when idle. */
  streamingId: string | null;
  /** The model already knows the user is on this page (it sent them there). */
  markTold: (key: string) => void;
  newId: () => string;
  reset: () => void;
};

/**
 * One assistant's chat state, shared by Travel, Sports and Plans: what the
 * user sees (`entries`), the conversation as the API keeps it (sent back to
 * the server untouched on every message), the notes owed to the model, and
 * the page context, sent only when it changed since the model was last told.
 *
 * The stream's common events are handled here; `onEvent` gets every event
 * first and returns true for the ones it handled itself (a proposal, a
 * navigation).
 */
export function useAssistantChat<
  Event extends { type: string },
  Extra extends { kind: string; id: string } = never,
>({
  endpoint,
  context,
  onEvent,
}: {
  endpoint: string;
  /** The page the user is on: `key` says whether it changed, `value` is what is sent. */
  context: () => { key: string; value: unknown };
  onEvent?: (event: Event, chat: AssistantChat<Extra>) => boolean;
}): AssistantChat<Extra> {
  const [entries, setEntries] = useState<(BaseEntry | Extra)[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const scroller = useRef<HTMLDivElement>(null);

  const transcript = useRef<Message[]>([]);
  const notes = useRef<string[]>([]);
  /** The context key the model was last told; null before the first message. */
  const told = useRef<string | null>(null);
  const assistantId = useRef(newId());
  /** The card this answer ends on, and whether its next words open a paragraph. */
  const heldLast = useRef<string | null>(null);
  const paragraph = useRef(false);

  /** The conversation follows the answer until the reader scrolls away from it. */
  const pinned = useRef(true);
  const watched = useRef<HTMLDivElement | null>(null);

  // The list mounts with the window, so the listeners follow the element.
  useEffect(() => {
    const el = scroller.current;
    if (el === watched.current) return;
    watched.current = el;
    pinned.current = true;
    if (!el) return;
    const leave = (): void => {
      pinned.current = false;
    };
    el.addEventListener("wheel", leave, { passive: true });
    el.addEventListener("touchmove", leave, { passive: true });
    // Back at the end, it follows again.
    el.addEventListener(
      "scroll",
      () => {
        if (el.scrollHeight - el.scrollTop - el.clientHeight < 48) pinned.current = true;
      },
      { passive: true }
    );
  });

  // The newest message stays at the top and the answer, then its card, grow
  // under it, so a long reply is read from its start rather than chased down
  // the window. Someone who scrolled away to read is left where they are.
  useEffect(() => {
    const el = scroller.current;
    if (!el || !pinned.current) return;
    const anchor = [...el.querySelectorAll<HTMLElement>("[data-chat-anchor]")].at(-1);
    const end = el.scrollHeight - el.clientHeight;
    const top = anchor
      ? Math.min(end, anchor.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - 16)
      : end;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (typeof el.scrollTo === "function") el.scrollTo({ top, behavior: calm ? "auto" : "smooth" });
    else el.scrollTop = top;
  }, [entries, status]);

  const appendText = (text: string): void => {
    const id = assistantId.current;
    const held = heldLast.current;
    const opens = paragraph.current;
    paragraph.current = false;
    setEntries((all) => {
      const at = all.findIndex((e) => e.id === id);
      if (at === -1) {
        // Nothing was said before the card: the reply still goes above it.
        const card = held ? all.findIndex((e) => e.id === held) : -1;
        if (card === -1) return [...all, { kind: "assistant", id, text }];
        return [...all.slice(0, card), { kind: "assistant", id, text }, ...all.slice(card)];
      }
      const entry = all[at];
      if (entry.kind !== "assistant") return all;
      const next = [...all];
      const before = (entry as { text: string }).text;
      next[at] = { kind: "assistant", id, text: before + (opens && before ? "\n\n" : "") + text };
      return next;
    });
  };

  const fail = (message: string): void =>
    setEntries((all) => [...all, { kind: "error", id: newId(), message }]);

  const chat: AssistantChat<Extra> = {
    entries,
    setEntries,
    draft,
    setDraft,
    busy,
    status,
    input,
    scroller,
    note: (text) => {
      notes.current.push(text);
    },
    keepLast: (entryId) => {
      heldLast.current = entryId;
      paragraph.current = true;
    },
    streamingId: busy ? (entries.findLast((e) => e.kind === "assistant")?.id ?? null) : null,
    markTold: (key) => {
      told.current = key;
    },
    newId,
    reset: () => {
      setEntries([]);
      transcript.current = [];
      notes.current = [];
      told.current = null;
    },
    send: async (text, options = {}) => {
      const message = text.trim();
      if (!message || busy) return;
      setDraft("");
      setBusy(true);
      pinned.current = true;
      setEntries((all) => [
        ...all,
        { kind: "user", id: newId(), text: message, ...(options.images?.length ? { images: options.images } : {}) },
      ]);

      const content = [
        ...notes.current.map((t) => ({ type: "text", text: t })),
        ...(options.content ?? [{ type: "text", text: message }]),
      ];
      notes.current = [];
      const history: Message[] = [...transcript.current, { role: "user", content }];
      transcript.current = history;
      const page = context();
      const sendContext = told.current !== page.key;
      told.current = page.key;

      assistantId.current = newId();
      heldLast.current = null;
      paragraph.current = false;
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ messages: history, context: sendContext ? page.value : undefined }),
        });
        if (!response.ok || !response.body) {
          const body = (await response.json().catch(() => null)) as { error?: string } | null;
          throw new Error(body?.error ?? "The assistant did not answer");
        }
        await readEvents<Event | BaseEvent>(response.body, (event) => {
          if (onEvent?.(event as Event, chat)) {
            setStatus(null);
            return;
          }
          const base = event as BaseEvent;
          switch (base.type) {
            case "text":
              setStatus(null);
              appendText(base.text);
              break;
            case "status":
              setStatus(base.label);
              break;
            case "turn":
              transcript.current = [...history, ...(base.messages as Message[])];
              break;
            case "error":
              fail(base.message);
              break;
          }
        });
      } catch (err) {
        fail(err instanceof Error ? err.message : "The assistant did not answer");
      } finally {
        setStatus(null);
        setBusy(false);
      }
    },
  };

  return chat;
}
