"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Check, Copy, Link2, QrCode, Share2, Trash2 } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";

import {
  createTripShareBundleAction,
  revokeTripShareBundleAction,
  type TripsToShare,
} from "@/app/actions/trip-share-bundle";
import { runAction } from "@/lib/actions/run";
import { useReaderTimeZone } from "@/components/reader-time-zone";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { OptionRow } from "@/components/travel/message-option-row";
import { Text } from "@/components/ui/typography";
import { bundleTitle, partialTravellers, sharedTravellers, type SharedTraveller } from "@/lib/travel/share-bundle";
import { defaultShareExpiry, shareExpiryLabel, type ShareExpiryDraft } from "@/lib/travel/share-expiry";
import { messagePayments, tripsBill, tripsMessage, type MessageLanguage } from "@/lib/travel/share-message";
import type { TripShareBundle } from "@/types/travel";

import { ShareExpiryField, expiryToSave, type ShareExpiryContext } from "./share-expiry";

const EVERYONE = "__everyone__";

function bundleUrl(baseUrl: string, token: string): string {
  return `${baseUrl.replace(/\/$/, "")}/trips/set/${token}`;
}

/** The latest day any of the trips ends: what "until the trip ends" means for a link to all of them. */
function lastDay(trips: { startDate: string; endDate: string | null }[]): string | null {
  return trips.reduce<string | null>((day, trip) => {
    const end = trip.endDate ?? trip.startDate;
    return day === null || end > day ? end : day;
  }, null);
}

/**
 * The inside of the several-trips share dialog, once its trips are read: who
 * it is for, then the link or the message. Apart from the dialog's shell so
 * the shell — and its skeleton — is on screen before this and the QR encoder
 * have loaded.
 */
