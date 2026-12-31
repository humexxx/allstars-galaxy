"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState, useTransition, type ComponentProps } from "react";
import {
  ArrowLeft,
  CalendarDays,
  Images,
  MoreHorizontal,
  Link2,
  List as ListIcon,
  MessageSquareText,
  Pencil,
  Share2,
  Trash2,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Card, CardAction, CardContent, CardHeader } from "@/components/ui/card";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { useWarm } from "@/components/ui/deferred";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { deleteTripAction } from "@/app/actions/travel";
import { runAction } from "@/lib/actions/run";
import type { TripMessageCopy, TripWithRelations } from "@/types/travel";
import type { TripPreview } from "@/types/travel-assistant";

/**
 * The edit form ships only when the dialog opens.
 *
 * It is the heaviest thing on the page — react-hook-form, the resolver, the
 * photo picker — and it sits behind a button most visits never press. Loading
 * it eagerly put all of that in the bundle of a page whose job is to be read.
 */
const TripForm = dynamic(
  () => import("./trip-form").then((m) => ({ default: m.TripForm })),
  { loading: () => <Skeleton className="h-96 w-full" /> }
);
import { AddItemButton, TripItinerary } from "./trip-itinerary";
import type { ItineraryViewer } from "@/lib/travel/viewer";
import { TripBanner } from "./trip-banner";
import { TripBarName } from "./trip-bar-name";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

/** Which reading of the plan is on screen. */
type TripView = "list" | "calendar";
type EditTab = "details" | "travellers";
import { TripPayments } from "./trip-payments";
import {
  PendingMarks,
  reviveTrip,
  usePendingProposal,
  useTripPreview,
} from "./assistant/pending-preview";
import { tripCost } from "@/lib/travel/pricing";
import { splitTrip } from "@/lib/travel/split";
import { PhoneHeader } from "@/components/portal/phone-header";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TripRatesProvider } from "@/components/travel/currency-fields";
import { tripRates } from "@/lib/travel/currency";
// Behind a dialog nobody opens on most visits, and it carries the QR encoder.
const TripSharePanel = dynamic(
  () => import("./trip-share-panel").then((m) => m.TripSharePanel),
  { loading: () => <Skeleton className="h-64 w-full" /> }
);

const TripShareMessage = dynamic(
  () => import("./trip-share-message").then((m) => m.TripShareMessage),
  { loading: () => <Skeleton className="h-64 w-full" /> }
);

