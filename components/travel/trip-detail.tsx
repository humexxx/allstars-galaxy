"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useEffect, useMemo, useState, useTransition } from "react";
import {
  ArrowLeft,
  CalendarDays,
  Images,
  MoreHorizontal,
  Link2,
  List as ListIcon,
  MapPin,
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
import { ConfirmAction } from "@/components/ui/confirm-action";
import { Heading, Mono } from "@/components/ui/typography";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { deleteTripAction } from "@/app/actions/travel";
import { runAction } from "@/lib/actions/run";
import {
  formatDateRange,
} from "@/lib/travel/format";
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
import { TripCalendar } from "./trip-calendar";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

/** Which reading of the plan is on screen. */
type TripView = "list" | "calendar";
type EditTab = "details" | "travellers";
import { bannerSlides, type BannerSlide } from "@/lib/travel/banner-slides";
import { BannerDots, BannerSlides, useBannerCarousel } from "./banner-photos";
import { TripPayments } from "./trip-payments";
import {
  PendingBadge,
  PendingMarks,
  reviveTrip,
  usePendingProposal,
  useTripPreview,
} from "./assistant/pending-preview";
import { cn } from "@/lib/utils";
import { tripCost } from "@/lib/travel/pricing";
import { PhoneHeader } from "@/components/portal/phone-header";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TravellerBar } from "@/components/travel/traveller-bar";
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

const BannerPhotosDialog = dynamic(() =>
  import("./banner-photos-dialog").then((m) => ({ default: m.BannerPhotosDialog }))
);

/**
 * The banner's buttons: dark glass with white text, whatever the photo. The
 * theme's `secondary` is a pale grey with blue text, and over a photograph it
 * read as a stray light patch.
 */
const ON_PHOTO = "bg-black/60 text-white ring-1 ring-white/20 backdrop-blur-sm hover:bg-black/75 hover:text-white dark:hover:bg-black/75";

