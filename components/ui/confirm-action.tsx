"use client";

import { useState, type ComponentProps, type ReactElement, type ReactNode } from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Spinner } from "@/components/ui/spinner";

type ConfirmActionProps = {
  /**
   * The control that asks: a single element that takes a ref and click. Left
   * out when something else opens the question (a menu item) through `open`.
   */
  children?: ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** The question, naming what is lost: `Delete “Rent”?` */
  title: ReactNode;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /**
   * Given at all (even `false`), the question stays open after the click so
   * the pending label shows, and closes when `onConfirm` settles (the caller
   * closes it when it passes `open`). Waiting for the page to redraw without
   * the row instead left it up whenever the redraw was slow. Left out, it
   * closes on the click, which suits an optimistic action.
   */
  pending?: boolean;
  pendingLabel?: string;
  /** `default` for a question that loses nothing (send, apply, publish). */
  tone?: "destructive" | "default";
  onConfirm: () => void | Promise<void>;
  onCloseAutoFocus?: ComponentProps<typeof AlertDialogContent>["onCloseAutoFocus"];
};

/**
 * Asks before a one-click action runs, destructive unless `tone` says otherwise. Wrap the control that
 * used to act at once; its own onClick goes to `onConfirm`.
 */
export function ConfirmAction({
  children,
  open,
  onOpenChange,
  title,
  description = "This cannot be undone.",
  confirmLabel = "Delete",
  cancelLabel = "Keep it",
  pending,
  pendingLabel = "Deleting…",
  tone = "destructive",
  onConfirm,
  onCloseAutoFocus,
}: ConfirmActionProps): ReactElement {
  const held = pending !== undefined;
  const controlled = open !== undefined;
  const [ownOpen, setOwnOpen] = useState(false);
  const setOpen = (next: boolean): void => {
    if (!controlled) setOwnOpen(next);
    onOpenChange?.(next);
  };
  const confirm = async (): Promise<void> => {
    try {
      await onConfirm();
    } finally {
      if (held && !controlled) setOwnOpen(false);
    }
  };
  return (
    <AlertDialog open={controlled ? open : ownOpen} onOpenChange={setOpen}>
      {children ? <AlertDialogTrigger asChild>{children}</AlertDialogTrigger> : null}
      <AlertDialogContent onCloseAutoFocus={onCloseAutoFocus}>
        <AlertDialogHeader>
          <AlertDialogTitle className="break-words">{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>{cancelLabel}</AlertDialogCancel>
          <AlertDialogAction
            variant={tone}
            disabled={pending}
            onClick={(event) => {
              if (held) event.preventDefault();
              void confirm();
            }}
          >
            {pending ? <Spinner /> : null}
            {pending ? pendingLabel : confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
