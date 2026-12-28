"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Share2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { recordTripMessageCopyAction } from "@/app/actions/travel";
import { useReaderTimeZone } from "@/components/reader-time-zone";
import { OptionRow } from "@/components/travel/message-option-row";
import { messageChanges, messageDays, messagePayments, tripMessage, type MessageLanguage } from "@/lib/travel/share-message";
import { calendarDayInTimeZone } from "@/lib/utils/date";
import type { TripMessageCopy, TripWithRelations } from "@/types/travel";

const EVERYONE = "__everyone__";

/**
 * The trip as a text to paste into a chat: who it is for, in which language,
 * with or without the money — and the message itself, as it will be sent.
 * Nothing is sent from here; it is copied, or handed to the phone's own share
 * sheet. What it said is remembered, so the next one can open with what
 * changed since.
 */
export function TripShareMessage({
  trip,
  baseUrl,
  scopeToMemberId = null,
  copies = [],
}: {
  trip: TripWithRelations;
  baseUrl: string;
  /** The last message copied for each reader, as the page loaded it. */
  copies?: TripMessageCopy[];
  /** Traveller in focus on the page: where the picker starts. */
  scopeToMemberId?: string | null;
}): React.ReactElement {
  const [scopeId, setScopeId] = useState<string>(scopeToMemberId ?? EVERYONE);
  const [language, setLanguage] = useState<MessageLanguage>(() =>
    typeof navigator !== "undefined" && navigator.language.toLowerCase().startsWith("es") ? "es" : "en"
  );
  const [prices, setPrices] = useState(true);
  const [breakdown, setBreakdown] = useState(false);
  const [withLink, setWithLink] = useState(true);
  const [withChanges, setWithChanges] = useState(true);
  const timeZone = useReaderTimeZone();
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (copiedTimer.current && clearTimeout(copiedTimer.current)), []);
  const [now] = useState(() => Date.now());
  // Read once: the dialog only ever renders in a browser, and mostly a phone has a share sheet.
  const [canShare] = useState(() => typeof navigator !== "undefined" && typeof navigator.share === "function");

  const memberId = scopeId === EVERYONE ? null : scopeId;
  const who = trip.members.find((m) => m.id === memberId)?.name ?? null;
  const hasPayments = useMemo(() => messagePayments(trip, memberId).length > 0, [trip, memberId]);
  // A live link made for the same reader: the message can close with it.
  const link = useMemo(() => {
    const live = trip.shares.filter(
      (s) => s.revokedAt === null && (s.expiresAt === null || new Date(s.expiresAt).getTime() > now) && s.memberId === memberId
    );
    // A message without the money never closes with a link that shows it.
    const share = prices ? (live.find((s) => s.showPrices) ?? live[0]) : live.find((s) => !s.showPrices);
    return share ? `${baseUrl.replace(/\/$/, "")}/trips/${share.token}` : null;
  }, [trip.shares, memberId, baseUrl, now, prices]);

  // The page's copy, not a fresh one: copying does not move it, so the changes
  // stay in the text while the same message goes to a second chat.
  const last = copies.find((c) => c.memberId === memberId) ?? null;
  const sinceDay = last ? calendarDayInTimeZone(new Date(last.copiedAt), timeZone).toISOString().slice(0, 10) : null;
  const changeCount = last ? messageChanges(last.items, trip, { memberId, language, prices }).length : 0;
  const changesHint =
    sinceDay === null
      ? "Nothing copied for them yet"
      : changeCount === 0
        ? `Nothing changed since ${messageDays(sinceDay, null, "en")}`
        : `${changeCount} ${changeCount === 1 ? "change" : "changes"} since ${messageDays(sinceDay, null, "en")}`;

  const message = useMemo(
    () =>
      tripMessage(trip, {
        memberId,
        language,
        prices,
        payments: breakdown,
        link: withLink ? link : null,
        since: withChanges && last && sinceDay ? { day: sinceDay, items: last.items } : null,
      }),
    [trip, memberId, language, prices, breakdown, withLink, link, withChanges, last, sinceDay]
  );

  // Best effort: a message that was copied is copied whether or not it was remembered.
  // One sent without its waiting changes leaves them waiting for the next.
  const remember = (): void => {
    if (changeCount > 0 && !withChanges) return;
    void recordTripMessageCopyAction({ tripId: trip.id, memberId }).catch(() => undefined);
  };

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      remember();
      toast.success("Message copied");
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Could not copy the message. Select it and copy it by hand.");
    }
  };

  const share = async (): Promise<void> => {
    try {
      await navigator.share({ text: message });
      remember();
    } catch {
      // Closing the share sheet is not an error worth a toast.
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <Field className="gap-1.5">
        <FieldLabel htmlFor="message-scope" className="text-xs">
          Who is this message for?
        </FieldLabel>
        <Select value={scopeId} onValueChange={setScopeId}>
          <SelectTrigger id="message-scope" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value={EVERYONE}>Everyone — the whole trip</SelectItem>
              {trip.members.map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  {m.name}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>

      {/* The same list the several-trips message has: one setting a row,
          its name on the left and its control on the right. */}
      <div className="divide-y rounded-lg border">
        <OptionRow id="message-language" label="Language">
          <Select value={language} onValueChange={(v) => setLanguage(v as MessageLanguage)}>
            <SelectTrigger id="message-language" size="sm" className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="en">English</SelectItem>
                <SelectItem value="es">Español</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        </OptionRow>
        <OptionRow
          id="message-prices"
          label="Prices and payments"
          hint={who ? `${who.split(" ")[0]}'s part of each thing` : "What each thing costs the trip"}
        >
          <Switch id="message-prices" checked={prices} onCheckedChange={setPrices} />
        </OptionRow>
        {prices && (
          <OptionRow
            id="message-payments"
            label="Payment breakdown"
            hint={hasPayments ? "Each payment's day, amount and note" : "No payments recorded yet"}
          >
            <Switch
              id="message-payments"
              checked={hasPayments && breakdown}
              onCheckedChange={setBreakdown}
              disabled={!hasPayments}
            />
          </OptionRow>
        )}
        <OptionRow
          id="message-link"
          label="End with the link"
          hint={link ? "The one that opens this trip" : prices ? "Create one in the Link tab first" : "Create one without prices in the Link tab first"}
        >
          <Switch
            id="message-link"
            checked={link !== null && withLink}
            onCheckedChange={setWithLink}
            disabled={link === null}
          />
        </OptionRow>
        <OptionRow id="message-changes" label="Add latest changes" hint={changesHint}>
          <Switch
            id="message-changes"
            checked={changeCount > 0 && withChanges}
            onCheckedChange={setWithChanges}
            disabled={changeCount === 0}
          />
        </OptionRow>
      </div>

      <pre
        role="group"
        aria-label="The message"
        tabIndex={0}
        className="max-h-64 overflow-y-auto rounded-lg border bg-muted/30 p-3 font-sans text-sm whitespace-pre-wrap outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {message}
      </pre>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {canShare && (
          <Button type="button" variant="outline" onClick={() => void share()}>
            <Share2 />
            Send with…
          </Button>
        )}
        <Button type="button" onClick={() => void copy()}>
          {copied ? <Check /> : <Copy />}
          {copied ? "Copied" : "Copy message"}
        </Button>
      </div>
    </div>
  );
}