export function TripsShare({ data }: { data: TripsToShare }): React.ReactElement {
  const { trips, baseUrl } = data;
  const [bundles, setBundles] = useState(data.bundles);
  const people = useMemo(() => sharedTravellers(trips), [trips]);
  const missing = useMemo(() => partialTravellers(trips, people), [trips, people]);
  const [who, setWho] = useState(EVERYONE);
  const person = people.find((p) => p.key === who) ?? null;

  // The link made for these trips and this reader, if one still opens: the
  // message can close with it, and making a second is rarely what is wanted.
  const tripSet = trips.map((trip) => trip.id).sort().join(",");
  const match =
    bundles.find(
      (bundle) =>
        bundle.trips.map((trip) => trip.tripId).sort().join(",") === tripSet &&
        (bundle.memberName ?? null) === (person?.name ?? null)
    ) ?? null;

  return (
    // `min-w-0`: the dialog is a grid, and a grid item is as wide as its
    // longest unbroken line — a link's title pushed every field past the edge.
    <div className="flex min-w-0 flex-col gap-4">
      <Field className="gap-1.5">
        <FieldLabel htmlFor="trips-share-who" className="text-xs">
          Who is it for?
        </FieldLabel>
        <Select value={who} onValueChange={setWho}>
          <SelectTrigger id="trips-share-who" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value={EVERYONE}>Everyone — each trip whole</SelectItem>
              {people.map((p) => (
                <SelectItem key={p.key} value={p.key}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        {missing.length > 0 && (
          <Text variant="small">
            Only travellers on every one of these trips are listed. {missing.slice(0, 3).join(", ")}
            {missing.length > 3 ? ` and ${missing.length - 3} more` : ""} {missing.length === 1 ? "is" : "are"} not on all of them.
          </Text>
        )}
      </Field>

      <Tabs defaultValue="link" className="gap-4">
        <TabsList>
          <TabsTrigger value="link">Link</TabsTrigger>
          <TabsTrigger value="message">Message</TabsTrigger>
        </TabsList>
        <TabsContent value="link">
          <BundleLinks
            trips={trips}
            baseUrl={baseUrl}
            person={person}
            bundles={bundles}
            match={match}
            onBundles={setBundles}
          />
        </TabsContent>
        <TabsContent value="message">
          <BundleMessage trips={trips} person={person} link={match ? bundleUrl(baseUrl, match.token) : null} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function BundleLinks({
  trips,
  baseUrl,
  person,
  bundles,
  match,
  onBundles,
}: {
  trips: TripsToShare["trips"];
  baseUrl: string;
  person: SharedTraveller | null;
  bundles: TripShareBundle[];
  match: TripShareBundle | null;
  onBundles: (bundles: TripShareBundle[]) => void;
}): React.ReactElement {
  const [email, setEmail] = useState("");
  const [creating, startCreate] = useTransition();
  const [now] = useState(() => Date.now());
  const timeZone = useReaderTimeZone();
  const context: ShareExpiryContext = { trip: { endDate: lastDay(trips) }, timeZone, now };
  const [expiry, setExpiry] = useState<ShareExpiryDraft>(() => defaultShareExpiry(context.trip, timeZone, now));
  // A traveller's link is their bill unless the owner wants the plans alone.
  const [prices, setPrices] = useState(true);

  const create = (event: React.FormEvent): void => {
    event.preventDefault();
    const label = email.trim();
    if (label && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(label)) {
      toast.error("Enter a valid email or leave it blank");
      return;
    }
    const target = expiryToSave(expiry, context);
    if ("error" in target) {
      toast.error(target.error);
      return;
    }
    startCreate(async () => {
      const res = await runAction(
        createTripShareBundleAction({
          trips: trips.map((trip) => ({ tripId: trip.id, memberId: person?.memberIds[trip.id] ?? null })),
          inviteeEmail: label || null,
          ...(person ? { showPrices: prices } : {}),
          expiresAt: target.expiresAt,
        }),
        { failure: "Could not create the link" }
      );
      if (!res.ok || !res.data) return;
      onBundles(res.data.bundles);
      setEmail("");
      try {
        await navigator.clipboard.writeText(bundleUrl(baseUrl, res.data.token));
        toast.success("Link copied to clipboard");
      } catch {
        toast.success("Link created");
      }
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={create} className="flex flex-col gap-2">
        <Field className="gap-1.5">
          <FieldLabel htmlFor="trips-share-expiry" className="text-xs">
            Expires
          </FieldLabel>
          <ShareExpiryField id="trips-share-expiry" value={expiry} onChange={setExpiry} context={context} disabled={creating} />
        </Field>
        {person && (
          <div className="rounded-lg border">
            <OptionRow
              id="trips-share-prices"
              label="Prices and payments"
              hint={prices ? `${person.name.split(" ")[0]}'s part of each thing` : "The itineraries alone"}
            >
              <Switch id="trips-share-prices" checked={prices} onCheckedChange={setPrices} disabled={creating} />
            </OptionRow>
          </div>
        )}
        <Field className="gap-1.5">
          <FieldLabel htmlFor="trips-share-email" className="text-xs">
            Label <span className="text-muted-foreground">(optional)</span>
          </FieldLabel>
          <InputGroup>
            <InputGroupInput
              id="trips-share-email"
              name="label"
              type="email"
              autoComplete="off"
              spellCheck={false}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="friend@example.com"
              disabled={creating}
            />
            <InputGroupAddon align="inline-end">
              <InputGroupButton type="submit" variant="default" disabled={creating}>
                {creating ? <Spinner /> : <Link2 />}
                {person ? `For ${person.name.split(" ")[0]}` : "Create link"}
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
        </Field>
        <Text variant="small">
          {match ? (
            <>A link for these trips{person ? ` and ${person.name}` : ""} already exists below. Creating makes another.</>
          ) : person && !prices ? (
            <>
              One link to {trips.length === 2 ? "both trips" : `all ${trips.length} trips`}, showing{" "}
              <span className="font-medium text-foreground">{person.name}&apos;s</span> itineraries without any prices
              or payments.
            </>
          ) : person ? (
            <>
              One link to {trips.length === 2 ? "both trips" : `all ${trips.length} trips`}, showing{" "}
              <span className="font-medium text-foreground">{person.name}&apos;s</span> part of each cost — not the
              trip totals, and not the other travellers.
            </>
          ) : (
            <>
              One link to {trips.length === 2 ? "both trips" : `all ${trips.length} trips`}, showing the plans without
              any prices. The label is only for you — nothing is sent to it.
            </>
          )}
        </Text>
      </form>

      {bundles.length > 0 && (
        <div className="flex flex-col gap-2">
          <Text variant="small" weight="medium">
            Active links for several trips
          </Text>
          <ul className="flex flex-col gap-2">
            {bundles.map((bundle) => (
              <BundleRow
                key={bundle.token}
                bundle={bundle}
                url={bundleUrl(baseUrl, bundle.token)}
                expires={shareExpiryLabel(bundle.expiresAt, timeZone, now)}
                onBundles={onBundles}
              />
            ))}
          </ul>
          <Text variant="small">Each trip&apos;s own share dialog lists its part of a link, to extend or end it alone.</Text>
        </div>
      )}
    </div>
  );
}

function BundleRow({
  bundle,
  url,
  expires,
  onBundles,
}: {
  bundle: TripShareBundle;
  url: string;
  expires: string;
  onBundles: (bundles: TripShareBundle[]) => void;
}): React.ReactElement {
  const [busy, startRevoke] = useTransition();
  const [showQr, setShowQr] = useState(false);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const title = bundleTitle(bundle.trips.map((trip) => trip.title));

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Failed to copy the link");
    }
  };

  const revoke = (): void => {
    startRevoke(async () => {
      const res = await runAction(revokeTripShareBundleAction(bundle.token), {
        success: "Link revoked",
        failure: "Could not revoke the link",
      });
      if (res.ok && res.data) onBundles(res.data);
    });
  };

  return (
    <li className="flex min-w-0 flex-col gap-1 rounded-md border bg-muted/30 p-2">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate font-medium">{title}</span>
          <Badge variant="outline" className="shrink-0 text-2xs font-normal">
            {bundle.memberName ?? "Whole trips"}
          </Badge>
        </span>
        <ConfirmAction
          title="Revoke this link?"
          description={`The link to ${title} stops opening those trips, wherever it was already shared. This cannot be undone.`}
          confirmLabel="Revoke"
          onConfirm={revoke}
        >
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            className="text-destructive hover:text-destructive"
            disabled={busy}
            aria-label={`Revoke the link to ${title}`}
          >
            {busy ? <Spinner /> : <Trash2 />}
          </Button>
        </ConfirmAction>
      </div>
      <Text variant="small" className="truncate">
        {bundle.inviteeEmail ? `${bundle.inviteeEmail} · ` : ""}
        {expires}
      </Text>
      <span role="status" className="sr-only">
        {copied ? "Link copied" : ""}
      </span>
      <InputGroup className="h-10 sm:h-8">
        <InputGroupInput
          readOnly
          value={url}
          aria-label={`Link to ${title}`}
          className="font-mono text-xs md:pointer-fine:text-xs"
        />
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            type="button"
            size="icon-sm"
            className="sm:size-6"
            onClick={() => setShowQr((v) => !v)}
            aria-label={showQr ? "Hide QR code" : "Show QR code"}
            aria-expanded={showQr}
          >
            <QrCode />
          </InputGroupButton>
          <InputGroupButton
            type="button"
            size="icon-sm"
            className="sm:size-6"
            onClick={() => void copy()}
            aria-label={copied ? "Copied" : "Copy link"}
          >
            {copied ? <Check /> : <Copy />}
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      {showQr && (
        <div className="flex flex-col items-center gap-2 rounded-md border bg-card p-3">
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open this link"
            // White behind the code whatever the theme: a dark surface
            // inverts the quiet zone and most scanners give up.
            className="rounded bg-white p-2 outline-none ring-offset-2 ring-offset-background focus-visible:ring-2 focus-visible:ring-ring"
          >
            <QRCodeSVG value={url} size={132} level="M" marginSize={0} />
          </a>
          <Text className="text-center text-2xs text-muted-foreground">
            Point a camera at this — or hold it down to open it here
          </Text>
        </div>
      )}
    </li>
  );
}

function BundleMessage({
  trips,
  person,
  link,
}: {
  trips: TripsToShare["trips"];
  person: SharedTraveller | null;
  link: string | null;
}): React.ReactElement {
  const [language, setLanguage] = useState<MessageLanguage>(() =>
    typeof navigator !== "undefined" && navigator.language.toLowerCase().startsWith("es") ? "es" : "en"
  );
  const [prices, setPrices] = useState(true);
  const [subtotals, setSubtotals] = useState(false);
  const [breakdown, setBreakdown] = useState(false);
  const [withLink, setWithLink] = useState(true);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const scope = useMemo(() => person && { name: person.name, memberIds: person.memberIds }, [person]);
  // One total is the default; with no single figure to give (two currencies)
  // each trip keeps its own, and there is nothing to switch.
  const oneTotal = useMemo(() => tripsBill(trips, scope) !== null, [trips, scope]);
  const hasPayments = useMemo(
    () => trips.some((trip) => messagePayments(trip, scope?.memberIds[trip.id] ?? null).length > 0),
    [trips, scope]
  );
  const [canShare] = useState(() => typeof navigator !== "undefined" && typeof navigator.share === "function");

  const message = useMemo(
    () =>
      tripsMessage(trips, { person: scope, language, prices, subtotals, payments: breakdown, link: withLink ? link : null }),
    [trips, scope, language, prices, subtotals, breakdown, withLink, link]
  );

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      toast.success("Message copied");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Could not copy the message. Select it and copy it by hand.");
    }
  };

  const send = async (): Promise<void> => {
    try {
      await navigator.share({ text: message });
    } catch {
      // Closing the share sheet is not an error worth a toast.
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* One setting a row, its name on the left and its control on the
          right: a select beside three switches wrapped differently at every
          width, and none of them lined up. */}
      <div className="divide-y rounded-lg border">
        <OptionRow id="trips-message-language" label="Language">
          <Select value={language} onValueChange={(v) => setLanguage(v as MessageLanguage)}>
            <SelectTrigger id="trips-message-language" size="sm" className="w-32">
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
          id="trips-message-prices"
          label="Prices and payments"
          hint={person ? `${person.name.split(" ")[0]}'s part of each thing` : "What each thing costs its trip"}
        >
          <Switch id="trips-message-prices" checked={prices} onCheckedChange={setPrices} />
        </OptionRow>
        {prices && oneTotal && (
          <OptionRow
            id="trips-message-subtotals"
            label="Subtotal for each trip"
            hint="Besides the one total at the end"
          >
            <Switch id="trips-message-subtotals" checked={subtotals} onCheckedChange={setSubtotals} />
          </OptionRow>
        )}
        {prices && (
          <OptionRow
            id="trips-message-payments"
            label="Payment breakdown"
            hint={hasPayments ? "Each payment's day, amount and note" : "No payments recorded yet"}
          >
            <Switch
              id="trips-message-payments"
              checked={hasPayments && breakdown}
              onCheckedChange={setBreakdown}
              disabled={!hasPayments}
            />
          </OptionRow>
        )}
        <OptionRow
          id="trips-message-link"
          label="End with the link"
          hint={link ? "The one that opens these trips" : "Create one in the Link tab first"}
        >
          <Switch
            id="trips-message-link"
            checked={link !== null && withLink}
            onCheckedChange={setWithLink}
            disabled={link === null}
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
          <Button type="button" variant="outline" onClick={() => void send()}>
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