/** The month as it will stand: its name and arrows, the weekdays, five weeks of days. */
function CalendarSkeleton(): React.ReactElement {
  return (
    <Card aria-hidden="true" data-skeleton-wave>
      <CardHeader>
        <Skeleton className="h-6 w-36" />
        <CardAction>
          <Skeleton className="h-8 w-36" />
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-1">
        <div className="grid h-4 grid-cols-7 items-center gap-1">
          {Array.from({ length: 7 }, (_, i) => (
            <Skeleton key={i} className="mx-auto h-2 w-5" />
          ))}
        </div>
        {Array.from({ length: 5 }, (_, week) => (
          <div key={week} className="grid grid-cols-7 gap-1">
            {Array.from({ length: 7 }, (_, day) => (
              <Skeleton key={day} className="h-16" />
            ))}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function CalendarFailed(): React.ReactElement {
  return (
    <Text role="alert" variant="small">
      Couldn&apos;t load the calendar. Reload the page and try again.
    </Text>
  );
}

// The page opens on the list: the month is fetched once the page is idle, or
// as its button is reached for.
const loadCalendar = (): Promise<typeof import("./trip-calendar")> => import("./trip-calendar");
const TripCalendar = dynamic<ComponentProps<typeof import("./trip-calendar").TripCalendar>>(
  () => loadCalendar().then((m) => m.TripCalendar, () => CalendarFailed),
  { loading: CalendarSkeleton }
);
const preloadCalendar = (): void => void loadCalendar().catch(() => undefined);

const BannerPhotosDialog = dynamic(() =>
  import("./banner-photos-dialog").then((m) => ({ default: m.BannerPhotosDialog }))
);

const MembersForm = dynamic(
  () => import("@/components/travel/members-form").then((m) => ({
    default: m.MembersForm,
  }))
);

type TripDetailProps = {
  trip: TripWithRelations;
  baseUrl: string;
  /** Who is looking, so their own face can be marked on the traveller list. */
  currentUserEmail?: string | null;
  currentUserName?: string | null;
  /** The last itinerary message copied for each reader. */
  messageCopies?: TripMessageCopy[];
};

/** How long an applied proposal's picture may stand in for a saved trip that has not arrived. */
const HOLD_MS = 4000;

export function TripDetail({
  trip: saved,
  baseUrl,
  currentUserEmail,
  currentUserName,
  messageCopies,
}: TripDetailProps) {
  const router = useRouter();
  // A proposal from the assistant waiting on this trip: the page draws the
  // trip as it would be, and every row the proposal touches lights up.
  const preview = useTripPreview(saved.id);
  const settling = usePendingProposal()?.settling ?? false;
  // Applied, and the preview has let go — but the saved trip on this page may
  // still be the one from before: the refreshed page can land after the
  // settling is over, and for that moment the old prices and names came back.
  // So the proposal's own picture stays until a newer saved trip arrives.
  const [shown, setShown] = useState<{ preview: TripPreview; saved: TripWithRelations; applied: boolean } | null>(null);
  if (preview && shown?.preview !== preview) setShown({ preview, saved, applied: settling });
  else if (preview && settling && shown && !shown.applied) setShown({ ...shown, applied: true });
  else if (!preview && shown && !(shown.applied && shown.saved === saved)) setShown(null);
  const held = !preview && shown?.applied && shown.saved === saved ? shown.preview : null;
  useEffect(() => {
    if (!held) return;
    // Never for long: a page that did not refresh must not stay locked.
    const timer = window.setTimeout(() => setShown(null), HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [held]);
  const pictured = preview?.trip ?? held?.trip ?? null;
  const trip = useMemo(() => (pictured ? reviveTrip(pictured) : saved), [pictured, saved]);
  const locked = preview !== null || held !== null;
  // A trip with nobody on it is still planned for one.
  const partySize = Math.max(1, trip.members.length);
  /** Whose money the page is showing. Null is the trip itself. Lives here
   *  rather than in the banner because it re-costs the itinerary too. */
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<TripView>("list");
  useWarm(loadCalendar);
  const [shareOpen, setShareOpen] = useState(false);
  const [photosOpen, setPhotosOpen] = useState(false);

  /** The traveller who is the signed-in owner, matched by name or email. */
  const youId = useMemo(() => {
    const email = currentUserEmail?.toLowerCase();
    const name = currentUserName?.toLowerCase();
    return (
      trip.members.find((m) => email && m.email?.toLowerCase() === email)?.id ??
      trip.members.find((m) => name && m.name.toLowerCase() === name)?.id ??
      null
    );
  }, [trip.members, currentUserEmail, currentUserName]);

  /** What each traveller owes, from who actually pays each item. */
  const shares = useMemo(
    () => splitTrip(trip.items, trip.members),
    [trip.items, trip.members]
  );

  /**
   * What each traveller pays before their trip-wide discount, over the items
   * it reaches: one with its own discount for them is left out, since the
   * trip-wide one does not apply there.
   */
  const discountable = useMemo(() => {
    const own = new Map(trip.items.map((i) => [i.id, i.discounts ?? {}]));
    return new Map(
      shares.map((s) => {
        let low = 0;
        let high = 0;
        for (const line of s.lines) {
          if (s.memberId in (own.get(line.itemId) ?? {})) continue;
          low += line.low + (line.saved?.low ?? 0);
          high += line.high + (line.saved?.high ?? 0);
        }
        return [s.memberId, { low, high }];
      })
    );
  }, [shares, trip.items]);

  const titleRef = useRef<HTMLHeadingElement>(null);
  // Which tab of Edit is open, or null while it is closed.
  const [editTab, setEditTab] = useState<EditTab | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isDeleting, startDelete] = useTransition();

  /**
   * The trip's cost as a range, with each item's unit applied.
   *
   * A nightly rate times its nights, a per-person fare times the party. Summing
   * the raw figures would quietly report a two-night hotel at one night's price
   * — wrong, and wrong in the direction that makes a trip look affordable.
   */
  const estimate = useMemo(
    () => tripCost(trip.items, partySize),
    [trip.items, partySize]
  );
  /** What the trip comes to today, while a proposal shows another figure. */
  const estimateBefore = useMemo(
    () =>
      preview?.before && !preview.isNew
        ? tripCost(preview.before.items, Math.max(1, preview.before.members.length))
        : null,
    [preview]
  );

  /**
   * The selected traveller's own view of the plan, item by item.
   *
   * Built from `shares` rather than re-split here: the banner's pill and every
   * day subtotal have to be the same arithmetic, or one of them is lying.
   */
  const viewer = useMemo((): ItineraryViewer | null => {
    if (selected === null) return null;
    const share = shares.find((s) => s.memberId === selected);
    if (!share) return null;
    return {
      memberId: share.memberId,
      name: share.name,
      isYou: share.memberId === youId,
      lines: new Map(share.lines.map((l) => [l.itemId, { low: l.low, high: l.high, saved: l.saved }])),
    };
  }, [selected, shares, youId]);

  const rates = useMemo(
    () => tripRates([...trip.items, ...trip.contributions]),
    [trip.items, trip.contributions]
  );

  const handleDelete = () => {
    startDelete(async () => {
      const { ok } = await runAction(deleteTripAction(trip.id), {
        success: "Trip deleted",
        failure: "Could not delete the trip",
      });
      if (!ok) return;
      setConfirmDelete(false);
      router.push("/portal/entertainment/travel-planner");
    });
  };

  return (
    <PendingMarks preview={preview}>
    <TripRatesProvider rates={rates}>
    <section className="flex flex-col gap-6">
      <PhoneHeader
        back={{ href: "/portal/entertainment/travel-planner", label: "All trips" }}
        title={<TripBarName titleRef={titleRef}>{trip.title}</TripBarName>}
        decorative
      >
        <Button variant="ghost" size="icon" disabled={locked} onClick={() => setShareOpen(true)} aria-label="Share this trip">
          <Share2 />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" disabled={locked} aria-label="More trip actions">
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setEditTab("details")}>
              <Pencil />
              Edit trip
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setPhotosOpen(true)}>
              <Images />
              Banner photos
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => setConfirmDelete(true)}>
              <Trash2 />
              Delete trip
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </PhoneHeader>
      <div className="flex items-center gap-2 max-md:hidden">
        {/* The same back link as \`PageHeader\`'s — this page has a photo hero
            instead of a header, but the way out should look the same. */}
        <Button variant="ghost" size="sm" className="-ml-2" asChild>
          <Link href="/portal/entertainment/travel-planner">
            <ArrowLeft /> All trips
          </Link>
        </Button>

      </div>

      {/* Full bleed on a phone. The page container's 16px gutters were
          cropping the cover on both sides for no gain — a photograph wants the
          screen. `-mx-4` cancels exactly that padding; from `sm` up the card
          sits back inside it with its border and corners. */}
      {/* Read-only while a proposal waits — the header and the content, not
          the way out or the view switch: its rows do not exist yet, and an
          edit underneath would be decided against a picture about to change.
          The review bar is the way forward. */}
      <TripBanner
        titleRef={titleRef}
        trip={trip}
        preview={preview}
        settling={settling}
        locked={locked}
        shares={shares}
        youId={youId}
        estimate={estimate}
        estimateBefore={estimateBefore}
        selected={selected}
        onSelect={setSelected}
        onShare={() => setShareOpen(true)}
        onEdit={() => setEditTab("details")}
        onPhotos={() => setPhotosOpen(true)}
        onDelete={() => setConfirmDelete(true)}
      />


      {/* With the plan it switches, not at the top of the page: up there
          it read as the trips list's own List / Calendar, on a page that
          has one way out — back to all trips. */}
        {/* Two readings of the same plan. The list answers "what is the
            plan"; the calendar answers "what does the week look like" —
            where the free days are, how long the cruise really runs. */}
        {/* A segmented control, not Tabs: both readings render into the same
            column below, so there are no tab panels for the triggers to own. */}
      <div className="-mb-3 flex items-center justify-between gap-2">
        <ToggleGroup
          type="single"
          size="sm"
          value={view}
          // Radix lets the pressed segment be pressed off; a view switcher
          // always has one view on.
          onValueChange={(v) => v && setView(v as TripView)}
          aria-label="Itinerary view"
          className="self-start"
        >
          {/* Named even where the word is hidden: below `sm` the label is
              `hidden`, which left the control with no accessible name. */}
          {/* `flex-none`: the group splits its width equally, and "Calendar"
              got the same 74px as "List" — its label ran into the track's
              edge with no padding left on the right. */}
          <ToggleGroupItem value="list" aria-label="List" className="flex-none max-sm:px-2.5">
            <ListIcon />
            <span className="hidden sm:inline">List</span>
          </ToggleGroupItem>
          <ToggleGroupItem
            value="calendar"
            aria-label="Calendar"
            className="flex-none max-sm:px-2.5"
            onPointerEnter={preloadCalendar}
            onPointerDown={preloadCalendar}
            onFocus={preloadCalendar}
          >
            <CalendarDays />
            <span className="hidden sm:inline">Calendar</span>
          </ToggleGroupItem>
        </ToggleGroup>
        {view === "calendar" && !locked && <AddItemButton trip={trip} />}
      </div>
      {/* min-w-0 on both columns: a grid track sized in `fr` still takes an
          automatic minimum from its content, and a wide row in either column
          would otherwise crush the other one to a word per line. */}
      <div className="grid gap-6 md:grid-cols-[3fr_2fr] lg:grid-cols-[5fr_3fr]" inert={locked}>
        <div className="flex flex-col gap-6 min-w-0">
          {view === "list" ? (
            <TripItinerary trip={trip} partySize={partySize} viewer={viewer} />
          ) : (
            <TripCalendar trip={trip} partySize={partySize} viewer={viewer} />
          )}
        </div>
        {/* Sticky beside the itinerary: the money stays in view while the
            days scroll past. `self-start`, or the grid stretches the column
            to the itinerary's height and there is nothing left to stick. */}
        <div className="flex min-w-0 flex-col gap-6 md:sticky md:top-6 md:self-start">
          <TripPayments
            onManageTravellers={() => setEditTab("travellers")}
            tripId={trip.id}
            currency={trip.currency}
            travellers={shares.map((s) => ({
              id: s.memberId,
              name: s.name,
              isYou: s.memberId === youId,
              owedLow: s.owedLow,
              owedHigh: s.owedHigh,
            }))}
            contributions={trip.contributions}
            selected={selected}
            onSelect={setSelected}
          />
        </div>
      </div>

      {photosOpen && <BannerPhotosDialog trip={saved} onClose={() => setPhotosOpen(false)} />}

      <Dialog open={shareOpen} onOpenChange={setShareOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Share this trip</DialogTitle>
            <DialogDescription>
              A private link anyone can open, no account needed, or the trip
              written out as a message to paste into a chat.
            </DialogDescription>
          </DialogHeader>
          <Tabs defaultValue="link" className="gap-4">
            <TabsList className="w-full">
              <TabsTrigger value="link">
                <Link2 />
                Link
              </TabsTrigger>
              <TabsTrigger value="message">
                <MessageSquareText />
                Message
              </TabsTrigger>
            </TabsList>
            <TabsContent value="link">
              <TripSharePanel
                trip={trip}
                baseUrl={baseUrl}
                // Only where the picker starts: the dialog asks for itself now.
                scopeToMemberId={selected}
              />
            </TabsContent>
            <TabsContent value="message">
              <TripShareMessage trip={saved} baseUrl={baseUrl} scopeToMemberId={selected} copies={messageCopies} />
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>

      <Dialog open={editTab !== null} onOpenChange={(open) => !open && setEditTab(null)}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Edit trip</DialogTitle>
            <DialogDescription>
              The basics, dates and cover, and who is going. Items and photos stay where they are.
            </DialogDescription>
          </DialogHeader>
          {/* Both panels stay mounted (`forceMount`), or a look at the other
              tab would throw away what was typed in this one. Each saves its
              own: they are two different writes. */}
          <Tabs
            value={editTab ?? "details"}
            onValueChange={(tab) => setEditTab(tab as EditTab)}
            className="min-w-0 gap-4"
          >
            <TabsList>
              <TabsTrigger value="details">Details</TabsTrigger>
              <TabsTrigger value="travellers">
                Travellers
                {trip.members.length > 0 && (
                  <span className="tabular-nums">{trip.members.length}</span>
                )}
              </TabsTrigger>
            </TabsList>
            <TabsContent value="details" forceMount className="data-[state=inactive]:hidden">
              <Suspense>
                <TripForm
                  trip={trip}
                  onCancel={() => setEditTab(null)}
                  onSaved={() => setEditTab(null)}
                />
              </Suspense>
            </TabsContent>
            <TabsContent value="travellers" forceMount className="data-[state=inactive]:hidden">
              <MembersForm
                tripId={trip.id}
                currency={trip.currency}
                members={trip.members.map((m) => ({
                  id: m.id,
                  name: m.name,
                  email: m.email ?? "",
                  sharePercent: m.sharePercent === null ? "" : String(m.sharePercent),
                  discountPercent: m.discountPercent ? String(m.discountPercent) : "",
                  discountable: discountable.get(m.id),
                }))}
                onClose={() => setEditTab(null)}
              />
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>

      <ConfirmAction
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this trip?"
        description={
          <>
            <strong>{trip.title}</strong> and all its items, photos and share links will be
            permanently removed. This cannot be undone.
          </>
        }
        cancelLabel="Cancel"
        pending={isDeleting}
        onConfirm={handleDelete}
      />
    </section>
    </TripRatesProvider>
    </PendingMarks>
  );
}
