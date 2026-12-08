"use client";

import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { useParams, usePathname, useRouter } from "next/navigation";
import { Check, Paperclip, Sparkles, Undo2, X } from "lucide-react";
import { toast } from "sonner";

import { emulateTravelProposalAction } from "@/app/actions/dev-tools";
import { applyTravelChangesAction, undoTravelChangesAction } from "@/app/actions/travel-assistant";
import { AssistantButton, ChatHeader, ChatWindow } from "@/components/assistant/chat-window";
import { Composer } from "@/components/assistant/composer";
import {
  AssistantBubble,
  AssistantError,
  AssistantStatus,
  Suggestions,
  UserBubble,
} from "@/components/assistant/messages";
import { useDevToolsCommands, useRegisterDevTool } from "@/components/dev-tools/dev-tools-context";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";
import { useIsMobile } from "@/hooks/use-mobile";
import { useAssistantChat } from "@/components/assistant/use-assistant-chat";
import { uploadTripPhoto, type UploadedPhoto } from "@/lib/travel/photo-upload";
import type {
  TravelAssistantEvent,
  TravelAssistantMessage,
  TravelChangeLine,
  TravelProposal,
} from "@/types/travel-assistant";

type TravelAssistantContent = Exclude<TravelAssistantMessage["content"], string>[number];

import { TripPhoto } from "../trip-photo";
import { PendingProposalProvider, SETTLE_MS, type PendingProposal } from "./pending-preview";
import { PendingReviewBar } from "./pending-review-bar";
import { ProposalCard, type ProposalState } from "./proposal-card";

type ProposalEntry = {
  kind: "proposal";
  id: string;
  proposal: TravelProposal;
  state: ProposalState;
  applied?: TravelChangeLine[];
  undoToken?: string | null;
  error?: string;
};

const SUGGESTIONS = [
  "Plan Orlando from Jan 16 to 24: flights SJO → MCO, a hotel near the parks and two days at Universal",
  "What do I still need to book on my next trip?",
  "Move everything on this trip one day later",
];

const TRAVEL = "/portal/entertainment/travel-planner";
/** The dev drawer's closing slide, waited out before a dev tool changes the page. */
const DRAWER_CLOSE_MS = 350;
/** How long a trip the assistant proposes is watched opening in the list before its page takes over. */
const LIST_BEAT_MS = 1100;
const OFFLINE = { success: false as const, error: "Could not reach the server. Nothing was saved. Try again." };

/**
 * The travel assistant: a corner button on the Travel pages that opens a chat.
 *
 * The conversation lives here, in the layout, so it survives moving between
 * the trip list and a trip. It holds two things: what the user sees
 * (`entries`) and the conversation as the API keeps it (`transcript`), which
 * goes back to the server untouched on every message.
 *
 * Nothing the assistant proposes is written until the user presses Apply, and
 * what the user did with a card reaches the model as a note on their next
 * message — the model would otherwise go on assuming its changes were saved.
 *
 * It wraps the Travel pages so they can draw the open proposal on themselves:
 * when one arrives, the assistant opens the trip it touches and the page shows
 * the trip as it would be. On a wide screen the chat floats in a corner, so
 * the page stays in view beside it; a phone has room for one of the two, so
 * the chat makes way and a bar on the page applies or discards.
 */
