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
import { Text } from "@/components/ui/typography";
import { tripMessage, type MessageLanguage } from "@/lib/travel/share-message";
import type { TripWithRelations } from "@/types/travel";

const EVERYONE = "__everyone__";

/**
 * The trip as a text to paste into a chat: who it is for, in which language,
 * with or without the money — and the message itself, as it will be sent.
 * Nothing is stored and nothing is sent from here; it is copied, or handed to
 * the phone's own share sheet.
 */
export function TripShareMessage({
  trip,
  baseUrl,
  scopeToMemberId = null,
}: {
  trip: TripWithRelations;
  baseUrl: string;
  /** Traveller in focus on the page: where the picker starts. */
  scopeToMemberId?: string | null;
}): React.ReactElement {
  const [scopeId, setScopeId] = useState<string>(scopeToMemberId ?? EVERYONE);
  const [language, setLanguage] = useState<MessageLanguage>(() =>
    typeof navigator !== "undefined" && navigator.language.toLowerCase().startsWith("es") ? "es" : "en"
  );
  const [prices, setPrices] = useState(true);
  const [withLink, setWithLink] = useState(true);
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (copiedTimer.current && clearTimeout(copiedTimer.current)), []);
  const [now] = useState(() => Date.now());
  // Read once: the dialog only ever renders in a browser, and mostly a phone has a share sheet.
  const [canShare] = useState(() => typeof navigator !== "undefined" && typeof navigator.share === "function");

  const memberId = scopeId === EVERYONE ? null : scopeId;
  // A live link made for the same reader: the message can close with it.
  const link = useMemo(() => {
    const share = trip.shares.find(
      (s) => s.revokedAt === null && (s.expiresAt === null || new Date(s.expiresAt).getTime() > now) && s.memberId === memberId
    );
    return share ? `${baseUrl.replace(/\/$/, "")}/trips/${share.token}` : null;
  }, [trip.shares, memberId, baseUrl, now]);

  const message = useMemo(
    () => tripMessage(trip, { memberId, language, prices, link: withLink ? link : null }),
    [trip, memberId, language, prices, withLink, link]
  );

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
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
    } catch {
      // Closing the share sheet is not an error worth a toast.
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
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
        <Field className="gap-1.5">
          <FieldLabel htmlFor="message-language" className="text-xs">
            Language
          </FieldLabel>
          <Select value={language} onValueChange={(v) => setLanguage(v as MessageLanguage)}>
            <SelectTrigger id="message-language" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="en">English</SelectItem>
                <SelectItem value="es">Español</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={prices} onCheckedChange={setPrices} />
          Prices and payments
        </label>
        {link && (
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={withLink} onCheckedChange={setWithLink} />
            End with the link
          </label>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <pre
          aria-label="The message"
          tabIndex={0}
          className="max-h-72 overflow-y-auto rounded-lg border bg-muted/30 p-3 font-sans text-sm whitespace-pre-wrap outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {message}
        </pre>
        <Text variant="small">
          {memberId
            ? "Prices are this traveller's part of each thing, not what it costs in all."
            : "Prices are what each thing costs the trip. A range is marked as an estimate."}
        </Text>
      </div>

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
