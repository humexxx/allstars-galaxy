"use client";

import type { ComponentProps, ReactElement, ReactNode } from "react";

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
   * the pending label shows and a failure has somewhere to land; the caller
   * closes it. Left out, it closes on the click, which suits an optimistic
   * action.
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
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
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
              void onConfirm();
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