export function TravelAssistant({ children }: { children?: ReactNode }) {
  const params = useParams<{ id?: string }>();
  const tripId = typeof params.id === "string" && params.id !== "new" ? params.id : null;
  const router = useRouter();
  const pathname = usePathname();
  const phone = useIsMobile();

  const [open, setOpen] = useState(false);
  /** The chat said something after it made way for a proposal. */
  const [unread, setUnread] = useState(false);
  const [attachments, setAttachments] = useState<UploadedPhoto[]>([]);
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  /** The proposal this message brought, opened on the page once the answer is in. */
  const proposed = useRef<TravelProposal | null>(null);
  /** The proposal applied a moment ago, while its marks settle into the page. */
  const [settling, setSettling] = useState<string | null>(null);
  const settleTimer = useRef<number | undefined>(undefined);
  // On the root, so every pending mark on any page can answer it from CSS.
  useEffect(() => {
    document.documentElement.toggleAttribute("data-assistant-settling", settling !== null);
    return () => document.documentElement.removeAttribute("data-assistant-settling");
  }, [settling]);
  const listBeat = useRef<number | undefined>(undefined);
  useEffect(
    () => () => {
      window.clearTimeout(settleTimer.current);
      window.clearTimeout(listBeat.current);
    },
    []
  );

  const chat = useAssistantChat<TravelAssistantEvent, ProposalEntry>({
    endpoint: "/api/travel/assistant",
    context: () => ({ key: tripId ?? "list", value: { tripId } }),
    onEvent: (event, chat) => {
      switch (event.type) {
        case "proposal":
          proposed.current = event.proposal;
          const cardId = chat.newId();
          chat.setEntries((all) => [
            // A newer proposal replaces one still waiting: the page shows one.
            ...all.map((e) =>
              e.kind === "proposal" && e.state === "open" ? { ...e, state: "cancelled" as const } : e
            ),
            { kind: "proposal", id: cardId, proposal: event.proposal, state: "open" },
          ]);
          // The card closes the answer: what is said after it reads above it.
          chat.keepLast(cardId);
          return true;
        case "navigate":
          if (event.href !== pathname) router.push(event.href);
          return true;
        default:
          return false;
      }
    },
  });
  const { entries, setEntries, draft, setDraft, busy, status, input, scroller } = chat;

  const update = (id: string, patch: Partial<ProposalEntry>): void =>
    setEntries((all) => all.map((e) => (e.id === id && e.kind === "proposal" ? { ...e, ...patch } : e)));

  async function attach(files: FileList | null): Promise<void> {
    if (!files?.length) return;
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        const uploaded = await uploadTripPhoto(file, "assistant");
        setAttachments((all) => [...all, uploaded]);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  async function send(text: string): Promise<void> {
    const images = attachments;
    const message = text.trim() || (images.length ? "(See the attached images.)" : "");
    if (!message || busy || uploading) return;
    setAttachments([]);

    // Claude sees each picture, and the note gives it what it needs to save
    // one as a cover or a photo if asked.
    const imageNote = images.length
      ? `[Attached images: ${images.map((i, n) => `${n + 1}. url=${i.url} storagePath=${i.storagePath}`).join("; ")}]`
      : null;
    const content: TravelAssistantContent[] = [
      ...images.map((i) => ({ type: "image" as const, source: { type: "url" as const, url: i.url } })),
      ...(imageNote ? [{ type: "text" as const, text: imageNote }] : []),
      { type: "text" as const, text: message },
    ];
    proposed.current = null;
    await chat.send(message, { content, images: images.map((i) => i.url) });
    if (proposed.current) showOnPage(proposed.current);
  }

  /** Opens the page the proposal changes; on a phone, the chat makes way for it. */
  function showOnPage(proposal: TravelProposal): void {
    const fresh = proposal.previews.find((p) => p.isNew);
    const first = proposal.previews[0];
    // A place already visited has no trip page: it is shown on the trips' map.
    const onMap = proposal.lines.some((l) => l.subject === "visit");
    const target = fresh ? `${TRAVEL}/preview` : first ? `${TRAVEL}/${first.tripId}` : onMap ? TRAVEL : null;
    if (!target) return;
    window.clearTimeout(listBeat.current);
    // From the list, a new trip is first seen taking its place among the
    // others; then its page opens and its plans arrive on it.
    const viaList =
      Boolean(fresh) && pathname === TRAVEL && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (viaList) listBeat.current = window.setTimeout(() => router.push(target), LIST_BEAT_MS);
    else if (target !== pathname) router.push(target);
    if (phone) {
      setOpen(false);
      setUnread(true);
    }
  }

  /**
   * Holds an applied proposal's preview on the page for a beat, so the change
   * is seen happening. Skipped for anyone who asked for less motion: for them
   * the page simply becomes the saved trip, as before.
   */
  function settle(entryId: string): void {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setSettling(entryId);
    window.clearTimeout(settleTimer.current);
    settleTimer.current = window.setTimeout(() => setSettling(null), SETTLE_MS);
  }

  async function apply(entry: ProposalEntry): Promise<void> {
    // Applied from the list, before its page opened: the page it would have
    // opened is about to have nothing on it.
    window.clearTimeout(listBeat.current);
    update(entry.id, { state: "applying", error: undefined });
    // A dropped connection rejects instead of answering; the card must not stay "applying".
    const result = await applyTravelChangesAction(entry.proposal.set).catch(() => OFFLINE);
    if (!result.success) {
      update(entry.id, { state: "open", error: result.error });
      chat.note(`[Note: the user pressed Apply on "${entry.proposal.set.summary}" but it failed: ${result.error}. Nothing was saved.]`);
      return;
    }
    const { lines, undoToken } = result.data;
    update(entry.id, { state: "applied", applied: lines, undoToken });
    const createdTrips = lines.filter((l) => l.subject === "trip" && l.action === "add" && l.tripId);
    const created = createdTrips.map((l) => ` The new trip "${l.title}" has id ${l.tripId}.`).join("");
    chat.note(`[Note: the user applied "${entry.proposal.set.summary}"; it is saved.${created}]`);

    // The preview page was a stand-in; the trip has a page of its own now.
    // A trip that is gone leaves the user on the list.
    if (createdTrips[0]?.tripId) router.push(`${TRAVEL}/${createdTrips[0].tripId}`);
    else if (lines.some((l) => l.subject === "trip" && l.action === "remove" && pathname.endsWith(l.entityId ?? "-")))
      router.push(TRAVEL);
    // Staying on the page: the change is shown landing on it.
    else settle(entry.id);
    toast.success("Changes applied", {
      action: undoToken
        ? { label: "Undo", onClick: () => void undo({ ...entry, state: "applied", applied: lines, undoToken }) }
        : undefined,
    });
  }

  function cancel(entry: ProposalEntry): void {
    window.clearTimeout(listBeat.current);
    update(entry.id, { state: "cancelled", error: undefined });
    chat.note(`[Note: the user cancelled "${entry.proposal.set.summary}"; nothing was saved.]`);
    if (pathname === `${TRAVEL}/preview`) router.push(TRAVEL);
  }

  async function undo(entry: ProposalEntry): Promise<void> {
    if (!entry.undoToken) return;
    setSettling(null);
    update(entry.id, { state: "undoing", error: undefined });
    const result = await undoTravelChangesAction(entry.undoToken).catch(() => OFFLINE);
    if (!result.success) {
      update(entry.id, { state: "applied", error: result.error });
      return;
    }
    update(entry.id, { state: "undone" });
    chat.note(`[Note: the user undid "${entry.proposal.set.summary}"; those changes are reverted.]`);
    // A trip the undo removed again has no page to stay on.
    const createdHere = entry.applied?.some(
      (l) => l.subject === "trip" && l.action === "add" && l.tripId && pathname.endsWith(l.tripId)
    );
    if (createdHere) router.push(TRAVEL);
    else router.refresh();
  }

  const reset = chat.reset;

  const waiting = entries.findLast(
    (e): e is ProposalEntry => e.kind === "proposal" && (e.state === "open" || e.state === "applying")
  );
  // Just applied: its preview stays up while the marks settle into the page.
  const settled = waiting
    ? undefined
    : entries.find((e): e is ProposalEntry => e.kind === "proposal" && e.id === settling && e.state === "applied");
  const shown = waiting ?? settled;
  const pending: PendingProposal | null = shown
    ? {
        id: shown.id,
        summary: shown.proposal.set.summary,
        previews: shown.proposal.previews,
        visits: (shown.applied ?? shown.proposal.lines).flatMap((l) =>
          l.subject === "visit" && l.action !== "change"
            ? [{ id: l.entityId ?? l.title, action: l.action, title: l.title, detail: l.detail, places: l.places ?? [] }]
            : []
        ),
        count: shown.proposal.lines.length,
        applying: shown.state === "applying",
        settling: shown === settled,
        apply: () => (waiting ? void apply(waiting) : undefined),
        discard: () => (waiting ? cancel(waiting) : undefined),
      }
    : null;

  // Only the newest receipt can be undone: undoing an older one would put
  // back fields a later change has since moved on from.
  const lastApplied = entries.findLast(
    (e): e is ProposalEntry => e.kind === "proposal" && (e.state === "applied" || e.state === "undoing")
  )?.id;

  const openChat = (): void => {
    setOpen(true);
    setUnread(false);
  };

  // The dev drawer's way to watch a proposal land and settle without a
  // message to the model. The tools are built once (the drawer re-registers
  // on identity), so they reach this render's state through a ref.
  const devTools = useDevToolsCommands();
  const devRef = useRef({
    emulate: async (): Promise<void> => {},
    apply: async (): Promise<void> => {},
    undo: (): void => {},
  });
  useEffect(() => {
    // The drawer covers the page: it closes first, so the change is seen.
    // From a timer: the drawer runs a tool inside a transition, which would
    // hold the closing back until the tool is done.
    const leaveDrawer = async (): Promise<void> => {
      window.setTimeout(() => devTools?.setOpen(false), 0);
      await new Promise((done) => window.setTimeout(done, DRAWER_CLOSE_MS));
    };
    devRef.current = {
      emulate: async () => {
        await leaveDrawer();
        const result = await emulateTravelProposalAction(tripId).catch(() => OFFLINE);
        if (!result.success) {
          toast.error(result.error);
          return;
        }
        const proposal = result.data;
        setEntries((all) => [
          ...all.map((e) => (e.kind === "proposal" && e.state === "open" ? { ...e, state: "cancelled" as const } : e)),
          { kind: "proposal", id: chat.newId(), proposal, state: "open" },
        ]);
        showOnPage(proposal);
      },
      apply: async () => {
        if (!waiting) {
          toast.error("No proposal is waiting. Emulate one first.");
          return;
        }
        await leaveDrawer();
        void apply(waiting);
      },
      undo: () => {
        window.setTimeout(() => devTools?.setOpen(false), 0);
        const last = entries.findLast(
          (e): e is ProposalEntry => e.kind === "proposal" && e.state === "applied" && Boolean(e.undoToken)
        );
        if (last) void undo(last);
        else toast.error("Nothing applied to undo");
      },
    };
  });
  const canApply = waiting?.state === "open";
  const canUndo = entries.some((e) => e.kind === "proposal" && e.state === "applied" && Boolean(e.undoToken));
  const onTrip = tripId !== null;
  const devTool = useMemo(
    () => ({
      id: "travel:emulate-assistant",
      kind: "custom" as const,
      section: "Travel assistant",
      render: () => (
        <EmulateBox
          onTrip={onTrip}
          canApply={canApply}
          canUndo={canUndo}
          onEmulate={() => devRef.current.emulate()}
          onApply={() => devRef.current.apply()}
          onUndo={() => devRef.current.undo()}
        />
      ),
    }),
    [onTrip, canApply, canUndo]
  );
  useRegisterDevTool(devTool);

  return (
    <PendingProposalProvider value={pending}>
      {children}
      {/* With the chat open, its card decides; the bar is for when it is not. */}
      {waiting && !open && <PendingReviewBar proposal={pending!} onOpenChat={openChat} unread={unread} />}
      {/* The review bar carries its own way back to the chat. */}
      <AssistantButton label="Open the travel assistant" onClick={openChat} hidden={open || Boolean(waiting)} />

      <ChatWindow open={open} onOpenChange={setOpen} phone={phone} slot="travel-assistant-window" focus={input}>
        <ChatHeader
          title="Travel assistant"
          description="Describe a trip or a change. Nothing is saved until you apply it."
          onReset={entries.length > 0 ? reset : undefined}
          busy={busy}
        />

        <div
          ref={scroller}
          role="log"
          aria-live="polite"
          aria-busy={chat.streamingId !== null}
          className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4"
        >
          {entries.length === 0 && <Suggestions title="Where to next?" items={SUGGESTIONS} onPick={setDraft} />}

          {entries.map((entry) => {
            switch (entry.kind) {
              case "user":
                return (
                  <UserBubble key={entry.id} text={entry.text}>
                    {entry.images && entry.images.length > 0 && (
                      <div className="flex flex-wrap justify-end gap-1">
                        {entry.images.map((url) => (
                          <span key={url} className="relative block size-16 overflow-hidden rounded-lg bg-muted">
                            <TripPhoto src={url} alt="Attached image" sizes="64px" />
                          </span>
                        ))}
                      </div>
                    )}
                  </UserBubble>
                );
              case "assistant":
                return <AssistantBubble key={entry.id} text={entry.text} streaming={entry.id === chat.streamingId} />;
              case "error":
                return <AssistantError key={entry.id} message={entry.message} />;
              case "proposal":
                return (
                  <ProposalCard
                    key={entry.id}
                    proposal={entry.proposal}
                    state={entry.state}
                    applied={entry.applied}
                    error={entry.error}
                    canUndo={entry.id === lastApplied && Boolean(entry.undoToken)}
                    onApply={() => void apply(entry)}
                    onCancel={() => cancel(entry)}
                    onUndo={() => void undo(entry)}
                  />
                );
            }
          })}

          {busy && <AssistantStatus label={status} />}
        </div>

        <Composer
          draft={draft}
          onDraftChange={setDraft}
          onSend={() => void send(draft)}
          busy={busy}
          canSend={!busy && !uploading && (Boolean(draft.trim()) || attachments.length > 0)}
          placeholder="Plan a trip, add a booking, change dates…"
          label="Message the travel assistant"
          inputRef={input}
          above={
            (attachments.length > 0 || uploading) && (
              <div className="flex flex-wrap gap-2">
                {attachments.map((a) => (
                  <span key={a.storagePath} className="relative block size-14 overflow-hidden rounded-lg bg-muted">
                    <TripPhoto src={a.url} alt="Image to send" sizes="56px" />
                    <button
                      type="button"
                      aria-label="Remove this image"
                      onClick={() => setAttachments((all) => all.filter((x) => x !== a))}
                      className="absolute top-0.5 right-0.5 grid size-5 place-items-center rounded-full bg-black/60 text-white"
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                ))}
                {uploading && (
                  <span className="grid size-14 place-items-center rounded-lg bg-muted">
                    <Spinner />
                  </span>
                )}
              </div>
            )
          }
          before={
            <>
              <input
                ref={fileInput}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => void attach(e.target.files)}
              />
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label="Attach images"
                onClick={() => fileInput.current?.click()}
                disabled={busy || uploading}
                className="rounded-full"
              >
                <Paperclip />
              </Button>
            </>
          }
        />
      </ChatWindow>
    </PendingProposalProvider>
  );
}

