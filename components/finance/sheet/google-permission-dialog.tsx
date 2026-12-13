"use client";

import { Eye, Link2, ShieldCheck, Unplug } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Text } from "@/components/ui/typography";

/** Why the dialog is up: a first link, a link Google dropped, or a sign-in that came back short. */
export type GooglePermissionReason = "connect" | "reconnect" | "scope" | "denied";

function headline(reason: GooglePermissionReason, picker: boolean): { title: string; lead: string } {
  switch (reason) {
    case "connect":
      return {
        title: "Let your plan read your spreadsheet",
        lead: picker
          ? "The plan needs your permission at Google first. It takes one step, and works however you sign in to this app. Then you choose the spreadsheet."
          : "The plan needs your permission to read Google Sheets. It takes one step at Google, and works however you sign in to this app.",
      };
    case "reconnect":
      return {
        title: "Connect Google again",
        lead: "Google's permission has to be granted again before a spreadsheet can be read or chosen. It takes one step; nothing in your plan changes.",
      };
    case "scope":
      return {
        title: "One permission was left out",
        lead: picker
          ? "Google connected, but without the permission for the files you choose. On Google's screen, leave its box ticked before continuing."
          : "Google connected, but without permission to read spreadsheets. On Google's screen, tick “See all your Google Sheets spreadsheets” before continuing.",
      };
    case "denied":
      return {
        title: "Google was not connected",
        lead: "The sign-in was cancelled, so nothing changed. You can try again whenever you like.",
      };
  }
}

type Point = { icon: typeof Eye; title: string; text: string };

const SHARED_POINTS: Point[] = [
  {
    icon: ShieldCheck,
    title: "Nothing changes without you",
    text: "What the spreadsheet says differently is shown to you first. You choose which changes the plan takes.",
  },
  {
    icon: Unplug,
    title: "Yours to undo",
    text: "Disconnect from this plan's settings at any time, or from your Google account's security page.",
  },
];

/** What is granted differs: one chosen file with the picker, every sheet with a pasted link. */
function points(picker: boolean): Point[] {
  const access: Point[] = picker
    ? [
        {
          icon: Link2,
          title: "Only the file you choose",
          text: "You pick the spreadsheet in Google's own window. The app cannot see or open anything else in your Drive.",
        },
        {
          icon: Eye,
          title: "It only reads",
          text: "Google words this permission as covering edits to the files you choose. This app never edits: it only reads your spreadsheet.",
        },
      ]
    : [
        {
          icon: Eye,
          title: "Read-only",
          text: "The app can read your spreadsheets. It can never edit, create or delete one.",
        },
        {
          icon: Link2,
          title: "Only the one you attach",
          text: "Google grants reading for all your sheets, as it has no narrower permission. The app opens only the spreadsheet whose link you paste.",
        },
      ];
  return [...access, ...SHARED_POINTS];
}

/**
 * What connecting Google means, before the user is sent there: the permission
 * asked for in plain words, what the app does with it, and how to take it
 * back. Continue is a plain link, since it leaves the site.
 */
export function GooglePermissionDialog({
  reason,
  picker,
  connectHref,
  onClose,
}: {
  reason: GooglePermissionReason;
  /** The spreadsheet is chosen in Google's picker: the narrower, per-file permission. */
  picker: boolean;
  connectHref: string;
  onClose: () => void;
}): React.ReactElement {
  const { title, lead } = headline(reason, picker);
  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{lead}</DialogDescription>
        </DialogHeader>

        <ul className="flex flex-col gap-3">
          {points(picker).map(({ icon: Icon, title: pointTitle, text }) => (
            <li key={pointTitle} className="flex items-start gap-3">
              <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <div className="flex min-w-0 flex-col gap-0.5">
                <Text weight="medium">{pointTitle}</Text>
                <Text variant="small">{text}</Text>
              </div>
            </li>
          ))}
        </ul>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Not now
          </Button>
          <Button asChild>
            <a href={connectHref}>Continue with Google</a>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
