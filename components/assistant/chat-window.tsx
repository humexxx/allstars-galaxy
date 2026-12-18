"use client";

import { ConfirmAction } from "@/components/ui/confirm-action";
import { useEffect, type ReactNode, type RefObject } from "react";
import { ChevronDown, SquarePen, X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";

import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

import { AssistantSpark } from "./spark";

/** The corner button that opens an assistant. */
export function AssistantButton({
  label,
  hidden,
  onClick,
}: {
  label: string;
  hidden?: boolean;
  onClick: () => void;
}): React.ReactElement {
  return (
    <Button
      size="icon-lg"
      variant="outline"
      aria-label={label}
      data-slot="assistant-button"
      onClick={onClick}
      className={cn(
        // The corner itself, in every environment: the dev-tools wrench, where
        // it exists, moves up over this button rather than the other way round.
        "group/spark assistant-rise fixed right-4 bottom-safe-4 z-40 size-14 rounded-2xl bg-popover max-md:size-12 max-md:rounded-full shadow-lg hover:bg-popover",
        hidden && "hidden"
      )}
    >
      <AssistantSpark className="size-6 transition-transform duration-500 ease-emphasized group-hover/spark:rotate-90" />
    </Button>
  );
}

/**
 * Where the chat sits. A phone gives it the whole screen. Anything wider gets
 * a window floating in the corner: no dimming, and the page behind it stays
 * in view and in reach. Clicking the page puts the window away, as Escape and
 * the close button do; the conversation is still there when it is reopened.
 */
export function ChatWindow({
  open,
  onOpenChange,
  phone,
  slot,
  focus,
  warm,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  phone: boolean;
  /** The floating window's `data-slot`. */
  slot: string;
  /** What takes the focus when the window opens: the message box. */
  focus: RefObject<HTMLElement | null>;
  /** Which assistant this is: opening the window readies it for the first message. */
  warm: "plans" | "trading" | "travel" | "sports";
  children: ReactNode;
}): React.ReactElement {
  useEffect(() => {
    if (!open) return;
    void fetch("/api/assistant/warm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assistant: warm }),
    }).catch(() => undefined);
  }, [open, warm]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange} modal={phone}>
      {phone ? (
        <SheetContent side="right" className="flex flex-col gap-0 data-[side=right]:w-full">
          {children}
          {/* The sheet's own close is in the far corner; this one is where the
              thumb already is, under the composer. */}
          <div className="shrink-0 px-4 pb-safe-3">
            <SheetClose asChild>
              <Button variant="ghost" className="w-full text-muted-foreground">
                <ChevronDown />
                Close chat
              </Button>
            </SheetClose>
          </div>
        </SheetContent>
      ) : (
        // Not portalled: the content's own presence plays the exit animation,
        // which a wrapper inside the portal would cut short. The wrapper only
        // places the window and lets clicks through to the page around it.
        <div className="pointer-events-none fixed inset-y-4 right-4 z-50 flex flex-col justify-end">
          <DialogPrimitive.Content
            data-slot={slot}
            onOpenAutoFocus={(e) => {
              e.preventDefault();
              focus.current?.focus();
            }}
            // A press on the page puts the window away: the conversation is
            // kept, and the page it was covering is what the reader wants now.
            // Not a toast, though — "Undo" sits outside the window and belongs
            // to it. And not focus merely moving on: only a press says "away".
            onPointerDownOutside={(e) => {
              if ((e.target as Element | null)?.closest?.("[data-sonner-toaster]")) e.preventDefault();
            }}
            onFocusOutside={(e) => e.preventDefault()}
            className="pointer-events-auto relative flex h-160 max-h-full w-sm origin-bottom-right flex-col overflow-hidden rounded-3xl border bg-popover text-sm shadow-2xl duration-300 ease-emphasized data-open:animate-in data-open:fade-in-0 data-open:zoom-in-90 data-open:slide-in-from-bottom-6 data-closed:animate-out data-closed:duration-200 data-closed:fade-out-0 data-closed:zoom-out-95 data-closed:slide-out-to-bottom-4 motion-reduce:animate-none!"
          >
            {children}
            <DialogPrimitive.Close asChild>
              <Button variant="ghost" size="icon-sm" className="absolute top-4 right-4">
                <X />
                <span className="sr-only">Close</span>
              </Button>
            </DialogPrimitive.Close>
          </DialogPrimitive.Content>
        </div>
      )}
    </Sheet>
  );
}

/** The window's title row, with "New chat" once there is a conversation to drop. */
export function ChatHeader({
  title,
  description,
  onReset,
  busy,
}: {
  title: string;
  description: string;
  /** Absent while there is nothing to start over from. */
  onReset?: () => void;
  busy?: boolean;
}): React.ReactElement {
  return (
    <SheetHeader className="pr-12">
      <div className="flex min-h-8 items-center justify-between gap-2">
        <SheetTitle className="flex items-center gap-2">
          <AssistantSpark thinking={busy} /> {title}
        </SheetTitle>
        {onReset && (
          // Beside the sheet's close button: one stray tap used to lose the thread.
          <ConfirmAction
            title="Start a new chat?"
            description="This conversation is cleared. Changes it already made stay."
            confirmLabel="New chat"
            onConfirm={onReset}
          >
            <Button size="icon-sm" variant="ghost" disabled={busy} aria-label="New chat" title="New chat">
              <SquarePen />
            </Button>
          </ConfirmAction>
        )}
      </div>
      {/* It introduces an empty chat; a conversation needs the room. */}
      <SheetDescription className={cn(onReset && "sr-only")}>{description}</SheetDescription>
    </SheetHeader>
  );
}