const MembersForm = dynamic(
  () => import("@/components/travel/members-form").then((m) => ({
    default: m.MembersForm,
  }))
);
import { splitTrip } from "@/lib/travel/split";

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
  const tripMark = preview?.marks[saved.id];
  const deleting = tripMark === "remove";
  const tripFields = preview?.fields[saved.id] ?? [];
  // A trip with nobody on it is still planned for one.
  const partySize = Math.max(1, trip.members.length);
  /** Whose money the page is showing. Null is the trip itself. Lives here
   *  rather than in the banner because it re-costs the itinerary too. */
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<TripView>("list");
  const [shareOpen, setShareOpen] = useState(false);
  const [photosOpen, setPhotosOpen] = useState(false);

  /** The banner's photos, each with what the open proposal does to it. */
  const slides = useMemo((): BannerSlide[] => {
    // A trip the proposal creates is new all over; marking each slide too
    // would only narrow the rotation to all of them.
    const marks = tripMark === "add" ? {} : (preview?.marks ?? {});
    const coverChanged = tripMark === "change" && Boolean(preview?.fields[saved.id]?.includes("coverPhotoUrl"));
    const removed = (preview?.removed.photos ?? []).filter((p) => !p.itemId);
    return [
      ...bannerSlides(trip).map((slide) => ({
        ...slide,
        mark:
          slide.id === "cover" ? (coverChanged ? ("change" as const) : undefined) : marks[slide.id],
      })),
      ...removed.map((p) => ({
        id: p.id,
        url: p.url,
        alt: p.caption ?? `${trip.title} photo`,
        mark: "remove" as const,
      })),
    ];
  }, [trip, preview, tripMark, saved.id]);
  const carousel = useBannerCarousel(slides);
  const slide = slides[carousel.index];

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
    () =>
      splitTrip(
        trip.items.map((i) => ({
          id: i.id,
          title: i.title,
          price: i.price,
          priceMax: i.priceMax,
          priceUnit: i.priceUnit,
          currency: i.currency,
          exchangeRate: i.exchangeRate,
          tentative: i.tentative,
          scheduledOn: i.scheduledOn,
          endsOn: i.endsOn,
          payerIds: i.payerIds,
          attendeeIds: i.attendeeIds,
          discounts: i.discounts,
        })),
        trip.members.map((m) => ({
          id: m.id,
          name: m.name,
          sharePercent: m.sharePercent,
          discountPercent: m.discountPercent,
        }))
      ),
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
      <PhoneHeader back={{ href: "/portal/entertainment/travel-planner", label: "All trips" }} title={trip.title}>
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
      <header
        inert={locked}
        className={cn(
          "-mx-4 overflow-hidden border-y sm:mx-0 sm:rounded-xl sm:border",
          tripMark === "add" && "animate-in fade-in zoom-in-95 duration-500",
          // Always, not only while marked: the outline fades when the mark
          // goes, and without this it was simply gone in one frame.
          "transition-shadow duration-500",
          (tripMark === "add" || tripMark === "change") && "ring-2 ring-offset-2 ring-offset-background",
          (tripMark === "add" || tripMark === "change") && (settling ? "ring-success" : "ring-primary"),
          deleting && "opacity-60 ring-2 ring-destructive ring-offset-2 ring-offset-background grayscale"
        )}
      >
        <div
          // A band, not a poster: at 21/9 the photo took half a laptop screen
          // and the plan started below the fold. These are floors — the
          // banner still grows when a long name needs it.
          className="relative flex min-h-56 w-full flex-col bg-muted sm:min-h-60 lg:min-h-64"
          // The trip colour under the photo too: it is what shows if the
          // cover link has died.
          style={{ backgroundColor: trip.color }}
          {...carousel.hold}
        >
          <BannerSlides slides={slides} index={carousel.index} />
          {/* Deeper through the middle than it was (/20): a long name runs
              two or three lines up into the photo, and over a snowfield its
              top line was white on pale grey. The controls up top carry
              their own solid surfaces, so the top can stay clear. */}
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent" />
          {/* One flow rather than three overlays pinned to three corners:
              justify-between keeps the controls and the title apart at any
              height, instead of letting them meet in the middle. */}
          {/* In flow, not `absolute inset-0`: pinned over a box of fixed
              height, a long name ("Islandia, Finlandia & Tomorrowland
              Winter: the long way round") pushed the dates out of the bottom
              of the banner on a phone, and the 21/9 box clipped it at
              tablet width. The ratio and the floor are minimums now — the
              banner grows when its words need it. */}
          <div className="relative flex flex-1 flex-col justify-between gap-4 p-4 text-white sm:p-6">
            <div className="flex items-start justify-between gap-2">
            <TravellerBar
              travellers={shares.map((s) => ({
                id: s.memberId,
                name: s.name,
                owedLow: s.owedLow,
                owedHigh: s.owedHigh,
                savedLow: s.savedLow,
                savedHigh: s.savedHigh,
                isYou: s.memberId === youId,
              }))}
              total={estimate.low}
              totalHigh={estimate.high}
              totalBefore={
                estimateBefore &&
                (estimateBefore.low !== estimate.low || estimateBefore.high !== estimate.high)
                  ? estimateBefore
                  : null
              }
              ghosts={preview?.removed.members.map((m) => ({ id: m.id, name: m.name })) ?? []}
              currency={trip.currency}
              selected={selected}
              onSelect={setSelected}
            />
              {/* A column on a phone. Side by side they took a third of a
                  326px banner, and the row they shared with the total and the
                  faces had no width left — the manage-travellers button was
                  wrapping onto a line of its own. */}
              {/* Labelled and in a row from `md`: a tablet's banner is as wide
                  as a laptop's beside the sidebar. On a phone the pill plus
                  three labelled buttons ran the delete button off its edge. */}
              <div className="flex shrink-0 gap-2 max-md:hidden">
                {/* Sharing sits with the trip, not in a card down the page:
                    it is something you do to the whole thing, and which
                    traveller is selected changes what the link will show. */}
                {/* The label is the first thing to go on a phone: three
                    labelled buttons crowd a banner that also carries the
                    total, the faces and the title. The icon is unambiguous
                    and the name comes back from `sm` up. */}
                <Button
                  size="sm"
                  variant="ghost"
                  className={ON_PHOTO}
                  onClick={() => setShareOpen(true)}
                  aria-label="Share this trip"
                >
                  <Share2 />
                  <span className="hidden md:inline">Share</span>
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className={ON_PHOTO}
                  onClick={() => setEditTab("details")}
                  aria-label="Edit this trip"
                >
                  <Pencil />
                  <span className="hidden md:inline">Edit</span>
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className={ON_PHOTO}
                  onClick={() => setPhotosOpen(true)}
                  aria-label="Banner photos"
                >
                  <Images />
                </Button>
                {/* Same surface as its neighbours, red only on hover: the
                    tinted \`destructive\` variant is translucent, and over an
                    unknown photograph it disappears. */}
                <Button
                  size="sm"
                  variant="ghost"
                  className={cn(ON_PHOTO, "hover:bg-destructive dark:hover:bg-destructive")}
                  onClick={() => setConfirmDelete(true)}
                  aria-label="Delete trip"
                >
                  <Trash2 />
                </Button>
              </div>
            </div>

            {/* Margins, not a gap: what a proposal adds here (its badge, the
                old name) folds to nothing once applied, and a gap would keep
                its space until the preview let go — the title jumped by it. */}
            <div className="flex flex-col">
              {/* \`hero\`, not \`h1\`: a trip name is long by nature ("Islandia,
                  Finlandia & Tomorrowland Winter"), and at the h1's 30px it ran
                  to two lines and owned the banner on a phone. */}
              {(tripMark || slide?.mark) && (
                <div className="assistant-leave mb-2 flex flex-wrap gap-2">
                  {tripMark && (
                    <PendingBadge mark={tripMark} className="bg-background/90 backdrop-blur-sm" />
                  )}
                  {slide?.mark && (
                    <PendingBadge
                      mark={slide.mark}
                      label={
                        slide.id === "cover"
                          ? "New cover"
                          : slide.mark === "remove"
                            ? "Removing photo"
                            : "New photo"
                      }
                      className="bg-background/90 backdrop-blur-sm"
                    />
                  )}
                </div>
              )}
              <Heading
                level="hero"
                className={cn("text-white text-shadow-sm", deleting && "line-through")}
              >
                {trip.title}
              </Heading>
              {tripFields.includes("title") && preview?.before && (
                <span className="assistant-was mt-2 block text-sm text-white/70 line-through">{preview.before.title}</span>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-white/90">
                {trip.destination && (
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="size-4 shrink-0" /> {trip.destination}
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays className="size-4 shrink-0" />
                  <Mono
                    className={cn(
                      (tripFields.includes("startDate") || tripFields.includes("endDate")) &&
                        "assistant-now rounded bg-primary-fill px-1 text-primary-foreground [--now-ink:white]"
                    )}
                  >
                    {formatDateRange(trip.startDate, trip.endDate)}
                  </Mono>
                </span>
              </div>
              {/* A line of its own, outside the row above. Beside the new
                  dates it pushed them to a second line on a phone, and inside
                  the row its gap stayed after it folded: either way the page
                  jumped when the preview let go. */}
              {(tripFields.includes("startDate") || tripFields.includes("endDate")) && preview?.before && (
                <Mono className="assistant-was mt-1 block text-sm text-white/60 line-through">
                  {formatDateRange(preview.before.startDate, preview.before.endDate)}
                </Mono>
              )}
            </div>
          </div>
          <BannerDots slides={slides} index={carousel.index} onShow={carousel.show} />
        </div>
      </header>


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
          <ToggleGroupItem value="calendar" aria-label="Calendar" className="flex-none max-sm:px-2.5">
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
                  <span className="text-muted-foreground tabular-nums">{trip.members.length}</span>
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
