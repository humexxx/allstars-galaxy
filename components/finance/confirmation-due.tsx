"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import { TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const DISMISS_KEY_PREFIX = "cg-confirmation-dismissed:";

/** The reader's calendar day: a UTC key expired at 7pm for someone in UTC-5
 *  and then re-showed the prompt mid-afternoon. */
function dismissKeyFor(planId: string): string {
  const now = new Date();
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return `${DISMISS_KEY_PREFIX}${planId}:${day}`;
}

function subscribeStorage(cb: () => void): () => void {
  window.addEventListener("storage", cb);
  return () => window.removeEventListener("storage", cb);
}

// A page streams in pieces and React hydrates them one at a time. An open
// dialog hides the rest of the page from assistive tech by writing
// `aria-hidden` on it, down to the siblings of every live region. Opened while
// a piece is still waiting its turn, it writes on HTML React has not claimed
// yet, and React then reports attributes it never rendered. So the prompt
// waits for the browser to go idle: what has arrived by then is hydrated.
let settled = false;

function subscribeSettled(cb: () => void): () => void {
  if (settled) return () => undefined;
  const settle = (): void => {
    settled = true;
    cb();
  };
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(settle, { timeout: 2000 });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(settle, 200);
  return () => window.clearTimeout(id);
}

// The dashboard's prompt and the card's button are streamed apart, so the
// button learns from here whether a prompt is on the page and asks it to open.
let openPrompt: (() => void) | null = null;
const promptListeners = new Set<() => void>();

function subscribePrompt(cb: () => void): () => void {
  promptListeners.add(cb);
  return () => promptListeners.delete(cb);
}

function setPrompt(next: (() => void) | null): void {
  openPrompt = next;
  promptListeners.forEach((cb) => cb());
}

export type DailyConfirmation = {
  open: boolean;
  /** Opens it whatever the day's dismissal says: the warning button. */
  show: () => void;
  /** Puts it away for this visit; the day is not marked done. */
  close: () => void;
  /** "Skip for now" or a saved confirmation: not again today, on any page. */
  dismissForToday: () => void;
};

/**
 * The confirmation dialog's open state wherever it opens by itself: once a
 * day while the period is `due`, on whichever page is visited first. Skipping
 * marks the reader's day in localStorage, shared by every page, so it is back
 * the next day.
 */
export function useDailyConfirmation(planId: string, due: boolean): DailyConfirmation {
  const dismissKey = dismissKeyFor(planId);
  const dismissed = useSyncExternalStore(
    subscribeStorage,
    () => window.localStorage.getItem(dismissKey) !== null,
    () => true
  );
  const pageSettled = useSyncExternalStore(
    subscribeSettled,
    () => settled,
    () => false
  );
  const [asked, setAsked] = useState(false);
  const [closed, setClosed] = useState(false);

  const show = useCallback((): void => setAsked(true), []);
  const close = useCallback((): void => {
    setAsked(false);
    setClosed(true);
  }, []);
  const dismissForToday = useCallback((): void => {
    window.localStorage.setItem(dismissKey, "1");
  }, [dismissKey]);

  return {
    open: asked || (due && pageSettled && !dismissed && !closed),
    show,
    close,
    dismissForToday,
  };
}

/** Lets `ConfirmationDueButton` find and open the prompt this hook belongs to. */
export function useConfirmationPromptOnPage(show: () => void): void {
  useEffect(() => {
    setPrompt(show);
    return () => setPrompt(null);
  }, [show]);
}

const DUE_LABEL = "This period isn't confirmed yet: confirm your balances";

/** The warning that opens the confirmation dialog, for an unconfirmed period. */
export function ConfirmationWarningButton({ onClick }: { onClick: () => void }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="outline"
          size="icon-sm"
          onClick={onClick}
          aria-label={DUE_LABEL}
          className="text-warning"
        >
          <TriangleAlert />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{DUE_LABEL}</TooltipContent>
    </Tooltip>
  );
}

/**
 * The dashboard card's warning: there only while the page holds a prompt,
 * which the server renders only for a period that is due.
 */
export function ConfirmationDueButton() {
  const open = useSyncExternalStore(
    subscribePrompt,
    () => openPrompt,
    () => null
  );
  return open ? <ConfirmationWarningButton onClick={open} /> : null;
}