/**
 * The dev drawer's one box for the assistant: emulate a proposal, apply it,
 * undo it. What it emulates follows the page — a trip's changes on a trip, a
 * whole new trip on the list — and a step that has nothing to act on is off.
 */
function EmulateBox({
  onTrip,
  canApply,
  canUndo,
  onEmulate,
  onApply,
  onUndo,
}: {
  onTrip: boolean;
  canApply: boolean;
  canUndo: boolean;
  onEmulate: () => Promise<void>;
  onApply: () => Promise<void>;
  onUndo: () => void;
}): React.ReactElement {
  const [emulating, startEmulating] = useTransition();
  return (
    <div className="flex flex-col gap-3">
      <div className="min-w-0">
        <Text weight="medium">{onTrip ? "Emulate changes to this trip" : "Emulate a new trip"}</Text>
        <Text variant="small">
          {onTrip
            ? "A proposal as the assistant would make it: a price, a moved day, a new row, a removal and a reordered day."
            : "A proposal as the assistant would make it: a trip from nothing, opening in the list and then filling its page."}{" "}
          Nothing is saved until it is applied.
        </Text>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Button size="sm" variant="outline" disabled={emulating} onClick={() => startEmulating(onEmulate)}>
          {emulating ? <Spinner /> : <Sparkles />}
          Emulate
        </Button>
        <Button size="sm" variant="outline" disabled={!canApply} onClick={() => void onApply()}>
          <Check />
          Apply
        </Button>
        <Button size="sm" variant="outline" disabled={!canUndo} onClick={onUndo}>
          <Undo2 />
          Undo
        </Button>
      </div>
    </div>
  );
}
