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

const HEADLINE: Record<GooglePermissionReason, { title: string; lead: string }> = {
  connect: {
    title: "Let your plan read your spreadsheet",
    lead: "The plan needs your permission to read Google Sheets. It takes one step at Google, and works however you sign in to this app.",
  },
  reconnect: {
    title: "Connect Google again",
    lead: "Google stopped allowing access, so your spreadsheet cannot be read. Granting it again takes one step; the spreadsheet stays attached.",
  },
  scope: {
    title: "One permission was left out",
    lead: "Google connected, but without permission to read spreadsheets. On Google's screen, tick “See all your Google Sheets spreadsheets” before continuing.",
  },
  denied: {
    title: "Google was not connected",
    lead: "The sign-in was cancelled, so nothing changed. You can try again whenever you like.",
  },
};

const POINTS = [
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
] as const;

/**
 * What connecting Google means, before the user is sent there: the permission
 * asked for in plain words, what the app does with it, and how to take it
 * back. Continue is a plain link, since it leaves the site.
 */
export function GooglePermissionDialog({
  reason,
  connectHref,
  onClose,
}: {
  reason: GooglePermissionReason;
  connectHref: string;
  onClose: () => void;
}): React.ReactElement {
  const { title, lead } = HEADLINE[reason];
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
          {POINTS.map(({ icon: Icon, title: pointTitle, text }) => (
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
